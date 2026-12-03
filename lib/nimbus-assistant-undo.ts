import type { NimbusCalendarRecord } from "@/lib/nimbus-calendar";
import {
  deleteNimbusCalendarRecord,
  getNimbusCalendarRecord,
  restoreNimbusCalendarRecord,
} from "@/lib/nimbus-calendar";
import {
  deleteNimbusNote,
  listNimbusNotes,
  restoreNimbusNote,
  restoreNimbusNoteTones,
  type NimbusNote,
  type NimbusNoteTone,
} from "@/lib/nimbus-notes";
import {
  deleteNimbusProject,
  listNimbusProjects,
  moveNimbusProject,
  restoreNimbusProject,
  saveNimbusProject,
  type NimbusProject,
  type ProjectStage,
} from "@/lib/nimbus-projects";

type UndoResult = Readonly<{
  detail: string;
  title: string;
}>;

const MAX_UNDO = 12;

type UndoEntry =
  | Readonly<{
      kind: "notes-tones";
      label: string;
      tones: readonly Readonly<{ id: string; tone: NimbusNoteTone }>[];
    }>
  | Readonly<{
      kind: "note-upsert";
      label: string;
      previous: NimbusNote | null;
      createdId: string | null;
    }>
  | Readonly<{
      kind: "project-upsert";
      label: string;
      previous: NimbusProject | null;
      createdId: string | null;
      previousStage: ProjectStage | null;
    }>
  | Readonly<{
      kind: "calendar-upsert";
      label: string;
      previous: NimbusCalendarRecord | null;
      createdId: string | null;
    }>
  | Readonly<{
      kind: "calendar-batch";
      label: string;
      createdIds: readonly string[];
    }>
  | Readonly<{
      kind: "calendar-clear";
      label: string;
      previous: readonly NimbusCalendarRecord[];
    }>;

const stack: UndoEntry[] = [];

function pushUndo(entry: UndoEntry) {
  stack.push(entry);
  while (stack.length > MAX_UNDO) stack.shift();
}

export function peekNimbusUndoLabel(): string | null {
  return stack[stack.length - 1]?.label ?? null;
}

export function hasNimbusUndo(): boolean {
  return stack.length > 0;
}

export function snapshotNoteTonesForUndo(label: string) {
  pushUndo({
    kind: "notes-tones",
    label,
    tones: listNimbusNotes().map((note) => ({
      id: note.id,
      tone: note.tone,
    })),
  });
}

export function snapshotNoteBeforeUpsert(
  label: string,
  previous: NimbusNote | null,
  createdId: string | null,
) {
  pushUndo({ createdId, kind: "note-upsert", label, previous });
}

export function snapshotProjectBeforeUpsert(
  label: string,
  previous: NimbusProject | null,
  createdId: string | null,
  previousStage: ProjectStage | null = null,
) {
  pushUndo({
    createdId,
    kind: "project-upsert",
    label,
    previous,
    previousStage,
  });
}

export function snapshotCalendarBeforeUpsert(
  label: string,
  previous: NimbusCalendarRecord | null,
  createdId: string | null,
) {
  pushUndo({ createdId, kind: "calendar-upsert", label, previous });
}

export function snapshotCalendarBatchCreate(
  label: string,
  createdIds: readonly string[],
) {
  pushUndo({ createdIds: [...createdIds], kind: "calendar-batch", label });
}

export function snapshotCalendarClear(
  label: string,
  previous: readonly NimbusCalendarRecord[],
) {
  pushUndo({
    kind: "calendar-clear",
    label,
    previous: previous.map((record) => ({ ...record })),
  });
}

export function revertLastNimbusAction(): UndoResult {
  const entry = stack.pop();
  if (!entry) {
    throw new Error("Nothing to revert yet.");
  }

  if (entry.kind === "notes-tones") {
    const count = restoreNimbusNoteTones(entry.tones);
    return {
      detail: `Restored tones on ${count} note${count === 1 ? "" : "s"}.`,
      title: "Reverted",
    };
  }

  if (entry.kind === "note-upsert") {
    if (entry.createdId) {
      deleteNimbusNote(entry.createdId);
    }
    if (entry.previous) {
      // Covers update undo and delete undo (re-insert the note).
      restoreNimbusNote(entry.previous);
    }
    return {
      detail: entry.label,
      title: "Reverted",
    };
  }

  if (entry.kind === "project-upsert") {
    if (entry.createdId) {
      deleteNimbusProject(entry.createdId);
    } else if (entry.previous) {
      if (
        entry.previousStage !== null &&
        entry.previousStage !== entry.previous.stage
      ) {
        moveNimbusProject(entry.previous.id, entry.previousStage);
      }
      saveNimbusProject(
        {
          description: entry.previous.description,
          dueDateKey: entry.previous.dueDateKey ?? "",
          imageDataUrl: entry.previous.imageDataUrl,
          label: entry.previous.label,
          linkedCourseId: entry.previous.linkedCourseId ?? "",
          stage: entry.previous.stage,
          title: entry.previous.title,
          urgent: entry.previous.urgent,
        },
        entry.previous.id,
      );
    }
    return {
      detail: entry.label,
      title: "Reverted",
    };
  }

  if (entry.kind === "calendar-upsert") {
    if (entry.createdId) {
      deleteNimbusCalendarRecord(entry.createdId);
    } else if (entry.previous) {
      restoreNimbusCalendarRecord(entry.previous);
    }
    return {
      detail: entry.label,
      title: "Reverted",
    };
  }

  if (entry.kind === "calendar-batch") {
    for (const id of entry.createdIds) {
      deleteNimbusCalendarRecord(id);
    }
    return {
      detail: `Removed ${entry.createdIds.length} calendar event${entry.createdIds.length === 1 ? "" : "s"}.`,
      title: "Reverted",
    };
  }

  if (entry.kind === "calendar-clear") {
    for (const record of entry.previous) {
      restoreNimbusCalendarRecord(record);
    }
    return {
      detail: `Restored ${entry.previous.length} calendar event${entry.previous.length === 1 ? "" : "s"}.`,
      title: "Reverted",
    };
  }

  const _exhaustive: never = entry;
  return _exhaustive;
}

/** Clear undo when switching owners. */
export function clearNimbusUndoStack() {
  stack.length = 0;
}

export function describeNimbusUndoAvailability() {
  const label = peekNimbusUndoLabel();
  if (!label) return "No Nimbus action to revert.";
  return `Can revert: ${label}`;
}

// Keep list helpers available for apply snapshots without circular imports noise.
export function findNote(id: string) {
  return listNimbusNotes().find((note) => note.id === id) ?? null;
}

export function findProject(id: string) {
  return listNimbusProjects().find((project) => project.id === id) ?? null;
}

export function findCalendar(id: string) {
  return getNimbusCalendarRecord(id);
}
