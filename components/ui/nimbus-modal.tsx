"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import {
  modalBackdropVariants,
  modalPanelVariants,
  reducedModalPanelVariants,
} from "@/lib/design/motion";

import styles from "./nimbus-modal.module.css";

type NimbusModalProps = Readonly<{
  children: ReactNode;
  descriptionId?: string;
  isOpen: boolean;
  onClose: () => void;
  size?: "md" | "lg" | "xl";
  title: ReactNode;
  titleId?: string;
}>;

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

export function NimbusModal({
  children,
  descriptionId,
  isOpen,
  onClose,
  size = "md",
  title,
  titleId: titleIdProp,
}: NimbusModalProps) {
  const generatedTitleId = useId();
  const titleId = titleIdProp ?? generatedTitleId;
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const shouldReduceMotion = useReducedMotion() === true;
  const panelVariants = shouldReduceMotion
    ? reducedModalPanelVariants
    : modalPanelVariants;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Autofocus only when the dialog opens — not when parent re-renders
  // recreate onClose (that was stealing focus from rename inputs).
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
        onCloseRef.current();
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
  }, [isOpen]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <div className={styles.root} data-open="true" key="mission-modal">
          <motion.button
            aria-label="Close dialog"
            className={styles.backdrop}
            initial="initial"
            animate="animate"
            exit="exit"
            variants={modalBackdropVariants}
            onClick={onClose}
            type="button"
          />
          <motion.div
            aria-describedby={descriptionId}
            aria-labelledby={titleId}
            aria-modal="true"
            className={styles.panel}
            data-size={size}
            initial="initial"
            animate="animate"
            exit="exit"
            ref={panelRef}
            role="dialog"
            tabIndex={-1}
            variants={panelVariants}
          >
            <header className={styles.header}>
              <h2 className={styles.title} id={titleId}>
                {title}
              </h2>
              <button
                aria-label="Close"
                className={`mc-press ${styles.close}`}
                onClick={onClose}
                type="button"
              >
                ×
              </button>
            </header>
            <div className={styles.body}>{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
