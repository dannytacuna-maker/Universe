import {
  clearAllNimbusCalendarRecords,
  deleteNimbusCalendarRecord,
  getNimbusCalendarRecord,
  listNimbusCalendarRecords,
  nimbusCalendarRecordToDraft,
  saveNimbusCalendarRecord,
} from "@/lib/nimbus-calendar";
import {
  addNimbusNote,
  deleteNimbusNote,
  listNimbusNotes,
  updateAllNimbusNoteTones,
  updateNimbusNote,
} from "@/lib/nimbus-notes";
import {
  deleteNimbusProject,
  listNimbusProjects,
  moveNimbusProject,
  saveNimbusProject,
} from "@/lib/nimbus-projects";
import type {
  ProposeCalendarBatch,
  ProposeCalendarChange,
  ProposeClearCalendar,
  ProposeDelete,
  ProposeNoteChange,
  ProposeProjectChange,
  ProposeRevertLastChange,
  ProposeSectionRequest,
  ProposeUniversityAssignment,
} from "@/lib/nimbus-assistant";
import { saveUniversityAssignment } from "@/components/universe/galaxies/university/university-repository";
import {
  findCalendar,
  findNote,
  findProject,
  revertLastNimbusAction,
  snapshotCalendarBatchCreate,
  snapshotCalendarBeforeUpsert,
  snapshotCalendarClear,
  snapshotNoteBeforeUpsert,
  snapshotNoteTonesForUndo,
  snapshotProjectBeforeUpsert,
} from "@/lib/nimbus-assistant-undo";

export type ApplyNimbusProposalResult = Readonly<{
  detail: string;
  title: string;
}>;

export async function applyUniversityAssignmentProposal(
  proposal: ProposeUniversityAssignment,
): Promise<ApplyNimbusProposalResult> {
  const title = proposal.title.trim();
  if (!title) throw new Error("Assignment needs a title.");
  const courseId = proposal.courseId.trim();
  if (!courseId) throw new Error("Assignment needs a course id.");

  await saveUniversityAssignment({
    courseId,
    details: proposal.details.trim(),
    dueAt: proposal.dueAt,
    status: proposal.status,
    title,
  });

  return {
    detail: proposal.summary,
    title: "University assignment added",
  };
}

