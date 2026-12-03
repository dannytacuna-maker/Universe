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
  drawerPanelVariants,
  modalBackdropVariants,
  reducedDrawerPanelVariants,
} from "@/lib/design/motion";

import styles from "./nimbus-drawer.module.css";

type NimbusDrawerProps = Readonly<{
  children: ReactNode;
  descriptionId?: string;
  footer?: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  titleId?: string;
  width?: "md" | "lg";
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

export function NimbusDrawer({
  children,
  descriptionId,
  footer,
  isOpen,
  onClose,
  title,
  titleId: titleIdProp,
  width = "md",
}: NimbusDrawerProps) {
  const generatedTitleId = useId();
  const titleId = titleIdProp ?? generatedTitleId;
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const shouldReduceMotion = useReducedMotion() === true;
  const panelVariants = shouldReduceMotion
    ? reducedDrawerPanelVariants
    : drawerPanelVariants;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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
      const autofocus = panel.querySelector<HTMLElement>("[data-autofocus='true']");
      if (autofocus !== null) {
        autofocus.focus();
        return;
      }
      const focusable = getFocusableElements(panel);
      (focusable[0] ?? panel).focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented) return;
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
        <div className={styles.root} data-open="true" key="mission-drawer">
          <motion.button
            aria-label="Close drawer"
            className={styles.backdrop}
            initial="initial"
            animate="animate"
            exit="exit"
            variants={modalBackdropVariants}
            onClick={() => onCloseRef.current()}
            type="button"
          />
          <motion.aside
            aria-describedby={descriptionId}
            aria-labelledby={titleId}
            aria-modal="true"
            className={styles.panel}
            data-width={width}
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
                onClick={() => onCloseRef.current()}
                type="button"
              >
                ×
              </button>
            </header>
            <div className={styles.body}>{children}</div>
            {footer === undefined ? null : (
              <footer className={styles.footer}>{footer}</footer>
            )}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
