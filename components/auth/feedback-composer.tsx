"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { PillSelect } from "@/components/ui/pill-select";
import {
  reducedToastVariants,
  toastVariants,
} from "@/lib/design/motion";

import styles from "./feedback-composer.module.css";

type FeedbackComposerProps = Readonly<{
  onClose: () => void;
  open: boolean;
}>;

type FeedbackKind = "issue" | "message" | "suggestion";
type SubmitPhase = "idle" | "loading" | "success";

const kindOptions = [
  { label: "Message", value: "message" },
  { label: "Suggestion", value: "suggestion" },
  { label: "Issue", value: "issue" },
] as const;

const IDLE_WIDTH = 108;
const LOAD_WIDTH = 56;
const SUCCESS_WIDTH = 140;

export function FeedbackComposer({ onClose, open }: FeedbackComposerProps) {
  const [kind, setKind] = useState<FeedbackKind>("message");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [width, setWidth] = useState(IDLE_WIDTH);
  const [labelOpacity, setLabelOpacity] = useState(1);
  const [spinOpacity, setSpinOpacity] = useState(0);
  const [doneOpacity, setDoneOpacity] = useState(0);
  const [greenMix, setGreenMix] = useState(0);
  const [tickProgress, setTickProgress] = useState(0);
  const [spinRot, setSpinRot] = useState(0);
  const titleId = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const shouldReduceMotion = useReducedMotion() === true;
  const panelVariants = shouldReduceMotion
    ? reducedToastVariants
    : toastVariants;
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const springsRef = useRef({
    W: { x: IDLE_WIDTH, v: 0, t: IDLE_WIDTH, k: 300, c: 22 },
    T: { x: 1, v: 0, t: 1, k: 400, c: 30 },
    P: { x: 0, v: 0, t: 0, k: 300, c: 28 },
    D: { x: 0, v: 0, t: 0, k: 220, c: 20 },
    G: { x: 0, v: 0, t: 0, k: 200, c: 30 },
    K: { x: 0, v: 0, t: 0, k: 120, c: 20 },
  });
  const phaseRef = useRef<SubmitPhase>("idle");
  const lastRef = useRef(performance.now());

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const reduce = shouldReduceMotion;
    const stepSpring = (
      s: { x: number; v: number; t: number; k: number; c: number },
      dt: number,
    ) => {
      const c = reduce ? 2 * Math.sqrt(s.k) : s.c;
      const a = -s.k * (s.x - s.t) - c * s.v;
      s.v += a * dt;
      s.x += s.v * dt;
    };

    const loop = (now: number) => {
      const dt = Math.min((now - lastRef.current) / 1000, 1 / 30);
      lastRef.current = now;
      const springs = springsRef.current;
      const sub = 4;
      for (let i = 0; i < sub; i++) {
        const slice = dt / sub;
        stepSpring(springs.W, slice);
        stepSpring(springs.T, slice);
        stepSpring(springs.P, slice);
        stepSpring(springs.D, slice);
        stepSpring(springs.G, slice);
        stepSpring(springs.K, slice);
      }
      if (phaseRef.current === "loading") {
        setSpinRot((rot) => (rot + dt * 360 * 1.4) % 360);
      }
      setWidth(springs.W.x);
      setLabelOpacity(Math.max(0, Math.min(1, springs.T.x)));
      setSpinOpacity(Math.max(0, Math.min(1, springs.P.x)));
      setDoneOpacity(Math.max(0, Math.min(1, springs.D.x)));
      setGreenMix(Math.max(0, Math.min(1, springs.G.x)));
      setTickProgress(Math.max(0, Math.min(1, springs.K.x)));
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      for (const timer of timersRef.current) window.clearTimeout(timer);
    };
  }, [shouldReduceMotion]);

  const clearTimers = () => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
  };

  const later = (ms: number, fn: () => void) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const resetSprings = () => {
    const springs = springsRef.current;
    springs.W.x = IDLE_WIDTH;
    springs.W.v = 0;
    springs.W.t = IDLE_WIDTH;
    springs.T.x = 1;
    springs.T.v = 0;
    springs.T.t = 1;
    springs.P.x = 0;
    springs.P.v = 0;
    springs.P.t = 0;
    springs.D.x = 0;
    springs.D.v = 0;
    springs.D.t = 0;
    springs.G.x = 0;
    springs.G.v = 0;
    springs.G.t = 0;
    springs.K.x = 0;
    springs.K.v = 0;
    springs.K.t = 0;
    setWidth(IDLE_WIDTH);
    setLabelOpacity(1);
    setSpinOpacity(0);
    setDoneOpacity(0);
    setGreenMix(0);
    setTickProgress(0);
    setSpinRot(0);
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPhase("idle");
    clearTimers();
    resetSprings();
    const frame = window.requestAnimationFrame(() => {
      bodyRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when dialog opens
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && phase === "idle") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open, phase]);

  const playSuccessThenClose = () => {
    const springs = springsRef.current;
    later(shouldReduceMotion ? 80 : 280, () => {
      setPhase("success");
      springs.P.t = 0;
      springs.W.t = SUCCESS_WIDTH;
      springs.G.t = 1;
      springs.D.t = 1;
      later(shouldReduceMotion ? 40 : 150, () => {
        springs.K.t = 1;
      });
      later(shouldReduceMotion ? 400 : 1100, () => {
        setBody("");
        setSubject("");
        setKind("message");
        onClose();
      });
    });
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (phase !== "idle") return;
    setError(null);
    clearTimers();
    const springs = springsRef.current;
    setPhase("loading");
    springs.T.t = 0;
    springs.W.t = LOAD_WIDTH;
    springs.P.t = 1;
    springs.D.t = 0;
    springs.G.t = 0;
    springs.K.t = 0;

    try {
      const response = await fetch("/api/feedback", {
        body: JSON.stringify({
          body,
          kind,
          subject: subject.trim() || null,
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not send message.";
        setError(message);
        setPhase("idle");
        springs.T.t = 1;
        springs.W.t = IDLE_WIDTH;
        springs.P.t = 0;
        return;
      }
      playSuccessThenClose();
    } catch {
      setError("Could not reach Nimbus.");
      setPhase("idle");
      springs.T.t = 1;
      springs.W.t = IDLE_WIDTH;
      springs.P.t = 0;
    }
  };

  const buttonStyle = {
    width: `${width.toFixed(2)}px`,
    background:
      greenMix > 0.01
        ? `color-mix(in srgb, #34d17a ${(greenMix * 100).toFixed(1)}%, #5b4dff)`
        : undefined,
  } as const;

  const fieldsLocked = phase !== "idle";

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          aria-labelledby={titleId}
          aria-modal="true"
          className={styles.overlay}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
        >
          <button
            aria-label="Close message composer"
            className={styles.scrim}
            onClick={() => {
              if (phase === "idle") onClose();
            }}
            type="button"
          />
          <motion.form
            className={styles.panel}
            initial="initial"
            animate="animate"
            exit="exit"
            onSubmit={onSubmit}
            variants={panelVariants}
          >
            <header className={styles.header}>
              <div>
                <span>Nimbus</span>
                <h2 id={titleId}>Message Nimbus</h2>
              </div>
              <button
                disabled={phase !== "idle"}
                onClick={onClose}
                type="button"
              >
                Close
              </button>
            </header>

            <div className={styles.field}>
              <PillSelect
                disabled={fieldsLocked}
                label="Kind"
                onChange={(value) => setKind(value as FeedbackKind)}
                options={[...kindOptions]}
                value={kind}
              />
            </div>
            <label className={styles.field}>
              <span>Subject (optional)</span>
              <input
                disabled={fieldsLocked}
                onChange={(event) => setSubject(event.target.value)}
                value={subject}
              />
            </label>
            <label className={styles.field}>
              <span>Message</span>
              <textarea
                disabled={fieldsLocked}
                onChange={(event) => setBody(event.target.value)}
                ref={bodyRef}
                required
                rows={6}
                value={body}
              />
            </label>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            <div className={styles.submitRow}>
              <button
                aria-label={
                  phase === "success"
                    ? "Sent"
                    : phase === "loading"
                      ? "Sending"
                      : undefined
                }
                className={styles.successButton}
                data-phase={phase}
                disabled={phase !== "idle"}
                style={buttonStyle}
                type="submit"
              >
                <span
                  className={styles.submitLabel}
                  style={{
                    opacity: labelOpacity,
                    transform: `translateY(${((1 - labelOpacity) * 14).toFixed(2)}px)`,
                  }}
                >
                  Send
                </span>
                <span
                  aria-hidden="true"
                  className={styles.submitSpin}
                  style={{
                    opacity: spinOpacity,
                    transform: `rotate(${spinRot.toFixed(1)}deg) scale(${(0.6 + 0.4 * spinOpacity).toFixed(3)})`,
                  }}
                />
                <span
                  className={styles.submitDone}
                  style={{
                    opacity: doneOpacity,
                    transform: `translateY(${((1 - doneOpacity) * 12).toFixed(2)}px)`,
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M5 12.5l4.5 4.5L19 7.5"
                      style={{
                        strokeDasharray: 22,
                        strokeDashoffset: 22 * (1 - tickProgress),
                      }}
                    />
                  </svg>
                  <b>Sent</b>
                </span>
              </button>
            </div>
          </motion.form>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
