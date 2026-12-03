"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import {
  reducedToastVariants,
  toastVariants,
} from "@/lib/design/motion";

import styles from "./nimbus-toast.module.css";

export type NimbusToastTone = "neutral" | "success" | "danger";

export type NimbusToastInput = Readonly<{
  detail?: string;
  durationMs?: number;
  id?: string;
  onUndo?: () => void;
  title: string;
  tone?: NimbusToastTone;
  undoLabel?: string;
}>;

type NimbusToastItem = Readonly<{
  detail?: string;
  durationMs: number;
  id: string;
  onUndo?: () => void;
  title: string;
  tone: NimbusToastTone;
  undoLabel: string;
}>;

type NimbusToastContextValue = Readonly<{
  dismiss: (id: string) => void;
  push: (input: NimbusToastInput) => string;
}>;

const NimbusToastContext = createContext<NimbusToastContextValue | null>(
  null,
);

export function useNimbusToast() {
  const context = useContext(NimbusToastContext);
  if (context === null) {
    throw new Error("useNimbusToast must be used within NimbusToastProvider.");
  }
  return context;
}

export function NimbusToastProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [items, setItems] = useState<readonly NimbusToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const shouldReduceMotion = useReducedMotion() === true;
  const variants = shouldReduceMotion ? reducedToastVariants : toastVariants;

  useEffect(() => {
    setMounted(true);
  }, []);

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (input: NimbusToastInput) => {
      const id = input.id ?? crypto.randomUUID();
      const item: NimbusToastItem = {
        detail: input.detail,
        durationMs: input.durationMs ?? (input.onUndo === undefined ? 4200 : 7000),
        id,
        onUndo: input.onUndo,
        title: input.title,
        tone: input.tone ?? (input.onUndo === undefined ? "success" : "danger"),
        undoLabel: input.undoLabel ?? "Undo",
      };

      setItems((current) => [...current.filter((entry) => entry.id !== id), item]);

      window.setTimeout(() => {
        setItems((current) => current.filter((entry) => entry.id !== id));
      }, item.durationMs);

      return id;
    },
    [],
  );

  const value = useMemo(() => ({ dismiss, push }), [dismiss, push]);

  return (
    <NimbusToastContext.Provider value={value}>
      {children}
      {mounted
        ? createPortal(
            <div className={styles.viewport} aria-live="polite">
              <AnimatePresence>
                {items.map((item) => (
                  <motion.div
                    className={styles.toast}
                    data-tone={item.tone}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    key={item.id}
                    role="status"
                    variants={variants}
                  >
                    <div className={styles.copy}>
                      <strong>{item.title}</strong>
                      {item.detail === undefined ? null : (
                        <span>{item.detail}</span>
                      )}
                    </div>
                    <div className={styles.actions}>
                      {item.onUndo === undefined ? null : (
                        <button
                          className={styles.undo}
                          onClick={() => {
                            item.onUndo?.();
                            dismiss(item.id);
                          }}
                          type="button"
                        >
                          {item.undoLabel}
                        </button>
                      )}
                      <button
                        aria-label="Dismiss"
                        className={styles.dismiss}
                        onClick={() => dismiss(item.id)}
                        type="button"
                      >
                        ×
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>,
            document.body,
          )
        : null}
    </NimbusToastContext.Provider>
  );
}
