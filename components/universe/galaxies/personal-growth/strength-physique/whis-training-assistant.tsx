"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";

import { StrengthFocusEditor } from "@/components/dashboard/strength-focus-editor";
import { TrainingGoalControl } from "@/components/dashboard/training-goal-control";
import { useTrainingPreferences } from "@/components/dashboard/use-training-preferences";
import {
  NimbusWorkspace,
  WorkspaceGrid,
  WorkspacePanel,
} from "@/components/ui/nimbus-workspace";
import {
  motionDistance,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";

import type { StrengthProgress } from "./strength-physique-progress";
import type {
  NewStrengthTrainingSession,
  StrengthTrainingSession,
  StrengthTrainingSessionUpdate,
} from "./strength-physique-record";
import {
  deriveStrengthReview,
  resolveStrengthFocusLabel,
  strengthFocusLabels,
} from "./derive-strength-review";
import { StrengthDayEditor } from "./strength-day-editor";
import styles from "./strength-training-dashboard.module.css";

type WhisTrainingAssistantProps = Readonly<{
  focusDateKey?: string | null;
  isLoading: boolean;
  isVisible: boolean;
  onAddTrainingSession: (input: NewStrengthTrainingSession) => Promise<void>;
  onEditTrainingSession: (
    input: StrengthTrainingSessionUpdate,
  ) => Promise<void>;
  onFocusDateConsumed?: () => void;
  onRemoveTrainingSession: (sessionId: string) => Promise<void>;
  progress: StrengthProgress;
  storageError: string | null;
  trainingSessions: readonly StrengthTrainingSession[];
}>;

const calendarWeekdays = ["M", "T", "W", "T", "F", "S", "S"] as const;
const sessionsPerPage = 4;

type DayEditorTarget = Readonly<{
  dateKey: string;
  session: StrengthTrainingSession | null;
}>;

type SidePanelMode = "stats" | "sessions";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
  }).format(new Date(`${value}T12:00:00`));
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, delta: number) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