export async function applySectionRequestProposal(
  proposal: ProposeSectionRequest,
): Promise<ApplyNimbusProposalResult> {
  const body = [
    proposal.details.trim(),
    proposal.why.trim() ? `Why: ${proposal.why.trim()}` : null,
  ]
    .filter((line): line is string => line !== null && line.length > 0)
    .join("\n\n");

  const response = await fetch("/api/feedback", {
    body: JSON.stringify({
      body,
      kind: "section-request",
      subject: `Section request: ${proposal.sectionName.trim()}`,
    }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : "Could not send section request.";
    throw new Error(detail);
  }

  notifyNimbusInboxRefresh();

  return {
    detail: `${proposal.sectionName} is in the works. You'll be notified when it's ready — it'll show up on your OS.`,
    title: "In the works",
  };
}

export function applyCalendarProposal(
  proposal: ProposeCalendarChange,
): ApplyNimbusProposalResult {
  if (proposal.action === "update") {
    if (!proposal.id) {
      throw new Error("Calendar update needs a record id.");
    }
    const existing = getNimbusCalendarRecord(proposal.id);
    if (!existing) {
      throw new Error("That calendar record was not found.");
    }
    snapshotCalendarBeforeUpsert(
      `calendar update · ${existing.title}`,
      existing,
      null,
    );
    const base = nimbusCalendarRecordToDraft(existing, proposal.dateKey);
    saveNimbusCalendarRecord({
      ...base,
      dateKey: proposal.dateKey || base.dateKey,
      endTime: proposal.endTime || base.endTime,
      location:
        proposal.location.trim().length > 0
          ? proposal.location
          : base.location,
      recurrence: proposal.recurrence,
      startTime: proposal.startTime || base.startTime,
      title: proposal.title.trim() || base.title,
      tone: proposal.tone,
      weekday:
        proposal.recurrence === "weekly"
          ? (proposal.weekday ?? base.weekday)
          : base.weekday,
    });
    return {
      detail: proposal.summary,
      title: "Calendar updated",
    };
  }

  if (proposal.recurrence === "weekly" && proposal.weekday === null) {
    throw new Error("Weekly events need a weekday.");
  }

  const created = saveNimbusCalendarRecord({
    dateKey: proposal.dateKey,
    endTime: proposal.endTime,
    location: proposal.location,
    recurrence: proposal.recurrence,
    startTime: proposal.startTime,
    title: proposal.title,
    tone: proposal.tone,
    weekday: proposal.weekday ?? 0,
  });
  snapshotCalendarBeforeUpsert(
    `calendar create · ${created.title}`,
    null,
    created.id,
  );
  return {
    detail: proposal.summary,
    title: "Calendar event saved",
  };
}

export function applyCalendarBatchProposal(
  proposal: ProposeCalendarBatch,
): ApplyNimbusProposalResult {
  const createdIds: string[] = [];

  for (const event of proposal.events) {
    if (event.action === "update") {
      if (!event.id) {
        throw new Error("Calendar update needs a record id.");
      }
      const existing = getNimbusCalendarRecord(event.id);
      if (!existing) {
        throw new Error(`Calendar record not found: ${event.title}`);
      }
      const base = nimbusCalendarRecordToDraft(existing, event.dateKey);
      saveNimbusCalendarRecord({
        ...base,
        dateKey: event.dateKey || base.dateKey,
        endTime: event.endTime || base.endTime,
        location:
          event.location.trim().length > 0 ? event.location : base.location,
        recurrence: event.recurrence,
        startTime: event.startTime || base.startTime,
        title: event.title.trim() || base.title,
        tone: event.tone,
        weekday:
          event.recurrence === "weekly"
            ? (event.weekday ?? base.weekday)
            : base.weekday,
      });
      continue;
    }

    if (event.recurrence === "weekly" && event.weekday === null) {
      throw new Error(`Weekly event needs a weekday: ${event.title}`);
    }

    const created = saveNimbusCalendarRecord({
      dateKey: event.dateKey,
      endTime: event.endTime,
      location: event.location,
      recurrence: event.recurrence,
      startTime: event.startTime,
      title: event.title,
      tone: event.tone,
      weekday: event.weekday ?? 0,
    });
    createdIds.push(created.id);
  }

  if (createdIds.length > 0) {
    snapshotCalendarBatchCreate(
      `calendar batch · ${createdIds.length} events`,
      createdIds,
    );
  }

  const count = proposal.events.length;
  return {
    detail: proposal.summary,
    title:
      count === 1
        ? "Calendar event saved"
        : `${count} calendar events saved`,
  };
}

export function applyClearCalendarProposal(
  proposal: ProposeClearCalendar,
): ApplyNimbusProposalResult {
  if (proposal.confirm !== true) {
    throw new Error("Clear calendar needs confirm: true.");
  }
  const previous = [...listNimbusCalendarRecords()];
  snapshotCalendarClear(
    `calendar clear · ${previous.length} events`,
    previous,
  );
  clearAllNimbusCalendarRecords();
  return {
    detail:
      previous.length === 0
        ? "Calendar was already empty."
        : proposal.summary.trim() ||
          `Cleared ${previous.length} calendar event${previous.length === 1 ? "" : "s"}.`,
    title:
      previous.length === 0
        ? "Calendar empty"
        : `Cleared ${previous.length} events`,
  };
}

export function applyDeleteProposal(
  proposal: ProposeDelete,
): ApplyNimbusProposalResult {
  let deleted = 0;
  const missing: string[] = [];

  for (const item of proposal.items) {
    switch (item.target) {
      case "calendar": {
        const existing = findCalendar(item.id);
        if (!existing) {
          missing.push(item.label);
          break;
        }
        snapshotCalendarBeforeUpsert(
          `calendar delete · ${existing.title}`,
          existing,
          null,
        );
        deleteNimbusCalendarRecord(existing.id);
        deleted += 1;
        break;
      }
      case "note": {
        const existing = findNote(item.id);
        if (!existing) {
          missing.push(item.label);
          break;
        }
        snapshotNoteBeforeUpsert(`note delete`, existing, null);
        deleteNimbusNote(existing.id);
        deleted += 1;
        break;
      }
      case "project": {
        const existing = findProject(item.id);
        if (!existing) {
          missing.push(item.label);
          break;
        }
        snapshotProjectBeforeUpsert(
          `project delete · ${existing.title}`,
          existing,
          null,
        );
        deleteNimbusProject(existing.id);
        deleted += 1;
        break;
      }
      default: {
        const _exhaustive: never = item.target;
        void _exhaustive;
        throw new Error("Unknown delete target.");
      }
    }
  }

  if (deleted === 0) {
    throw new Error(
      missing.length > 0
        ? `Couldn’t find those items to delete (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}). Try “clear my calendar” to wipe everything.`
        : "Nothing to delete.",
    );
  }

  return {
    detail:
      missing.length > 0
        ? `${proposal.summary} (${missing.length} not found and skipped.)`
        : proposal.summary,
    title: deleted === 1 ? "Deleted" : `${deleted} items deleted`,
  };
}

export function applyProjectProposal(
  proposal: ProposeProjectChange,
): ApplyNimbusProposalResult {
  if (proposal.action === "delete") {
    if (!proposal.id) {
      throw new Error("Project delete needs a project id.");
    }
    const existing = findProject(proposal.id);
    if (!existing) throw new Error("That project was not found.");
    snapshotProjectBeforeUpsert(
      `project delete · ${existing.title}`,
      existing,
      null,
    );
    deleteNimbusProject(existing.id);
    return {
      detail: proposal.summary,
      title: "Project deleted",
    };
  }

  if (proposal.action === "move") {
    if (!proposal.id) {
      throw new Error("Project move needs a project id.");
    }
    const existing = findProject(proposal.id);
    if (!existing) throw new Error("That project was not found.");
    snapshotProjectBeforeUpsert(
      `project move · ${existing.title}`,
      existing,
      null,
      existing.stage,
    );
    moveNimbusProject(proposal.id, proposal.stage);
    return {
      detail: proposal.summary,
      title: "Project moved",
    };
  }

  if (proposal.action === "update") {
    if (!proposal.id) {
      throw new Error("Project update needs a project id.");
    }
    const existing = listNimbusProjects().find(
      (project) => project.id === proposal.id,
    );
    if (!existing) {
      throw new Error("That project was not found.");
    }
    snapshotProjectBeforeUpsert(
      `project update · ${existing.title}`,
      existing,
      null,
    );
    saveNimbusProject(
      {
        description:
          proposal.description.trim().length > 0
            ? proposal.description
            : existing.description,
        dueDateKey:
          proposal.dueDateKey.trim().length > 0
            ? proposal.dueDateKey
            : (existing.dueDateKey ?? ""),
        imageDataUrl: existing.imageDataUrl,
        label:
          proposal.label.trim().length > 0 ? proposal.label : existing.label,
        linkedCourseId: existing.linkedCourseId ?? "",
        stage: proposal.stage,
        title: proposal.title.trim() || existing.title,
        urgent: proposal.urgent,
      },
      existing.id,
    );
    return {
      detail: proposal.summary,
      title: "Project updated",
    };
  }

  const createdId = saveNimbusProject({
    description: proposal.description,
    dueDateKey: proposal.dueDateKey,
    imageDataUrl: null,
    label: proposal.label,
    linkedCourseId: "",
    stage: proposal.stage,
    title: proposal.title,
    urgent: proposal.urgent,
  });
  snapshotProjectBeforeUpsert(
    `project create · ${proposal.title}`,
    null,
    createdId,
  );
  return {
    detail: proposal.summary,
    title: "Project created",
  };
}

export function applyNoteProposal(
  proposal: ProposeNoteChange,
): ApplyNimbusProposalResult {
  if (proposal.action === "recolor-all") {
    snapshotNoteTonesForUndo(`recolor notes → ${proposal.tone}`);
    const count = updateAllNimbusNoteTones(proposal.tone);
    return {
      detail:
        count === 0
          ? "No notes to recolor."
          : `Set ${count} note${count === 1 ? "" : "s"} to ${proposal.tone}. Say “revert that” if you want them back.`,
      title: "Notes recolored",
    };
  }

  if (proposal.action === "delete") {
    if (!proposal.id) {
      throw new Error("Note delete needs a note id.");
    }
    const existing = findNote(proposal.id);
    if (!existing) {
      throw new Error("That note was not found.");
    }
    snapshotNoteBeforeUpsert(`note delete`, existing, null);
    deleteNimbusNote(existing.id);
    return {
      detail: proposal.summary,
      title: "Note deleted",
    };
  }

  if (proposal.action === "update") {
    if (!proposal.id) {
      throw new Error("Note update needs a note id.");
    }
    const existing = listNimbusNotes().find((note) => note.id === proposal.id);
    if (!existing) {
      throw new Error("That note was not found.");
    }
    snapshotNoteBeforeUpsert(`note update`, existing, null);
    updateNimbusNote(existing.id, {
      body: proposal.body.trim().length > 0 ? proposal.body : existing.body,
      tone: proposal.tone,
    });
    return {
      detail: proposal.summary,
      title: "Note updated",
    };
  }

  const created = addNimbusNote(proposal.body, proposal.tone);
  snapshotNoteBeforeUpsert(`note create`, null, created.id);
  return {
    detail: proposal.summary,
    title: "Note created",
  };
}

export function applyRevertLastChange(
  proposal: ProposeRevertLastChange,
): ApplyNimbusProposalResult {
  const result = revertLastNimbusAction();
  return {
    detail: proposal.summary.trim() || result.detail,
    title: result.title,
  };
}

export const NIMBUS_INBOX_REFRESH_EVENT = "nimbus:feedback-inbox-refresh";

export function notifyNimbusInboxRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NIMBUS_INBOX_REFRESH_EVENT));
  }
}
