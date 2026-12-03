"use client";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import { useMemo, useState } from "react";

import {
  addDays,
  startOfLocalDay,
  toDateKey,
} from "@/lib/calendar-schedule";
import {
  motionDurations,
  motionEase,
} from "@/lib/design/motion";

import type { UniversityCourseId, UniversityNote } from "./university-record";
import { universityNoteKindLabels } from "./university-record";
import styles from "./university-operations-dashboard.module.css";

type UniversityTwinMonthCalendarProps = Readonly<{
  activeCourseId: UniversityCourseId;
  courseNameById: ReadonlyMap<string, string>;
  minimized?: boolean;
  notes: readonly UniversityNote[];
  onSelectCourse: (courseId: UniversityCourseId) => void;
}>;

const weekdayLabels = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

const monthTitleFormatter = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
});

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

function buildMonthCells(monthAnchor: Date) {
  const first = startOfMonth(monthAnchor);
  const mondayOffset = (first.getDay() + 6) % 7;
  const gridStart = addDays(first, -mondayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = addDays(gridStart, index);
    return {
      date,
      dateKey: toDateKey(date),
      inMonth: date.getMonth() === first.getMonth(),
    };
  });
}

function notePreview(note: UniversityNote) {
  const body = note.content.trim().slice(0, 72) || "Untitled note";
  return `${universityNoteKindLabels[note.kind]} · ${body}`;
}

const slideVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? 28 : -28,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? -28 : 28,
  }),
};

export function UniversityTwinMonthCalendar({
  activeCourseId,
  courseNameById,
  minimized = false,
  notes,
  onSelectCourse,
}: UniversityTwinMonthCalendarProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const [anchor, setAnchor] = useState(() => startOfMonth(new Date()));
  const [direction, setDirection] = useState(0);
  const todayKey = toDateKey(startOfLocalDay(new Date()));

  const notesByDate = useMemo(() => {
    const map = new Map<string, UniversityNote[]>();
    for (const note of notes) {
      const key = note.notedOn ?? note.updatedAt.slice(0, 10);
      const bucket = map.get(key);
      if (bucket === undefined) {
        map.set(key, [note]);
      } else {
        bucket.push(note);
      }
    }
    return map;
  }, [notes]);

  const months = useMemo(
    () => (minimized ? [anchor] : [anchor, addMonths(anchor, 1)]),
    [anchor, minimized],
  );

  const shiftMonths = (delta: number) => {
    setDirection(delta);
    setAnchor((current) => addMonths(current, delta));
  };

  return (
    <motion.section
      className={`${styles.surface} ${styles.calendarSurface}`}
      data-minimized={minimized ? "true" : undefined}
      layout
    >
      <header className={styles.surfaceHeader}>
        <div>
          <p className={styles.surfaceEyebrow}>Calendar</p>
          <h3>{minimized ? "Month" : "Two months"}</h3>
        </div>
        <div className={styles.monthNav}>
          <button
            aria-label="Previous months"
            className={styles.monthNavButton}
            onClick={() => shiftMonths(-1)}
            type="button"
          >
            ←
          </button>
          <button
            aria-label="Next months"
            className={styles.monthNavButton}
            onClick={() => shiftMonths(1)}
            type="button"
          >
            →
          </button>
        </div>
      </header>

      <div className={styles.twinMonthViewport}>
        <AnimatePresence custom={direction} initial={false} mode="wait">
          <motion.div
            animate="center"
            className={styles.twinMonthGrid}
            custom={direction}
            data-minimized={minimized ? "true" : undefined}
            exit="exit"
            initial="enter"
            key={`${toDateKey(anchor)}-${minimized ? "min" : "full"}`}
            transition={
              shouldReduceMotion
                ? { duration: 0.01 }
                : {
                    duration: motionDurations.expand,
                    ease: motionEase.out,
                  }
            }
            variants={shouldReduceMotion ? undefined : slideVariants}
          >
            {months.map((month) => {
              const cells = buildMonthCells(month);
              return (
                <div className={styles.monthBlock} key={toDateKey(month)}>
                  <p className={styles.monthTitle}>
                    {monthTitleFormatter.format(month)}
                  </p>
                  <div className={styles.monthWeekdays}>
                    {weekdayLabels.map((label) => (
                      <span key={`${toDateKey(month)}-${label}`}>{label}</span>
                    ))}
                  </div>
                  <div className={styles.monthDays}>
                    {cells.map((cell) => {
                      const dayNotes = notesByDate.get(cell.dateKey) ?? [];
                      const hasNotes = dayNotes.length > 0;
                      const tip = hasNotes
                        ? dayNotes
                            .slice(0, 4)
                            .map((note) => {
                              const course =
                                courseNameById.get(note.courseId) ?? "Course";
                              return `${course}: ${notePreview(note)}`;
                            })
                            .join("\n")
                        : undefined;
                      return (
                        <button
                          aria-label={
                            hasNotes
                              ? `${cell.dateKey}. ${dayNotes.length} note${dayNotes.length === 1 ? "" : "s"}`
                              : cell.dateKey
                          }
                          className={styles.monthDay}
                          data-has-notes={hasNotes ? "true" : undefined}
                          data-in-month={cell.inMonth ? "true" : "false"}
                          data-today={
                            cell.dateKey === todayKey ? "true" : undefined
                          }
                          key={cell.dateKey}
                          onClick={() => {
                            const first = dayNotes[0];
                            if (first) onSelectCourse(first.courseId);
                          }}
                          title={tip}
                          type="button"
                        >
                          <span className={styles.monthDayNumber}>
                            {cell.date.getDate()}
                          </span>
                          {hasNotes ? (
                            <span
                              aria-hidden="true"
                              className={styles.monthDot}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className={styles.monthDotEmpty}
                            />
                          )}
                          {hasNotes ? (
                            <span aria-hidden="true" className={styles.monthTip}>
                              {dayNotes.slice(0, 3).map((note) => (
                                <span key={note.id}>
                                  {(courseNameById.get(note.courseId) ??
                                    "Course") +
                                    " · " +
                                    notePreview(note)}
                                </span>
                              ))}
                              {dayNotes.length > 3 ? (
                                <span>+{dayNotes.length - 3} more</span>
                              ) : null}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      <p className={styles.surfaceMeta}>
        Dots mark logged notes
        {activeCourseId ? " · click a day to open its course" : null}
      </p>
    </motion.section>
  );
}
