"use client";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import type {
  NewStrengthTrainingSession,
  StrengthTrainingFocus,
  StrengthTrainingSession,
  StrengthTrainingSessionUpdate,
} from "./strength-physique-record";
import { compressStrengthPhoto } from "./compress-strength-photo";
import styles from "./strength-month-calendar.module.css";

type StrengthMonthCalendarProps = Readonly<{
  onAdd: (input: NewStrengthTrainingSession) => Promise<void>;
  onEdit: (input: StrengthTrainingSessionUpdate) => Promise<void>;
  onRemove: (sessionId: string) => Promise<void>;
  sessions: readonly StrengthTrainingSession[];
}>;

type DayEditorState =
  | Readonly<{ kind: "closed" }>
  | Readonly<{
      kind: "create";
      dateKey: string;
      focus: StrengthTrainingFocus;
      notes: string;
      photoDataUrl: string | null;
    }>
  | Readonly<{
      kind: "edit";
      dateKey: string;
      focus: StrengthTrainingFocus;
      notes: string;
      photoDataUrl: string | null;
      session: StrengthTrainingSession;
    }>;

const focusOptions = [
  { id: "push", label: "Push" },
  { id: "pull", label: "Pull" },
  { id: "legs", label: "Legs" },
  { id: "custom", label: "Custom" },
] as const satisfies readonly {
  id: StrengthTrainingFocus;
  label: string;
}[];

