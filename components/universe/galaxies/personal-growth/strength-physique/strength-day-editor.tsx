"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ImageDropField } from "@/components/ui/image-drop-field";
import {
  modalBackdropVariants,
  modalPanelVariants,
  reducedModalPanelVariants,
} from "@/lib/design/motion";

import type { StrengthFocusOption } from "@/lib/training-preferences";

import { compressStrengthPhoto } from "./compress-strength-photo";
import {
  resolveStrengthFocusLabel,
  strengthFocusLabels,
} from "./derive-strength-review";
import type {
  NewStrengthTrainingSession,
  StrengthTrainingSession,
  StrengthTrainingSessionUpdate,
} from "./strength-physique-record";

type StrengthDayEditorProps = Readonly<{
  dateKey: string;
  focusOptions: readonly StrengthFocusOption[];
  isOpen: boolean;
  onClose: () => void;
  onAdd: (input: NewStrengthTrainingSession) => Promise<void>;
  onEdit: (input: StrengthTrainingSessionUpdate) => Promise<void>;
  onRemove: (sessionId: string) => Promise<void>;
  session: StrengthTrainingSession | null;
}>;

function formatDayLabel(dateKey: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${dateKey}T12:00:00`));
}

function emptySessionFields(
  dateKey: string,
  defaultFocus: string,
): NewStrengthTrainingSession {
  return {
    exercises: [],
    focus: defaultFocus,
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

function getFocusableElements(container: HTMLElement) {
  return [
    ...container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      element.getAttribute("aria-hidden") !== "true",
  );
}

export function StrengthDayEditor({
  dateKey,
  focusOptions,
  isOpen,
  onAdd,
  onClose,
  onEdit,
  onRemove,
  session,
}: StrengthDayEditorProps) {
  const defaultFocus = focusOptions[0]?.id ?? "custom";
  const [activeDateKey, setActiveDateKey] = useState(dateKey);
  const [activeSession, setActiveSession] =
    useState<StrengthTrainingSession | null>(session);
  const [focus, setFocus] = useState(session?.focus ?? defaultFocus);
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    session?.photoDataUrl ?? null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const shouldReduceMotion = useReducedMotion() === true;
  const isEdit = activeSession !== null;
  const panelVariants = shouldReduceMotion
    ? reducedModalPanelVariants
    : modalPanelVariants;
  const focusLabelById = Object.fromEntries([
    ...Object.entries(strengthFocusLabels),
    ...focusOptions.map((option) => [option.id, option.label] as const),
  ]);

  useEffect(() => {
    if (!isOpen || dateKey.length === 0) return;

    setActiveDateKey(dateKey);
    setActiveSession(session);
    setFocus(session?.focus ?? defaultFocus);
    setNotes(session?.notes ?? "");
    setPhotoDataUrl(session?.photoDataUrl ?? null);
    setFeedback(null);
    setIsSaving(false);
  }, [dateKey, defaultFocus, isOpen, session]);

  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const frame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel === null) return;
      const focusable = getFocusableElements(panel);
      (focusable[0] ?? panel).focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || panelRef.current === null) return;

      const focusable = getFocusableElements(panelRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (first === undefined || last === undefined) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused.current?.focus();
    };
  }, [isOpen, onClose]);

  const handlePhotoFile = async (file: File) => {
    setFeedback(null);
    setPhotoBusy(true);
    try {
      setPhotoDataUrl(await compressStrengthPhoto(file));
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error ? error.message : "Could not attach that photo.",
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    if (isSaving || activeDateKey.length === 0) return;
    setIsSaving(true);
    setFeedback(null);

    try {
      if (activeSession === null) {
        await onAdd({
          ...emptySessionFields(activeDateKey, defaultFocus),
          focus,
          notes,
          photoDataUrl,
        });
      } else {
        await onEdit({
          exercises: activeSession.exercises,
          focus,
          id: activeSession.id,
          mobilityWork: activeSession.mobilityWork,
          notes,
          occurredOn: activeDateKey,
          perceivedExertion: activeSession.perceivedExertion,
          photoDataUrl,
          physiqueNotes: activeSession.physiqueNotes,
          recoveryWork: activeSession.recoveryWork,
          reflection: activeSession.reflection,
        });
      }
      onClose();
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error ? error.message : "Could not save the session.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async () => {
    if (activeSession === null || isSaving || activeDateKey.length === 0) {
      return;
    }
    if (
      !window.confirm(`Remove the ${formatDayLabel(activeDateKey)} session?`)
    ) {
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      await onRemove(activeSession.id);
      onClose();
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

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <div
          className="strength-day-editor__root"
          data-open="true"
          key="strength-day-editor"
        >
          <motion.button
            aria-label="Close dialog"
            className="strength-day-editor__backdrop"
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={onClose}
            type="button"
            variants={modalBackdropVariants}
          />
          <motion.div
            aria-labelledby="strength-day-editor-title"
            aria-modal="true"
            className="strength-day-editor"
            initial="initial"
            animate="animate"
            exit="exit"
            ref={panelRef}
            role="dialog"
            tabIndex={-1}
            variants={panelVariants}
          >
            <header className="strength-day-editor__header">
              <div>
                <span>{isEdit ? "Edit session" : "Log session"}</span>
                <h3 id="strength-day-editor-title">
                  {activeDateKey.length > 0
                    ? formatDayLabel(activeDateKey)
                    : "Session"}
                </h3>
              </div>
              <button
                aria-label="Close"
                className="strength-day-editor__icon"
                onClick={onClose}
                type="button"
              >
                ×
              </button>
            </header>

            <div
              aria-label="Focus"
              className="strength-day-editor__focus"
              role="group"
            >
              {focusOptions.map((option) => (
                <button
                  data-active={focus === option.id ? "true" : undefined}
                  data-focus={option.id}
                  key={option.id}
                  onClick={() => setFocus(option.id)}
                  type="button"
                >
                  {resolveStrengthFocusLabel(option.id, focusLabelById)}
                </button>
              ))}
            </div>

            <ImageDropField
              busy={photoBusy}
              imageDataUrl={photoDataUrl}
              label="Session photo"
              onClear={() => setPhotoDataUrl(null)}
              onFile={(file) => {
                void handlePhotoFile(file);
              }}
            />

            <label className="strength-day-editor__field">
              <span>Notes</span>
              <textarea
                onChange={(event) => setNotes(event.target.value)}
                placeholder="How it felt, what you hit…"
                rows={3}
                value={notes}
              />
            </label>

            {feedback ? (
              <p className="strength-day-editor__feedback" role="alert">
                {feedback}
              </p>
            ) : null}

            <footer className="strength-day-editor__footer">
              {isEdit ? (
                <button
                  className="strength-day-editor__delete"
                  disabled={isSaving}
                  onClick={() => void remove()}
                  type="button"
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div>
                <button onClick={onClose} type="button">
                  Cancel
                </button>
                <button
                  className="strength-day-editor__save"
                  disabled={isSaving}
                  onClick={() => void save()}
                  type="button"
                >
                  {isSaving ? "Saving…" : "Save"}
                </button>
              </div>
            </footer>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
