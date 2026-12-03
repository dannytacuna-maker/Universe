"use client";

import { useEffect, useState } from "react";

import styles from "./reading-library-dashboard.module.css";

const storageKeyPrefix = "mission-control.reading-timer.v1:";

type PersistedTimer = Readonly<{
  accumulatedMs: number;
  bookId: string;
  runningSince: number | null;
}>;

type TimerSnapshot = Readonly<{
  accumulatedMs: number;
  runningSince: number | null;
}>;

function readPersisted(bookId: string): TimerSnapshot {
  if (typeof window === "undefined") {
    return { accumulatedMs: 0, runningSince: null };
  }
  try {
    const raw = window.sessionStorage.getItem(`${storageKeyPrefix}${bookId}`);
    if (!raw) return { accumulatedMs: 0, runningSince: null };
    const parsed = JSON.parse(raw) as Partial<PersistedTimer>;
    if (parsed.bookId !== bookId) {
      return { accumulatedMs: 0, runningSince: null };
    }
    return {
      accumulatedMs:
        typeof parsed.accumulatedMs === "number" && parsed.accumulatedMs >= 0
          ? parsed.accumulatedMs
          : 0,
      runningSince:
        typeof parsed.runningSince === "number" ? parsed.runningSince : null,
    };
  } catch {
    return { accumulatedMs: 0, runningSince: null };
  }
}

function writePersisted(bookId: string, snapshot: TimerSnapshot) {
  if (typeof window === "undefined") return;
  const payload: PersistedTimer = {
    accumulatedMs: snapshot.accumulatedMs,
    bookId,
    runningSince: snapshot.runningSince,
  };
  window.sessionStorage.setItem(
    `${storageKeyPrefix}${bookId}`,
    JSON.stringify(payload),
  );
}

function clearPersisted(bookId: string) {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(`${storageKeyPrefix}${bookId}`);
}

function elapsedMs(snapshot: TimerSnapshot, now: number) {
  if (snapshot.runningSince === null) return snapshot.accumulatedMs;
  return snapshot.accumulatedMs + Math.max(0, now - snapshot.runningSince);
}

function formatElapsed(totalMs: number) {
  const totalSeconds = Math.floor(totalMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

type ReadingSessionTimerProps = Readonly<{
  bookId: string;
  disabled?: boolean;
  onFinish: (durationMinutes: number) => void;
}>;

export function ReadingSessionTimer({
  bookId,
  disabled = false,
  onFinish,
}: ReadingSessionTimerProps) {
  const [snapshot, setSnapshot] = useState<TimerSnapshot>(() =>
    readPersisted(bookId),
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setSnapshot(readPersisted(bookId));
  }, [bookId]);

  useEffect(() => {
    writePersisted(bookId, snapshot);
  }, [bookId, snapshot]);

  useEffect(() => {
    if (snapshot.runningSince === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [snapshot.runningSince]);

  const ms = elapsedMs(snapshot, now);
  const isRunning = snapshot.runningSince !== null;
  const hasTime = ms >= 1000;

  const start = () => {
    setNow(Date.now());
    setSnapshot((current) => ({
      accumulatedMs: current.accumulatedMs,
      runningSince: Date.now(),
    }));
  };

  const pause = () => {
    const stamp = Date.now();
    setNow(stamp);
    setSnapshot((current) => ({
      accumulatedMs: elapsedMs(current, stamp),
      runningSince: null,
    }));
  };

  const finish = () => {
    const stamp = Date.now();
    const total = elapsedMs(snapshot, stamp);
    const minutes = Math.max(1, Math.round(total / 60_000));
    setSnapshot({ accumulatedMs: 0, runningSince: null });
    clearPersisted(bookId);
    onFinish(minutes);
  };

  const reset = () => {
    setSnapshot({ accumulatedMs: 0, runningSince: null });
    clearPersisted(bookId);
  };

  return (
    <div className={styles.timer} data-running={isRunning}>
      <div className={styles.timerDisplay}>
        <span className={styles.timerLabel}>Session timer</span>
        <strong aria-live="polite">{formatElapsed(ms)}</strong>
      </div>
      <div className={styles.timerActions}>
        {isRunning ? (
          <button disabled={disabled} onClick={pause} type="button">
            Pause
          </button>
        ) : (
          <button disabled={disabled} onClick={start} type="button">
            {hasTime ? "Resume" : "Start"}
          </button>
        )}
        <button disabled={disabled || !hasTime} onClick={finish} type="button">
          Finish
        </button>
        {hasTime && !isRunning ? (
          <button
            className={styles.timerReset}
            disabled={disabled}
            onClick={reset}
            type="button"
          >
            Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}
