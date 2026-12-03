"use client";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

import { useNimbusCalendar } from "@/components/dashboard/use-nimbus-calendar";
import { NimbusDatePopover } from "@/components/ui/nimbus-date-popover";
import { PillSelect } from "@/components/ui/pill-select";
import {
  modalBackdropVariants,
  modalPanelVariants,
  reducedModalPanelVariants,
} from "@/lib/design/motion";
import { saveNimbusProjectLinkedToNote } from "@/lib/nimbus-projects";

import type {
  NewUniversityNote,
  UniversityCourseId,
  UniversityNote,
  UniversityNoteKind,
  UniversityNoteUpdate,
} from "./university-record";
import { universityNoteKindLabels } from "./university-record";
import styles from "./university-operations-dashboard.module.css";

const allNoteKindOptions = [
  { id: "midterm", label: universityNoteKindLabels.midterm },
  { id: "final", label: universityNoteKindLabels.final },
  { id: "assignment", label: universityNoteKindLabels.assignment },
  { id: "presentation", label: universityNoteKindLabels.presentation },
  { id: "note", label: universityNoteKindLabels.note },
] as const satisfies readonly { id: UniversityNoteKind; label: string }[];

const scheduleEligibleKinds = new Set<UniversityNoteKind>([
  "assignment",
  "final",
  "midterm",
  "presentation",
]);

const projectsEligibleKinds = new Set<UniversityNoteKind>([
  "assignment",
  "presentation",
]);

const noteDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Madrid",
  year: "numeric",
});

const kindOrder: readonly UniversityNoteKind[] = [
  "midterm",
  "final",
  "assignment",
  "presentation",
  "note",
];

type UniversityNotePanelProps = Readonly<{
  allowedKinds?: readonly UniversityNoteKind[];
  compact?: boolean;
  courseId: UniversityCourseId;
  courseName: string;
  notes: readonly UniversityNote[];
  onAdd: (input: NewUniversityNote) => Promise<UniversityNote | void>;
  onCollapse?: () => void;
  onEdit: (input: UniversityNoteUpdate) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}>;

function todayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The note could not be updated.";
}

function weekdayFromDateKey(dateKey: string) {
  return new Date(`${dateKey}T12:00:00`).getDay();
}

