"use client";

import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValue,
  useReducedMotion,
} from "framer-motion";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";

import { NimbusEmptyState } from "@/components/brand/nimbus-empty-state";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import {
  modalBackdropVariants,
  modalPanelVariants,
  reducedModalPanelVariants,
} from "@/lib/design/motion";
import {
  nimbusNoteTones,
  type NimbusNote,
  type NimbusNoteTone,
} from "@/lib/nimbus-notes";

import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import styles from "./notes-workspace.module.css";
import { useNimbusNotes } from "./use-nimbus-notes";

type EditorState =
  | Readonly<{ kind: "create" }>
  | Readonly<{
      body: string;
      kind: "edit";
      note: NimbusNote;
      tone: NimbusNoteTone;
    }>;

type DragSession = Readonly<{
  height: number;
  id: string;
  note: NimbusNote;
  offsetX: number;
  offsetY: number;
  pointerId: number;
  width: number;
}>;

const layoutSpring = {
  damping: 34,
  mass: 0.7,
  stiffness: 420,
  type: "spring" as const,
};

function formatStamp(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function moveNoteBefore(
  notes: readonly NimbusNote[],
  draggedId: string,
  targetId: string,
) {
  if (draggedId === targetId) return [...notes];
  const from = notes.findIndex((note) => note.id === draggedId);
  const to = notes.findIndex((note) => note.id === targetId);
  if (from < 0 || to < 0) return [...notes];

  const next = [...notes];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return [...notes];
  next.splice(to, 0, moved);
  return next;
}

function ColorSwatches({
  onChange,
  value,
}: Readonly<{
  onChange: (tone: NimbusNoteTone) => void;
  value: NimbusNoteTone;
}>) {
  return (
    <div aria-label="Note color" className={styles.swatches} role="group">
      {nimbusNoteTones.map((tone) => (
        <button
          aria-label={tone}
          aria-pressed={value === tone}
          className={styles.swatch}
          data-active={value === tone}
          data-tone={tone}
          key={tone}
          onClick={() => onChange(tone)}
          type="button"
        />
      ))}
    </div>
  );
}

function NoteFace({
  interactive,
  note,
  onOpen,
  onPointerDownHandle,
}: Readonly<{
  interactive: boolean;
  note: NimbusNote;
  onOpen?: (note: NimbusNote) => void;
  onPointerDownHandle?: (
    noteId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}>) {
  return (
    <article className={styles.card} data-tone={note.tone}>
      {interactive && onPointerDownHandle !== undefined ? (
        <button
          aria-label="Drag to reorder"
          className={styles.dragHandle}
          onPointerDown={(event) => onPointerDownHandle(note.id, event)}
          type="button"
        >
          <span aria-hidden="true" />
        </button>
      ) : (
        <span aria-hidden="true" className={styles.dragHandleStatic}>
          <span />
        </span>
      )}

      {interactive && onOpen !== undefined ? (
        <button
          className={styles.cardOpen}
          onClick={() => onOpen(note)}
          type="button"
        >
          <p className={styles.body}>{note.body}</p>
          <time dateTime={note.updatedAt}>{formatStamp(note.updatedAt)}</time>
        </button>
      ) : (
        <div className={styles.cardOpen}>
          <p className={styles.body}>{note.body}</p>
          <time dateTime={note.updatedAt}>{formatStamp(note.updatedAt)}</time>
        </div>
      )}
    </article>
  );
}

function StickyNoteCard({
  isDragging,
  layoutEnabled,
  note,
  onOpen,
  onPointerDownHandle,
}: Readonly<{
  isDragging: boolean;
  layoutEnabled: boolean;
  note: NimbusNote;
  onOpen: (note: NimbusNote) => void;
  onPointerDownHandle: (
    noteId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}>) {
  return (
    <motion.div
      className={styles.cardSlot}
      data-dragging={isDragging ? "true" : undefined}
      data-note-id={note.id}
      layout={layoutEnabled}
      transition={layoutSpring}
    >
      <NoteFace
        interactive
        note={note}
        onOpen={onOpen}
        onPointerDownHandle={onPointerDownHandle}
      />
    </motion.div>
  );
}

export function NotesWorkspace() {
  const { add, notes, remove, reorder, restore, update } = useNimbusNotes();
  const toast = useNimbusToast();
  const shouldReduceMotion = useReducedMotion() === true;
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const orderedNotesRef = useRef<NimbusNote[]>([...notes]);
  const notesRef = useRef(notes);
  const reorderRef = useRef(reorder);
  const [portalReady, setPortalReady] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [draft, setDraft] = useState("");
  const [draftTone, setDraftTone] = useState<NimbusNoteTone>("butter");
  const [error, setError] = useState<string | null>(null);
  const [orderedNotes, setOrderedNotes] = useState<NimbusNote[]>(() => [
    ...notes,
  ]);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const ghostX = useMotionValue(0);
  const ghostY = useMotionValue(0);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    notesRef.current = notes;
    reorderRef.current = reorder;
  }, [notes, reorder]);

  useEffect(() => {
    if (dragRef.current !== null) return;
    orderedNotesRef.current = [...notes];
    setOrderedNotes([...notes]);
  }, [notes]);

  useEffect(() => {
    if (editor === null) return;
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditor(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [editor]);

  const closeEditor = () => {
    setEditor(null);
    setDraft("");
    setDraftTone("butter");
    setError(null);
  };

  const openCreate = () => {
    setDraft("");
    setDraftTone("butter");
    setError(null);
    setEditor({ kind: "create" });
  };

  const quickCreateIntent = useDashboardNavigationStore(
    (state) => state.quickCreateIntent,
  );
  const clearQuickCreate = useDashboardNavigationStore(
    (state) => state.clearQuickCreate,
  );

  useEffect(() => {
    if (quickCreateIntent !== "note") return;
    openCreate();
    clearQuickCreate();
  }, [clearQuickCreate, quickCreateIntent]);

  const openEdit = (note: NimbusNote) => {
    setDraft(note.body);
    setDraftTone(note.tone);
    setError(null);
    setEditor({ body: note.body, kind: "edit", note, tone: note.tone });
  };

  const saveEditor = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editor === null) return;

    try {
      if (editor.kind === "create") {
        add(draft, draftTone);
        toast.push({
          title: "Note saved",
          detail: "Pinned to your board.",
          tone: "success",
        });
      } else {
        update(editor.note.id, { body: draft, tone: draftTone });
        toast.push({ title: "Note updated", tone: "success" });
      }
      closeEditor();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  };

  const deleteFromEditor = () => {
    if (editor === null || editor.kind !== "edit") return;
    const snapshot = editor.note;
    remove(snapshot.id);
    closeEditor();
    toast.push({
      title: "Note deleted",
      tone: "danger",
      undoLabel: "Undo",
      onUndo: () => {
        restore(snapshot);
      },
    });
  };

  useEffect(() => {
    if (dragSession === null) return;

    const onPointerMove = (event: PointerEvent) => {
      const session = dragRef.current;
      if (session === null || session.pointerId !== event.pointerId) return;

      ghostX.set(event.clientX - session.offsetX);
      ghostY.set(event.clientY - session.offsetY);

      const target = document
        .elementsFromPoint(event.clientX, event.clientY)
        .find((node) => {
          if (!(node instanceof HTMLElement)) return false;
          const id = node.dataset.noteId;
          return typeof id === "string" && id.length > 0 && id !== session.id;
        });

      if (!(target instanceof HTMLElement)) return;
      const overId = target.dataset.noteId;
      if (overId === undefined) return;

      const current = orderedNotesRef.current;
      const next = moveNoteBefore(current, session.id, overId);
      if (next.every((note, index) => note.id === current[index]?.id)) return;

      orderedNotesRef.current = next;
      setOrderedNotes(next);
    };

    const onPointerUp = (event: PointerEvent) => {
      const session = dragRef.current;
      if (session === null || session.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setDragSession(null);

      const nextIds = orderedNotesRef.current.map((note) => note.id);
      const currentIds = notesRef.current.map((note) => note.id);
      const unchanged =
        nextIds.length === currentIds.length &&
        nextIds.every((id, index) => id === currentIds[index]);
      if (!unchanged) reorderRef.current(nextIds);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [dragSession, ghostX, ghostY]);

  const handlePointerDownHandle = (
    noteId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const note = orderedNotesRef.current.find((entry) => entry.id === noteId);
    const slot = event.currentTarget.closest(`.${styles.cardSlot}`);
    if (note === undefined || !(slot instanceof HTMLElement)) return;

    const rect = slot.getBoundingClientRect();
    const session: DragSession = {
      height: rect.height,
      id: noteId,
      note,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      pointerId: event.pointerId,
      width: rect.width,
    };
    ghostX.set(rect.left);
    ghostY.set(rect.top);
    dragRef.current = session;
    setDragSession(session);
  };

  const panelVariants = shouldReduceMotion
    ? reducedModalPanelVariants
    : modalPanelVariants;

  const isEditing = editor?.kind === "edit";
  const modalTitle = isEditing ? "Edit note" : "Add note";
  const layoutEnabled = !shouldReduceMotion;

  const dragGhost =
    portalReady && dragSession !== null && typeof document !== "undefined"
      ? createPortal(
          <motion.div
            aria-hidden="true"
            className={styles.dragGhost}
            initial={false}
            style={{
              height: dragSession.height,
              width: dragSession.width,
              x: ghostX,
              y: ghostY,
            }}
          >
            <NoteFace interactive={false} note={dragSession.note} />
          </motion.div>,
          document.body,
        )
      : null;

  const editorModal =
    portalReady && typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {editor !== null ? (
              <div className={styles.modalRoot} key="notes-editor">
                <motion.button
                  aria-label="Close dialog"
                  className={styles.modalBackdrop}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  onClick={closeEditor}
                  type="button"
                  variants={modalBackdropVariants}
                />
                <motion.div
                  aria-labelledby={titleId}
                  aria-modal="true"
                  className={styles.modal}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  ref={panelRef}
                  role="dialog"
                  tabIndex={-1}
                  variants={panelVariants}
                >
                  <header className={styles.modalHeader}>
                    <div>
                      <span>Sticky notes</span>
                      <h3 id={titleId}>{modalTitle}</h3>
                    </div>
                    <button
                      aria-label="Close"
                      className={styles.modalClose}
                      onClick={closeEditor}
                      type="button"
                    >
                      ×
                    </button>
                  </header>
                  <form className={styles.modalForm} onSubmit={saveEditor}>
                    <label className={styles.modalField}>
                      <span>Note</span>
                      <textarea
                        autoFocus
                        maxLength={4000}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder="What’s on your mind?"
                        required
                        rows={4}
                        value={draft}
                      />
                    </label>
                    <div className={styles.modalField}>
                      <span>Color</span>
                      <ColorSwatches
                        onChange={setDraftTone}
                        value={draftTone}
                      />
                    </div>
                    {error ? (
                      <p className={styles.error} role="alert">
                        {error}
                      </p>
                    ) : null}
                    <div className={styles.modalFooter}>
                      {isEditing ? (
                        <button
                          className={styles.danger}
                          onClick={deleteFromEditor}
                          type="button"
                        >
                          Delete
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className={styles.modalFooterEnd}>
                        <button
                          className={styles.ghost}
                          onClick={closeEditor}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className={styles.primary}
                          disabled={draft.trim().length === 0}
                          type="submit"
                        >
                          {isEditing ? "Save" : "Add note"}
                        </button>
                      </div>
                    </div>
                  </form>
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <section aria-label="Notes" className={styles.workspace}>
      <div className={styles.toolbar}>
        <p className={styles.hint}>
          Drag the tape to rearrange. Click a note to edit.
        </p>
        <button className={styles.addPill} onClick={openCreate} type="button">
          <span aria-hidden="true">+</span>
          Add note
        </button>
      </div>

      {orderedNotes.length === 0 ? (
        <NimbusEmptyState
          action={
            <button className={styles.addPill} onClick={openCreate} type="button">
              <span aria-hidden="true">+</span>
              Add note
            </button>
          }
          body="Drop reminders, class ideas, or loose thoughts here."
          title="Nothing here yet"
          variant={{ kind: "expression", name: "sleeping" }}
        />
      ) : (
        <LayoutGroup>
          <div
            className={styles.list}
            data-dragging={dragSession !== null ? "true" : undefined}
            ref={boardRef}
          >
            {orderedNotes.map((note) => (
              <StickyNoteCard
                isDragging={dragSession?.id === note.id}
                key={note.id}
                layoutEnabled={layoutEnabled}
                note={note}
                onOpen={openEdit}
                onPointerDownHandle={handlePointerDownHandle}
              />
            ))}
          </div>
        </LayoutGroup>
      )}

      {dragGhost}
      {editorModal}
    </section>
  );
}