export function WhisTrainingAssistant({
  focusDateKey = null,
  isLoading,
  isVisible,
  onAddTrainingSession,
  onEditTrainingSession,
  onFocusDateConsumed,
  onRemoveTrainingSession,
  progress,
  storageError,
  trainingSessions,
}: WhisTrainingAssistantProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const { preferences, updatePreferences } = useTrainingPreferences();
  const [isOpen, setIsOpen] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(() =>
    startOfMonth(new Date()),
  );
  const [dayEditor, setDayEditor] = useState<DayEditorTarget | null>(null);
  const [sideMode, setSideMode] = useState<SidePanelMode>("stats");
  const [sessionPage, setSessionPage] = useState(0);
  const [planOpen, setPlanOpen] = useState(false);

  const focusOptions = preferences.strengthFocusOptions;
  const focusLabelById = useMemo(
    () =>
      Object.fromEntries([
        ...Object.entries(strengthFocusLabels),
        ...focusOptions.map((option) => [option.id, option.label] as const),
      ]),
    [focusOptions],
  );

  const review = useMemo(
    () => deriveStrengthReview(trainingSessions, monthAnchor),
    [monthAnchor, trainingSessions],
  );

  useEffect(() => {
    if (!focusDateKey || !isVisible) return;
    const focusDate = new Date(`${focusDateKey}T12:00:00`);
    const session =
      trainingSessions.find((entry) => entry.occurredOn === focusDateKey) ??
      null;
    setMonthAnchor(startOfMonth(focusDate));
    setDayEditor({ dateKey: focusDateKey, session });
    onFocusDateConsumed?.();
  }, [focusDateKey, isVisible, onFocusDateConsumed, trainingSessions]);

  const sessionPageCount = Math.max(
    1,
    Math.ceil(trainingSessions.length / sessionsPerPage),
  );
  const safeSessionPage = Math.min(sessionPage, sessionPageCount - 1);
  const pagedSessions = trainingSessions.slice(
    safeSessionPage * sessionsPerPage,
    safeSessionPage * sessionsPerPage + sessionsPerPage,
  );

  const weekTarget = preferences.strengthWeeklyTarget;
  const consistencyPercent = Math.min(
    100,
    Math.round((review.weeklySessions / Math.max(1, weekTarget)) * 100),
  );

  if (!isVisible) {
    return null;
  }

  const focusMetrics = focusOptions
    .filter((option) => option.id !== "custom")
    .slice(0, 4)
    .map((option, index, list) => ({
      id: option.id,
      label: option.label,
      value: review.focusCounts[option.id] ?? 0,
      wide: index === list.length - 1 && list.length % 2 === 1,
    }));

  const sideMetrics = [
    {
      id: "week",
      label: "This week",
      tone: review.weeklySessions > 0 ? ("positive" as const) : undefined,
      value: review.weeklySessions,
    },
    {
      id: "month",
      label: "This month",
      value: review.monthlySessions,
    },
    ...focusMetrics,
  ];

  const focusSummary = focusOptions
    .filter((option) => option.id !== "custom")
    .map((option) => option.label)
    .slice(0, 3)
    .join(", ");

  const panelSwitchTransition = shouldReduceMotion
    ? { duration: 0.01 }
    : { duration: motionDurations.expand, ease: motionEase.out };

  const openDay = (dateKey: string, session: StrengthTrainingSession | null) => {
    setDayEditor({ dateKey, session });
  };

  return (
    <NimbusWorkspace
      description={
        focusSummary
          ? `Tap a day to log ${focusSummary}.`
          : "Tap a day to log a workout."
      }
      eyebrow="Training grounds"
      isBusy={isLoading}
      isOpen={isOpen}
      launcherDetail={
        <p>
          {review.monthlySessions} this month
          {progress.latestWeightKg === null
            ? ""
            : ` · ${progress.latestWeightKg.toFixed(1)} kg`}
        </p>
      }
      launcherLabel="Train"
      onOpenChange={setIsOpen}
      placement="start"
      status={
        review.weeklySessions === 0
          ? "Log a gym day"
          : `${review.weeklySessions} session${review.weeklySessions === 1 ? "" : "s"} this week`
      }
      surfaceId="strength-whis"
      title="Training"
    >
      <WorkspaceGrid className={styles.root}>
        <WorkspacePanel
          actions={
            <div className={styles.monthNav}>
              <button
                aria-label="Previous month"
                onClick={() =>
                  setMonthAnchor((current) => addMonths(current, -1))
                }
                type="button"
              >
                ‹
              </button>
              <button
                onClick={() => setMonthAnchor(startOfMonth(new Date()))}
                type="button"
              >
                Today
              </button>
              <button
                aria-label="Next month"
                onClick={() =>
                  setMonthAnchor((current) => addMonths(current, 1))
                }
                type="button"
              >
                ›
              </button>
            </div>
          }
          className={styles.equalPanel}
          count={review.monthLabel}
          eyebrow="Calendar"
          span={5}
          title="Gym days"
        >
          <div className={styles.calendar} role="grid">
            {calendarWeekdays.map((weekday, index) => (
              <span className={styles.weekday} key={`${weekday}-${index}`}>
                {weekday}
              </span>
            ))}
            {Array.from({ length: review.calendarLeadingDays }, (_, index) => (
              <span aria-hidden="true" key={`empty-${index}`} />
            ))}
            {review.calendarDays.map((day, index) => (
              <motion.button
                animate={shouldReduceMotion ? undefined : { opacity: 1, y: 0 }}
                aria-label={
                  day.session
                    ? `${formatDate(day.dateKey)}, ${resolveStrengthFocusLabel(day.session.focus, focusLabelById)} session`
                    : `${formatDate(day.dateKey)}, no session`
                }
                className={styles.dayButton}
                data-active={day.session !== null}
                data-focus={day.focus ?? undefined}
                initial={
                  shouldReduceMotion
                    ? false
                    : { opacity: 0, y: motionDistance.enterY * 0.35 }
                }
                key={day.dateKey}
                onClick={() => openDay(day.dateKey, day.session)}
                role="gridcell"
                transition={{
                  delay: shouldReduceMotion
                    ? 0
                    : Math.min(index * 0.008, 0.16),
                  duration: motionDurations.cardEnter,
                  ease: motionEase.out,
                }}
                type="button"
              >
                {day.day}
                {day.session !== null ? (
                  <i aria-hidden="true" className={styles.dayDot} />
                ) : null}
              </motion.button>
            ))}
          </div>
        </WorkspacePanel>

        <WorkspacePanel
          actions={
            <div
              aria-label="Panel view"
              className={styles.panelToggle}
              role="tablist"
            >
              <button
                aria-selected={sideMode === "stats"}
                data-active={sideMode === "stats"}
                onClick={() => setSideMode("stats")}
                role="tab"
                type="button"
              >
                {sideMode === "stats" ? (
                  <motion.span
                    aria-hidden="true"
                    className={styles.panelTogglePill}
                    layoutId={
                      shouldReduceMotion
                        ? undefined
                        : "nimbus-strength-panel-pill"
                    }
                    transition={{
                      type: "spring",
                      stiffness: 480,
                      damping: 36,
                      mass: 0.7,
                    }}
                  />
                ) : null}
                <span className={styles.panelToggleLabel}>Stats</span>
              </button>
              <button
                aria-selected={sideMode === "sessions"}
                data-active={sideMode === "sessions"}
                onClick={() => {
                  setSessionPage(0);
                  setSideMode("sessions");
                }}
                role="tab"
                type="button"
              >
                {sideMode === "sessions" ? (
                  <motion.span
                    aria-hidden="true"
                    className={styles.panelTogglePill}
                    layoutId={
                      shouldReduceMotion
                        ? undefined
                        : "nimbus-strength-panel-pill"
                    }
                    transition={{
                      type: "spring",
                      stiffness: 480,
                      damping: 36,
                      mass: 0.7,
                    }}
                  />
                ) : null}
                <span className={styles.panelToggleLabel}>Sessions</span>
              </button>
            </div>
          }
          className={styles.equalPanel}
          count={sideMode === "sessions" ? trainingSessions.length : undefined}
          eyebrow="Overview"
          span={7}
          title={sideMode === "stats" ? "Training pulse" : "Latest sessions"}
        >
          <div className={styles.panelBody}>
            <AnimatePresence initial={false} mode="wait">
              {sideMode === "stats" ? (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  className={styles.statsPane}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -6 }
                  }
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 8 }
                  }
                  key="stats"
                  transition={panelSwitchTransition}
                >
                  <div className={styles.metricGrid}>
                    {sideMetrics.map((metric) => (
                      <article
                        className={styles.metricCell}
                        data-tone={
                          "tone" in metric ? metric.tone : undefined
                        }
                        data-wide={
                          "wide" in metric && metric.wide ? "true" : undefined
                        }
                        key={metric.id}
                      >
                        <span>{metric.label}</span>
                        <strong>{metric.value}</strong>
                      </article>
                    ))}
                  </div>
                  <div className={styles.consistency}>
                    <div className={styles.consistencyHeader}>
                      <span>Week target</span>
                      <span>
                        {review.weeklySessions}/{weekTarget}
                      </span>
                    </div>
                    <div aria-hidden="true" className={styles.consistencyTrack}>
                      <div
                        className={styles.consistencyFill}
                        style={{ width: `${consistencyPercent}%` }}
                      />
                    </div>
                    <TrainingGoalControl
                      onChange={(value) =>
                        updatePreferences({ strengthWeeklyTarget: value })
                      }
                      value={weekTarget}
                    />
                    <button
                      aria-expanded={planOpen}
                      className={styles.planToggle}
                      onClick={() => setPlanOpen((open) => !open)}
                      type="button"
                    >
                      {planOpen ? "Hide workout days" : "Edit workout days"}
                    </button>
                    <AnimatePresence initial={false}>
                      {planOpen ? (
                        <motion.div
                          animate={
                            shouldReduceMotion
                              ? { opacity: 1 }
                              : { height: "auto", opacity: 1 }
                          }
                          className={styles.planMotion}
                          exit={
                            shouldReduceMotion
                              ? { opacity: 0 }
                              : { height: 0, opacity: 0 }
                          }
                          initial={
                            shouldReduceMotion
                              ? { opacity: 0 }
                              : { height: 0, opacity: 0 }
                          }
                          key="workout-days"
                          transition={
                            shouldReduceMotion
                              ? { duration: 0.01 }
                              : {
                                  duration: motionDurations.expand,
                                  ease: motionEase.out,
                                }
                          }
                        >
                          <StrengthFocusEditor
                            onChange={(options) =>
                              updatePreferences({
                                strengthFocusOptions: options,
                              })
                            }
                            options={focusOptions}
                          />
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  className={styles.sessionsPane}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -6 }
                  }
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 8 }
                  }
                  key="sessions"
                  transition={panelSwitchTransition}
                >
                  {isLoading ? (
                    <p className={styles.empty}>Loading sessions.</p>
                  ) : trainingSessions.length === 0 ? (
                    <p className={styles.empty}>
                      Logged gym days will show here.
                    </p>
                  ) : (
                    <>
                      <ul className={styles.sessionList} data-compact="true">
                        {pagedSessions.map((session, index) => (
                          <motion.li
                            animate={
                              shouldReduceMotion
                                ? undefined
                                : { opacity: 1, y: 0 }
                            }
                            initial={
                              shouldReduceMotion
                                ? false
                                : { opacity: 0, y: motionDistance.enterY }
                            }
                            key={session.id}
                            transition={{
                              delay: shouldReduceMotion
                                ? 0
                                : Math.min(index * 0.04, 0.2),
                              duration: motionDurations.cardEnter,
                              ease: motionEase.out,
                            }}
                          >
                            <button
                              className={styles.sessionRowButton}
                              onClick={() =>
                                openDay(session.occurredOn, session)
                              }
                              type="button"
                            >
                              <time
                                className={styles.sessionTime}
                                dateTime={session.occurredOn}
                              >
                                {formatDate(session.occurredOn)}
                              </time>
                              <div className={styles.sessionCopy}>
                                <strong>
                                  {resolveStrengthFocusLabel(
                                    session.focus,
                                    focusLabelById,
                                  )}
                                </strong>
                                <span>
                                  {session.notes.trim().length > 0
                                    ? session.notes.trim().slice(0, 64)
                                    : "Tap to edit"}
                                </span>
                              </div>
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                      {sessionPageCount > 1 ? (
                        <nav
                          aria-label="Session pages"
                          className={styles.pagePills}
                        >
                          {Array.from(
                            { length: sessionPageCount },
                            (_, page) => (
                              <button
                                aria-current={
                                  page === safeSessionPage ? "page" : undefined
                                }
                                aria-label={`Page ${page + 1}`}
                                data-active={page === safeSessionPage}
                                key={page}
                                onClick={() => setSessionPage(page)}
                                type="button"
                              >
                                {page + 1}
                              </button>
                            ),
                          )}
                        </nav>
                      ) : null}
                    </>
                  )}
                  {storageError !== null ? (
                    <p className={styles.error}>{storageError}</p>
                  ) : null}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </WorkspacePanel>
      </WorkspaceGrid>

      <StrengthDayEditor
        dateKey={dayEditor?.dateKey ?? ""}
        focusOptions={focusOptions}
        isOpen={dayEditor !== null}
        onAdd={async (input) => {
          await onAddTrainingSession(input);
          setSessionPage(0);
          setSideMode("sessions");
        }}
        onClose={() => setDayEditor(null)}
        onEdit={async (input) => {
          await onEditTrainingSession(input);
          setSideMode("sessions");
        }}
        onRemove={onRemoveTrainingSession}
        session={dayEditor?.session ?? null}
      />
    </NimbusWorkspace>
  );
}