export function UniversityNotePanel({
  allowedKinds,
  compact = false,
  courseId,
  courseName,
  notes,
  onAdd,
  onCollapse,
  onEdit,
  onRemove,
}: UniversityNotePanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const kindAllow = useMemo(() => {
    if (!allowedKinds || allowedKinds.length === 0) return null;
    return new Set(allowedKinds);
  }, [allowedKinds]);
  const noteKindOptions = useMemo(
    () =>
      kindAllow
        ? allNoteKindOptions.filter((option) => kindAllow.has(option.id))
        : [...allNoteKindOptions],
    [kindAllow],
  );
  const visibleNotes = useMemo(
    () =>
      kindAllow
        ? notes.filter((note) => kindAllow.has(note.kind))
        : notes,
    [kindAllow, notes],
  );
  const defaultKind: UniversityNoteKind =
    noteKindOptions[0]?.id ?? "note";
  const pendingGuard = useRef(false);
  const shouldReduceMotion = useReducedMotion() === true;
  const { save: saveCalendarEvent } = useNimbusCalendar();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [deleteCandidateId, setDeleteCandidateId] = useState<string | null>(
    null,
  );
  const [feedback, setFeedback] = useState("");
  const [kind, setKind] = useState<UniversityNoteKind>(defaultKind);
  const [notedOn, setNotedOn] = useState(todayDateKey);
  const [content, setContent] = useState("");
  const [addToSchedule, setAddToSchedule] = useState(true);
  const [pinToProjects, setPinToProjects] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    if (!kindAllow || kindAllow.has(kind)) return;
    setKind(defaultKind);
  }, [defaultKind, kind, kindAllow]);

  useEffect(() => {
    if (!composerOpen) return;
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setComposerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [composerOpen]);

  const groupedNotes = useMemo(() => {
    return kindOrder
      .map((groupKind) => ({
        kind: groupKind,
        items: visibleNotes.filter((note) => note.kind === groupKind),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleNotes]);

  const canSchedule = scheduleEligibleKinds.has(kind);
  const canPinToProjects = projectsEligibleKinds.has(kind);

  const resetComposer = () => {
    setContent("");
    setKind(defaultKind);
    setNotedOn(todayDateKey());
    setAddToSchedule(true);
    setPinToProjects(false);
    setEditingNoteId(null);
  };

  const closeComposer = () => {
    setComposerOpen(false);
    resetComposer();
  };

  const openCreateComposer = () => {
    resetComposer();
    setComposerOpen(true);
  };

  const openEditComposer = (note: UniversityNote) => {
    setEditingNoteId(note.id);
    setKind(note.kind);
    setNotedOn(note.notedOn ?? todayDateKey());
    setContent(note.content);
    setAddToSchedule(false);
    setDeleteCandidateId(null);
    setComposerOpen(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (pendingGuard.current) {
      return;
    }

    const input: NewUniversityNote = {
      content,
      courseId,
      kind,
      notedOn: /^\d{4}-\d{2}-\d{2}$/.test(notedOn) ? notedOn : null,
    };

    pendingGuard.current = true;
    setPendingAction("save");
    setFeedback("");

    try {
      if (editingNoteId !== null) {
        await onEdit({ ...input, id: editingNoteId });
        setFeedback(`${universityNoteKindLabels[kind]} updated.`);
      } else {
        const created = await onAdd(input);
        const kindLabel = universityNoteKindLabels[kind];
        const extras: string[] = [];

        if (canSchedule && addToSchedule && input.notedOn !== null) {
          // Due marker on the day — not a fake 09:00–10:00 class block.
          saveCalendarEvent({
            dateKey: input.notedOn,
            endTime: "17:30",
            location: courseName,
            recurrence: "once",
            startTime: "17:00",
            title: `${kindLabel}: ${input.content.trim().slice(0, 72)}`,
            tone: "university",
            weekday: weekdayFromDateKey(input.notedOn),
          });
          extras.push("Schedule");
        }

        if (
          canPinToProjects &&
          pinToProjects &&
          created &&
          typeof created === "object" &&
          "id" in created
        ) {
          saveNimbusProjectLinkedToNote(
            {
              description: kindLabel,
              dueDateKey: input.notedOn ?? "",
              imageDataUrl: null,
              label: courseName,
              linkedCourseId: courseId,
              stage: "todo",
              title: input.content.trim().slice(0, 96),
              urgent: false,
            },
            {
              courseId,
              courseName,
              noteId: created.id,
              noteKind: kind as "assignment" | "presentation",
            },
          );
          extras.push("Projects");
        }

        setFeedback(
          extras.length > 0
            ? `${kindLabel} saved · pinned to ${extras.join(" + ")}.`
            : `${kindLabel} saved.`,
        );
      }

      setComposerOpen(false);
      resetComposer();
    } catch (error: unknown) {
      setFeedback(getErrorMessage(error));
    } finally {
      pendingGuard.current = false;
      setPendingAction(null);
    }
  };

  const handleDelete = async (note: UniversityNote) => {
    if (pendingGuard.current) {
      return;
    }

    pendingGuard.current = true;
    setPendingAction(note.id);
    setFeedback("");

    try {
      await onRemove(note.id);
      setDeleteCandidateId(null);
      setFeedback(`${universityNoteKindLabels[note.kind]} deleted.`);
    } catch (error: unknown) {
      setFeedback(getErrorMessage(error));
    } finally {
      pendingGuard.current = false;
      setPendingAction(null);
    }
  };

  const panelVariants = shouldReduceMotion
    ? reducedModalPanelVariants
    : modalPanelVariants;

  const composer =
    portalReady && typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {composerOpen ? (
              <div className={styles.noteModalRoot} key="university-note-modal">
                <motion.button
                  aria-label="Close dialog"
                  className={styles.noteModalBackdrop}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  onClick={closeComposer}
                  type="button"
                  variants={modalBackdropVariants}
                />
                <motion.div
                  aria-labelledby={titleId}
                  aria-modal="true"
                  className={styles.noteModal}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  ref={panelRef}
                  role="dialog"
                  tabIndex={-1}
                  variants={panelVariants}
                >
                  <header className={styles.noteModalHeader}>
                    <div>
                      <span>Course log</span>
                      <h3 id={titleId}>
                        {editingNoteId === null ? "Add note" : "Edit note"}
                      </h3>
                    </div>
                    <button
                      aria-label="Close"
                      className={styles.noteModalIcon}
                      onClick={closeComposer}
                      type="button"
                    >
                      ×
                    </button>
                  </header>

                  <form
                    className={styles.noteModalForm}
                    onSubmit={handleSubmit}
                  >
                    <div className={styles.compactFormRow}>
                      <PillSelect
                        label="Type"
                        name="kind"
                        onChange={(value) =>
                          setKind(value as UniversityNoteKind)
                        }
                        options={noteKindOptions.map((option) => ({
                          label: option.label,
                          value: option.id,
                        }))}
                        value={kind}
                      />
                      <NimbusDatePopover
                        label="Date"
                        onChange={setNotedOn}
                        value={notedOn}
                      />
                    </div>

                    <label className={styles.noteModalField}>
                      <span>Details</span>
                      <textarea
                        maxLength={3000}
                        name="content"
                        onChange={(event) => setContent(event.target.value)}
                        placeholder="Topic, room, weight, or anything announced in class"
                        required
                        rows={3}
                        value={content}
                      />
                    </label>

                    {canSchedule && editingNoteId === null ? (
                      <label className={styles.scheduleToggle}>
                        <input
                          checked={addToSchedule}
                          onChange={(event) =>
                            setAddToSchedule(event.target.checked)
                          }
                          type="checkbox"
                        />
                        <span>Also add this date to Schedule</span>
                      </label>
                    ) : null}

                    {canPinToProjects && editingNoteId === null ? (
                      <label className={styles.scheduleToggle}>
                        <input
                          checked={pinToProjects}
                          onChange={(event) =>
                            setPinToProjects(event.target.checked)
                          }
                          type="checkbox"
                        />
                        <span>Pin to Projects board</span>
                      </label>
                    ) : null}

                    <div className={styles.noteModalFooter}>
                      <button
                        className={styles.ghostCompact}
                        onClick={closeComposer}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className={styles.primaryButton}
                        disabled={pendingAction !== null}
                        type="submit"
                      >
                        {pendingAction === "save" ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>,
          document.body,
        )
      : null;

  const noteItems = compact
    ? visibleNotes
    : groupedNotes.flatMap((group) => group.items);

  return (
    <section
      aria-labelledby="university-notes-title"
      className={compact ? styles.courseLogCard : styles.surface}
      data-compact={compact ? "true" : undefined}
    >
      <header className={styles.sectionHeading}>
        <div>
          <span>Course log</span>
          <h3 id="university-notes-title">{courseName}</h3>
        </div>
        <div className={styles.noteHeadingActions}>
          <button
            aria-label="Add note"
            className={styles.addNotePill}
            onClick={openCreateComposer}
            type="button"
          >
            <span aria-hidden="true">+</span>
            Add
          </button>
          {onCollapse ? (
            <button
              aria-label="Close course log"
              className={styles.collapseLogButton}
              onClick={onCollapse}
              type="button"
            >
              Close
            </button>
          ) : null}
        </div>
      </header>

      {visibleNotes.length === 0 ? (
        <div className={styles.emptyState}>
          <strong>No notes yet</strong>
          <p>
            {kindAllow?.has("assignment")
              ? "Add a deliverable, presentation, or quick note."
              : "Add a midterm, final, or quick note for this course."}
          </p>
        </div>
      ) : compact ? (
        <ol className={styles.noteList}>
          {noteItems.map((note) => {
            const isConfirmingDelete = deleteCandidateId === note.id;
            return (
              <li key={note.id}>
                <div className={styles.recordTopline}>
                  <span>{universityNoteKindLabels[note.kind]}</span>
                  <time
                    dateTime={note.notedOn ?? note.updatedAt.slice(0, 10)}
                  >
                    {noteDateFormatter.format(
                      new Date(
                        `${note.notedOn ?? note.updatedAt.slice(0, 10)}T12:00:00`,
                      ),
                    )}
                  </time>
                </div>
                <p>{note.content}</p>
                <div className={styles.recordActions}>
                  {isConfirmingDelete ? (
                    <>
                      <button
                        className={styles.dangerButton}
                        disabled={pendingAction !== null}
                        onClick={() => void handleDelete(note)}
                        type="button"
                      >
                        {pendingAction === note.id
                          ? "Deleting…"
                          : "Confirm delete"}
                      </button>
                      <button
                        disabled={pendingAction !== null}
                        onClick={() => setDeleteCandidateId(null)}
                        type="button"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => openEditComposer(note)}
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleteCandidateId(note.id)}
                        type="button"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className={styles.noteGroups}>
          {groupedNotes.map((group) => (
            <section
              aria-label={universityNoteKindLabels[group.kind]}
              className={styles.noteGroup}
              key={group.kind}
            >
              <header className={styles.noteGroupHeader}>
                <h4>{universityNoteKindLabels[group.kind]}</h4>
                <span>{group.items.length}</span>
              </header>
              <ol className={styles.noteList}>
                {group.items.map((note) => {
                  const isConfirmingDelete = deleteCandidateId === note.id;

                  return (
                    <li key={note.id}>
                      <div className={styles.recordTopline}>
                        <span>{universityNoteKindLabels[note.kind]}</span>
                        <time
                          dateTime={note.notedOn ?? note.updatedAt.slice(0, 10)}
                        >
                          {noteDateFormatter.format(
                            new Date(
                              `${note.notedOn ?? note.updatedAt.slice(0, 10)}T12:00:00`,
                            ),
                          )}
                        </time>
                      </div>
                      <p>{note.content}</p>
                      <div className={styles.recordActions}>
                        {isConfirmingDelete ? (
                          <>
                            <button
                              className={styles.dangerButton}
                              disabled={pendingAction !== null}
                              onClick={() => void handleDelete(note)}
                              type="button"
                            >
                              {pendingAction === note.id
                                ? "Deleting…"
                                : "Confirm delete"}
                            </button>
                            <button
                              disabled={pendingAction !== null}
                              onClick={() => setDeleteCandidateId(null)}
                              type="button"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => openEditComposer(note)}
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => setDeleteCandidateId(note.id)}
                              type="button"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      <p aria-live="polite" className={styles.feedback}>
        {feedback}
      </p>

      {composer}
    </section>
  );
}