const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, delta: number) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatDayLabel(dateKey: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${dateKey}T12:00:00`));
}

function emptySessionFields(dateKey: string): NewStrengthTrainingSession {
  return {
    exercises: [],
    focus: "push",
    mobilityWork: false,
    notes: "",
    occurredOn: dateKey,
    perceivedExertion: null,
    photoDataUrl: null,
    physiqueNotes: "",
    recoveryWork: false,
    reflection: "",
  };
}

export function StrengthMonthCalendar({
  onAdd,
  onEdit,
  onRemove,
  sessions,
}: StrengthMonthCalendarProps) {
  const [monthAnchor, setMonthAnchor] = useState(() =>
    startOfMonth(new Date()),
  );
  const [editor, setEditor] = useState<DayEditorState>({ kind: "closed" });
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const todayKey = toDateKey(new Date());

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, StrengthTrainingSession>();
    for (const session of sessions) {
      const existing = map.get(session.occurredOn);
      if (existing === undefined) {
        map.set(session.occurredOn, session);
        continue;
      }
      if (session.updatedAt > existing.updatedAt) {
        map.set(session.occurredOn, session);
      }
    }
    return map;
  }, [sessions]);

  const monthSessions = useMemo(() => {
    const prefix = `${monthAnchor.getFullYear()}-${String(monthAnchor.getMonth() + 1).padStart(2, "0")}`;
    return sessions.filter((session) => session.occurredOn.startsWith(prefix));
  }, [monthAnchor, sessions]);

  const monthCount = monthSessions.length;
  const focusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      custom: 0,
      legs: 0,
      pull: 0,
      push: 0,
    };
    for (const session of monthSessions) {
      counts[session.focus] = (counts[session.focus] ?? 0) + 1;
    }
    return counts;
  }, [monthSessions]);

  const lastFocus = sessions[0]?.focus ?? null;

  const calendarDays = useMemo(() => {
    const year = monthAnchor.getFullYear();
    const month = monthAnchor.getMonth();
    const first = startOfMonth(monthAnchor);
    const mondayOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<
      Readonly<{ dateKey: string; dayNumber: number; inMonth: boolean }>
    > = [];

    for (let index = 0; index < mondayOffset; index += 1) {
      const date = new Date(year, month, index - mondayOffset + 1);
      cells.push({
        dateKey: toDateKey(date),
        dayNumber: date.getDate(),
        inMonth: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      cells.push({
        dateKey: toDateKey(date),
        dayNumber: day,
        inMonth: true,
      });
    }

    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1]!;
      const date = new Date(`${last.dateKey}T12:00:00`);
      date.setDate(date.getDate() + 1);
      cells.push({
        dateKey: toDateKey(date),
        dayNumber: date.getDate(),
        inMonth: false,
      });
    }

    return cells;
  }, [monthAnchor]);

  const openDay = (dateKey: string) => {
    const existing = sessionsByDate.get(dateKey);
    setFeedback(null);
    if (existing) {
      setEditor({
        kind: "edit",
        dateKey,
        focus: existing.focus,
        notes: existing.notes,
        photoDataUrl: existing.photoDataUrl,
        session: existing,
      });
      return;
    }
    setEditor({
      kind: "create",
      dateKey,
      focus: "push",
      notes: "",
      photoDataUrl: null,
    });
  };

  const closeEditor = () => {
    setEditor({ kind: "closed" });
    setFeedback(null);
  };

  const handlePhotoChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || editor.kind === "closed") return;

    setFeedback(null);
    try {
      const photoDataUrl = await compressStrengthPhoto(file);
      setEditor({ ...editor, photoDataUrl });
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error ? error.message : "Could not attach that photo.",
      );
    }
  };

  const saveEditor = async () => {
    if (editor.kind === "closed" || isSaving) return;
    setIsSaving(true);
    setFeedback(null);

    try {
      if (editor.kind === "create") {
        await onAdd({
          ...emptySessionFields(editor.dateKey),
          focus: editor.focus,
          notes: editor.notes,
          photoDataUrl: editor.photoDataUrl,
        });
      } else {
        await onEdit({
          exercises: editor.session.exercises,
          focus: editor.focus,
          id: editor.session.id,
          mobilityWork: editor.session.mobilityWork,
          notes: editor.notes,
          occurredOn: editor.dateKey,
          perceivedExertion: editor.session.perceivedExertion,
          photoDataUrl: editor.photoDataUrl,
          physiqueNotes: editor.session.physiqueNotes,
          recoveryWork: editor.session.recoveryWork,
          reflection: editor.session.reflection,
        });
      }
      closeEditor();
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error ? error.message : "Could not save the session.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const deleteEditorSession = async () => {
    if (editor.kind !== "edit" || isSaving) return;
    if (!window.confirm(`Remove the ${formatDayLabel(editor.dateKey)} session?`)) {
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      await onRemove(editor.session.id);
      closeEditor();
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Could not remove the session.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className={styles.calendar} aria-label="Training month">
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <span className={styles.eyebrow}>Training log</span>
          <strong>{formatMonthLabel(monthAnchor)}</strong>
        </div>
        <div className={styles.nav}>
          <button
            aria-label="Previous month"
            className={styles.iconButton}
            onClick={() => setMonthAnchor((current) => addMonths(current, -1))}
            type="button"
          >
            ‹
          </button>
          <button
            className={styles.todayButton}
            onClick={() => setMonthAnchor(startOfMonth(new Date()))}
            type="button"
          >
            Today
          </button>
          <button
            aria-label="Next month"
            className={styles.iconButton}
            onClick={() => setMonthAnchor((current) => addMonths(current, 1))}
            type="button"
          >
            ›
          </button>
        </div>
      </header>

      <div className={styles.metrics}>
        <div>
          <span>This month</span>
          <strong>{monthCount}</strong>
        </div>
        <div>
          <span>Push / Pull / Legs</span>
          <strong>
            {focusCounts.push}/{focusCounts.pull}/{focusCounts.legs}
          </strong>
        </div>
        <div>
          <span>Last focus</span>
          <strong>
            {lastFocus === null
              ? "—"
              : focusOptions.find((option) => option.id === lastFocus)?.label}
          </strong>
        </div>
      </div>

      <div className={styles.weekdays} aria-hidden="true">
        {weekdayLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className={styles.grid} role="grid" aria-label={formatMonthLabel(monthAnchor)}>
        {calendarDays.map((day) => {
          const session = sessionsByDate.get(day.dateKey);
          const isToday = day.dateKey === todayKey;
          return (
            <button
              aria-label={
                session
                  ? `${formatDayLabel(day.dateKey)}, ${session.focus} session`
                  : `${formatDayLabel(day.dateKey)}, no session`
              }
              className={styles.day}
              data-focus={session?.focus}
              data-in-month={day.inMonth ? "true" : "false"}
              data-today={isToday ? "true" : undefined}
              data-trained={session ? "true" : undefined}
              key={day.dateKey}
              onClick={() => openDay(day.dateKey)}
              role="gridcell"
              type="button"
            >
              <span className={styles.dayNumber}>{day.dayNumber}</span>
              {session ? (
                <span className={styles.dayMark} aria-hidden="true">
                  {session.focus === "push"
                    ? "Pu"
                    : session.focus === "pull"
                      ? "Pl"
                      : session.focus === "legs"
                        ? "Lg"
                        : "Cu"}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <p className={styles.hint}>
        Tap a day to log Push, Pull, Legs, or Custom — notes and a photo
        optional.
      </p>

      {editor.kind !== "closed" ? (
        <div className={styles.backdrop}>
          <div
            aria-labelledby="strength-day-editor-title"
            className={styles.editor}
            role="dialog"
          >
            <div className={styles.editorHeader}>
              <div>
                <span className={styles.eyebrow}>
                  {editor.kind === "create" ? "Log session" : "Edit session"}
                </span>
                <h3 id="strength-day-editor-title">
                  {formatDayLabel(editor.dateKey)}
                </h3>
              </div>
              <button
                aria-label="Close"
                className={styles.iconButton}
                onClick={closeEditor}
                type="button"
              >
                ×
              </button>
            </div>

            <div className={styles.focusRow} role="group" aria-label="Focus">
              {focusOptions.map((option) => (
                <button
                  className={styles.focusChip}
                  data-active={editor.focus === option.id ? "true" : undefined}
                  data-focus={option.id}
                  key={option.id}
                  onClick={() => setEditor({ ...editor, focus: option.id })}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
            </div>

            <label className={styles.field}>
              <span>Notes</span>
              <textarea
                onChange={(event) =>
                  setEditor({ ...editor, notes: event.target.value })
                }
                placeholder="How it felt, what you hit…"
                rows={3}
                value={editor.notes}
              />
            </label>

            <div className={styles.photoBlock}>
              <div className={styles.photoHeader}>
                <span>Photo</span>
                <div className={styles.photoActions}>
                  <button
                    className={styles.secondaryButton}
                    onClick={() => photoInputRef.current?.click()}
                    type="button"
                  >
                    {editor.photoDataUrl ? "Replace" : "Attach"}
                  </button>
                  {editor.photoDataUrl ? (
                    <button
                      className={styles.secondaryButton}
                      onClick={() =>
                        setEditor({ ...editor, photoDataUrl: null })
                      }
                      type="button"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>
              <input
                accept="image/*"
                className={styles.hiddenInput}
                onChange={handlePhotoChange}
                ref={photoInputRef}
                type="file"
              />
              {editor.photoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
                <img
                  alt="Session attachment"
                  className={styles.photoPreview}
                  src={editor.photoDataUrl}
                />
              ) : (
                <p className={styles.photoEmpty}>No photo attached</p>
              )}
            </div>

            {feedback ? (
              <p className={styles.feedback} role="alert">
                {feedback}
              </p>
            ) : null}

            <div className={styles.editorFooter}>
              {editor.kind === "edit" ? (
                <button
                  className={styles.deleteButton}
                  disabled={isSaving}
                  onClick={() => void deleteEditorSession()}
                  type="button"
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div className={styles.editorFooterRight}>
                <button
                  className={styles.secondaryButton}
                  onClick={closeEditor}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className={styles.primaryButton}
                  disabled={isSaving}
                  onClick={() => void saveEditor()}
                  type="button"
                >
                  {isSaving ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
