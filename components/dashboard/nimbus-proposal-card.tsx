"use client";

import type {
  PresentAgenda,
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

import styles from "./nimbus-assistant.module.css";

const WEEKDAY_SHORT = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export type ProposalCardState =
  | "pending"
  | "applied"
  | "rejected"
  | "error"
  | "drafting"
  | "tool-error";

export type NimbusProposalKind =
  | "calendar"
  | "calendar-batch"
  | "project"
  | "note"
  | "delete"
  | "clear-calendar"
  | "section"
  | "revert"
  | "university";

type NimbusProposalCardProps = Readonly<{
  errorMessage?: string;
  kind: NimbusProposalKind;
  onApprove: () => void;
  onReject: () => void;
  proposal:
    | ProposeCalendarBatch
    | ProposeCalendarChange
    | ProposeClearCalendar
    | ProposeDelete
    | ProposeNoteChange
    | ProposeProjectChange
    | ProposeSectionRequest
    | ProposeRevertLastChange
    | ProposeUniversityAssignment
    | null;
  state: ProposalCardState;
  summary: string;
}>;

function kindLabel(kind: NimbusProposalKind) {
  if (kind === "section") return "Section request";
  if (kind === "revert") return "Revert";
  if (kind === "delete") return "Delete";
  if (kind === "clear-calendar") return "Clear calendar";
  if (kind === "calendar-batch") return "Calendar import";
  if (kind === "university") return "University assignment";
  return kind;
}

function formatCalendarLine(event: {
  dateKey: string;
  endTime: string;
  location: string;
  recurrence: "once" | "weekly";
  startTime: string;
  title: string;
  weekday: number | null;
}) {
  const day =
    event.recurrence === "weekly" && event.weekday !== null
      ? WEEKDAY_SHORT[event.weekday] ?? "?"
      : null;
  const when =
    event.recurrence === "weekly"
      ? `${day ?? "Day?"} · ${event.startTime}–${event.endTime}`
      : `${event.dateKey || "Date TBD"} · ${event.startTime}–${event.endTime}`;
  const place = event.location.trim() ? ` · ${event.location.trim()}` : "";
  return `${event.title} — ${when}${place}`;
}

export function NimbusAgendaCard({
  agenda,
  drafting = false,
}: {
  agenda: PresentAgenda | null;
  drafting?: boolean;
}) {
  if (drafting || !agenda) {
    return (
      <div className={styles.agendaCard}>
        <p className={styles.proposalKind}>Agenda</p>
        <p className={styles.statusLine}>Building day card…</p>
      </div>
    );
  }

  return (
    <div className={styles.agendaCard}>
      <p className={styles.proposalKind}>Agenda</p>
      <p className={styles.agendaHeading}>{agenda.heading}</p>
      {agenda.items.length === 0 ? (
        <p className={styles.agendaEmpty}>Nothing on the calendar.</p>
      ) : (
        <ul className={styles.agendaList}>
          {agenda.items.map((item) => {
            const place = item.location.trim()
              ? ` · ${item.location.trim()}`
              : "";
            return (
              <li key={`${item.startTime}-${item.title}`}>
                <span className={styles.agendaTime}>
                  {item.startTime}–{item.endTime}
                </span>
                <span className={styles.agendaTitle}>
                  {item.title}
                  {place}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {agenda.note.trim() ? (
        <p className={styles.agendaNote}>{agenda.note.trim()}</p>
      ) : null}
    </div>
  );
}

function metaLines(
  kind: NimbusProposalCardProps["kind"],
  proposal: NimbusProposalCardProps["proposal"],
): string[] {
  if (!proposal) return [];
  if (kind === "calendar-batch") {
    const batch = proposal as ProposeCalendarBatch;
    return batch.events.map((event) => formatCalendarLine(event));
  }
  if (kind === "calendar") {
    const item = proposal as ProposeCalendarChange;
    return [formatCalendarLine(item)];
  }
  if (kind === "project") {
    const item = proposal as ProposeProjectChange;
    if (item.action === "delete") {
      return [`Delete · ${item.title}`];
    }
    return [
      `${item.action} · ${item.title}`,
      `Stage: ${item.stage}${item.urgent ? " · urgent" : ""}`,
      item.dueDateKey.trim() ? `Due ${item.dueDateKey}` : "No due date",
      item.label.trim() ? item.label : "No label",
    ];
  }
  if (kind === "delete") {
    const batch = proposal as ProposeDelete;
    return batch.items.map(
      (item) => `${item.target} · ${item.label}`,
    );
  }
  if (kind === "clear-calendar") {
    return ["Remove every event on this calendar"];
  }
  if (kind === "section") {
    const item = proposal as ProposeSectionRequest;
    return [
      item.sectionName,
      item.details.slice(0, 160) + (item.details.length > 160 ? "…" : ""),
      item.why.trim() ? item.why.slice(0, 120) : "No extra why",
    ];
  }
  if (kind === "revert") {
    return ["Undo the last change Nimbus applied"];
  }
  if (kind === "university") {
    const item = proposal as ProposeUniversityAssignment;
    return [
      item.title,
      `Course ${item.courseId}`,
      `Due ${item.dueAt}`,
      item.status,
    ];
  }
  const item = proposal as ProposeNoteChange;
  if (item.action === "recolor-all") {
    return [`All notes → ${item.tone}`];
  }
  if (item.action === "delete") {
    return ["Delete note"];
  }
  return [
    `${item.action} · ${item.tone}`,
    item.body.slice(0, 140) + (item.body.length > 140 ? "…" : ""),
  ];
}

export function NimbusProposalCard({
  errorMessage,
  kind,
  onApprove,
  onReject,
  proposal,
  state,
  summary,
}: NimbusProposalCardProps) {
  const lines = metaLines(kind, proposal);
  const approveLabel =
    kind === "section"
      ? "Start building"
      : kind === "revert"
        ? "Revert"
        : kind === "delete"
          ? "Delete"
          : kind === "clear-calendar"
            ? "Clear all"
            : kind === "calendar-batch"
              ? "Approve all"
              : "Approve";

  return (
    <div className={styles.proposal}>
      <p className={styles.proposalKind}>{kindLabel(kind)}</p>
      <p className={styles.proposalSummary}>{summary}</p>
      {lines.length > 0 ? (
        <div className={styles.proposalMeta}>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {state === "drafting" ? (
        <p className={styles.statusLine}>Drafting proposal…</p>
      ) : null}
      {state === "tool-error" ? (
        <p className={styles.statusLine}>
          {errorMessage || "Proposal failed."}
        </p>
      ) : null}
      {state === "pending" ? (
        <div className={styles.proposalActions}>
          <button
            className={styles.proposalButton}
            data-tone="approve"
            onClick={onApprove}
            type="button"
          >
            {approveLabel}
          </button>
          <button className={styles.proposalButton} onClick={onReject} type="button">
            Reject
          </button>
        </div>
      ) : null}
      {state === "applied" || state === "rejected" || state === "error" ? (
        <p className={styles.statusLine}>
          {state === "applied"
            ? kind === "section"
              ? "In the works — you'll be notified when it's on your OS."
              : kind === "revert"
                ? "Reverted."
                : "Applied."
            : state === "rejected"
              ? "Rejected."
              : errorMessage || "Could not apply."}
        </p>
      ) : null}
    </div>
  );
}
