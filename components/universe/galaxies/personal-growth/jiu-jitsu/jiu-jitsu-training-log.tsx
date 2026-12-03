"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { TrainingGoalControl } from "@/components/dashboard/training-goal-control";
import { useTrainingPreferences } from "@/components/dashboard/use-training-preferences";
import { ImageDropField } from "@/components/ui/image-drop-field";
import { NimbusDatePopover } from "@/components/ui/nimbus-date-popover";
import { NimbusModal } from "@/components/ui/nimbus-modal";
import {
  NimbusWorkspace,
  WorkspaceGrid,
  WorkspacePanel,
} from "@/components/ui/nimbus-workspace";
import { PillSelect } from "@/components/ui/pill-select";
import { compressStrengthPhoto } from "@/components/universe/galaxies/personal-growth/strength-physique/compress-strength-photo";
import { toDateKey } from "@/lib/calendar-schedule";
import {
  motionDistance,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";

import type { JiuJitsuProgress } from "./jiu-jitsu-progress";
import {
  jiuJitsuClassTypeLabels,
  type JiuJitsuClassType,
  type JiuJitsuSession,
  type JiuJitsuSessionUpdate,
  type NewJiuJitsuSession,
} from "./jiu-jitsu-session";
import styles from "./jiu-jitsu-dashboard.module.css";

type JiuJitsuTrainingLogProps = Readonly<{
  focusDateKey?: string | null;
  isLoading: boolean;
  isVisible: boolean;
  onAddSession: (session: NewJiuJitsuSession) => Promise<void>;
  onEditSession: (session: JiuJitsuSessionUpdate) => Promise<void>;
  onFocusDateConsumed?: () => void;
  onRemoveSession: (sessionId: string) => Promise<void>;
  progress: JiuJitsuProgress;
  sessions: readonly JiuJitsuSession[];
  storageError: string | null;
}>;

const calendarWeekdays = ["M", "T", "W", "T", "F", "S", "S"] as const;

function todayAsInputValue() {
  return toDateKey(new Date());
}

function formatSessionDate(value: string) {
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

type DayEditorTarget = Readonly<{
  dateKey: string;
  session: JiuJitsuSession | null;
}>;

type SidePanelMode = "stats" | "sessions";

/** Keeps the sessions list within calendar-card height. */
const sessionsPerPage = 4;

export function JiuJitsuTrainingLog({
  focusDateKey = null,
  isLoading,
  isVisible,
  onAddSession,
  onEditSession,
  onFocusDateConsumed,
  onRemoveSession,
  progress,
  sessions,
  storageError,
}: JiuJitsuTrainingLogProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const { preferences, updatePreferences } = useTrainingPreferences();
  const weekTarget = preferences.jiuJitsuWeeklyTarget;
  const weekProgressPercent = Math.min(
    100,
    Math.round((progress.weeklySessions / Math.max(1, weekTarget)) * 100),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(() =>
    startOfMonth(new Date()),
  );
  const [dayEditor, setDayEditor] = useState<DayEditorTarget | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [classType, setClassType] = useState<JiuJitsuClassType>("gi");
  const [occurredOn, setOccurredOn] = useState(todayAsInputValue);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [classTypeSessionKey, setClassTypeSessionKey] = useState("new");
  const [sideMode, setSideMode] = useState<SidePanelMode>("stats");
  const [sessionPage, setSessionPage] = useState(0);
  const submissionLockRef = useRef(false);
  const removalLockRef = useRef(false);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, JiuJitsuSession>();
    for (const session of sessions) {
      if (!map.has(session.occurredOn)) {
        map.set(session.occurredOn, session);
      }
    }
    return map;
  }, [sessions]);

  useEffect(() => {
    if (!focusDateKey || !isVisible) return;
    const focusDate = new Date(`${focusDateKey}T12:00:00`);
    setMonthAnchor(startOfMonth(focusDate));
    setDayEditor({
      dateKey: focusDateKey,
      session: sessionsByDate.get(focusDateKey) ?? null,
    });
    onFocusDateConsumed?.();
  }, [focusDateKey, isVisible, onFocusDateConsumed, sessionsByDate]);

  const calendar = useMemo(() => {
    const year = monthAnchor.getFullYear();
    const month = monthAnchor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leading = (new Date(year, month, 1).getDay() + 6) % 7;
    const monthLabel = new Intl.DateTimeFormat("en", {
      month: "long",
      year: "numeric",
    }).format(monthAnchor);
    const calendarDays = Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      const dateKey = toDateKey(new Date(year, month, day));
      return {
        dateKey,
        day,
        session: sessionsByDate.get(dateKey) ?? null,
      };
    });
    return { calendarDays, leading, monthLabel };
  }, [monthAnchor, sessionsByDate]);

  const totalMinutes = useMemo(
    () =>
      sessions.reduce((total, session) => total + session.durationMinutes, 0),
    [sessions],
  );

  const consistencyPercent = Math.round(progress.consistency * 100);

  const sessionPageCount = Math.max(
    1,
    Math.ceil(sessions.length / sessionsPerPage),
  );
  const safeSessionPage = Math.min(sessionPage, sessionPageCount - 1);
  const pagedSessions = sessions.slice(
    safeSessionPage * sessionsPerPage,
    safeSessionPage * sessionsPerPage + sessionsPerPage,
  );

  const editingSession = dayEditor?.session ?? null;
  const nextClassTypeSessionKey =
    editingSession?.id ?? dayEditor?.dateKey ?? "new";
  if (classTypeSessionKey !== nextClassTypeSessionKey) {
    setClassTypeSessionKey(nextClassTypeSessionKey);
    setClassType(editingSession?.classType ?? "gi");
    setOccurredOn(
      editingSession?.occurredOn ?? dayEditor?.dateKey ?? todayAsInputValue(),
    );
    setPhotoDataUrl(editingSession?.photoDataUrl ?? null);
    setPhotoBusy(false);
  }

  if (!isVisible) {
    return null;
  }

  const closeComposer = () => {
    setDayEditor(null);
    setPhotoDataUrl(null);
    setPhotoBusy(false);
    setFeedback("");
  };

  const handlePhotoFile = async (file: File) => {
    setFeedback("");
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submissionLockRef.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const techniques = String(data.get("techniques") ?? "")
      .split(",")
      .map((technique) => technique.trim())
      .filter((technique) => technique.length > 0);
    const input: NewJiuJitsuSession = {
      classType: String(data.get("classType")) as JiuJitsuClassType,
      durationMinutes: Number(data.get("durationMinutes")),
      mobilityWork: data.get("mobilityWork") === "on",
      notes: String(data.get("notes") ?? "").trim(),
      occurredOn,
      photoDataUrl,
      reflection: String(data.get("reflection") ?? "").trim(),
      sparringRounds: Number(data.get("sparringRounds")),
      techniques,
    };

    submissionLockRef.current = true;
    setIsSaving(true);
    setFeedback("");

    try {
      if (editingSession === null) {
        await onAddSession(input);
        setFeedback("Session saved.");
      } else {
        await onEditSession({ ...input, id: editingSession.id });
        setFeedback("Session updated.");
      }
      setSideMode("sessions");
      setSessionPage(0);
      closeComposer();
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "The training session could not be saved.",
      );
    } finally {
      submissionLockRef.current = false;
      setIsSaving(false);
    }
  };

  const handleRemove = async (sessionId: string) => {
    if (
      removalLockRef.current ||
      !window.confirm("Delete this training session? This cannot be undone.")
    ) {
      return;
    }

    removalLockRef.current = true;
    setPendingRemovalId(sessionId);
    setFeedback("");

    try {
      await onRemoveSession(sessionId);
      if (editingSession?.id === sessionId) closeComposer();
      setFeedback("Session removed.");
    } catch (error: unknown) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "The training session could not be removed.",
      );
    } finally {
      removalLockRef.current = false;
      setPendingRemovalId(null);
    }
  };

  const sideMetrics = [
    {
      id: "week",
      label: "This week",
      tone: progress.weeklySessions > 0 ? ("positive" as const) : undefined,
      value: progress.weeklySessions,
    },
    {
      id: "sessions",
      label: "Sessions",
      value: progress.totalSessions,
    },
    {
      id: "hours",
      label: "Mat hours",
      value: (totalMinutes / 60).toFixed(1),
    },
    {
      id: "rounds",
      label: "Sparring",
      value: progress.totalRounds,
    },
    {
      hint: "8-week weeks hit",
      id: "consistency",
      label: "Consistency",
      value: `${consistencyPercent}%`,
      wide: true,
    },
  ] as const;

  const panelSwitchTransition = shouldReduceMotion
    ? { duration: 0.01 }
    : { duration: motionDurations.expand, ease: motionEase.out };

  return (
    <NimbusWorkspace
      description="Tap a day to log class — calendar beside stats and sessions."
      eyebrow="Personal Growth · Jiu-Jitsu"
      isBusy={isLoading}
      isOpen={isOpen}
      launcherLabel="Log"
      onOpenChange={setIsOpen}
      status={
        isLoading
          ? "Opening log"
          : `${progress.weeklySessions} session${progress.weeklySessions === 1 ? "" : "s"} this week`
      }
      surfaceId="jiu-jitsu-training-log"
      title="Training log"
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
          count={calendar.monthLabel}
          eyebrow="Calendar"
          span={5}
          title="Mat days"
        >
          <div className={styles.calendar} role="grid">
            {calendarWeekdays.map((weekday, index) => (
              <span className={styles.weekday} key={`${weekday}-${index}`}>
                {weekday}
              </span>
            ))}
            {Array.from({ length: calendar.leading }, (_, index) => (
              <span aria-hidden="true" key={`empty-${index}`} />
            ))}
            {calendar.calendarDays.map((day, index) => (
              <motion.button
                animate={shouldReduceMotion ? undefined : { opacity: 1, y: 0 }}
                aria-label={
                  day.session
                    ? `${formatSessionDate(day.dateKey)}, logged`
                    : `${formatSessionDate(day.dateKey)}, no session`
                }
                className={styles.dayButton}
                data-active={day.session !== null}
                data-focus={day.session?.classType ?? undefined}
                initial={
                  shouldReduceMotion
                    ? false
                    : { opacity: 0, y: motionDistance.enterY * 0.35 }
                }
                key={day.dateKey}
                onClick={() =>
                  setDayEditor({
                    dateKey: day.dateKey,
                    session: day.session,
                  })
                }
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
                      shouldReduceMotion ? undefined : "nimbus-jj-panel-pill"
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
                      shouldReduceMotion ? undefined : "nimbus-jj-panel-pill"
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
          count={sideMode === "sessions" ? sessions.length : undefined}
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
                        <strong>
                          {metric.value}
                          {"hint" in metric && metric.hint !== undefined ? (
                            <small>{metric.hint}</small>
                          ) : null}
                        </strong>
                      </article>
                    ))}
                  </div>
                  <div className={styles.consistency}>
                    <div className={styles.consistencyHeader}>
                      <span>Week target</span>
                      <span>
                        {progress.weeklySessions}/{weekTarget}
                      </span>
                    </div>
                    <div aria-hidden="true" className={styles.consistencyTrack}>
                      <div
                        className={styles.consistencyFill}
                        style={{ width: `${weekProgressPercent}%` }}
                      />
                    </div>
                    <TrainingGoalControl
                      onChange={(value) =>
                        updatePreferences({ jiuJitsuWeeklyTarget: value })
                      }
                      value={weekTarget}
                    />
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
                  {sessions.length === 0 ? (
                    <p className={styles.empty}>
                      No sessions yet. Tap a calendar day to log one.
                    </p>
                  ) : (
                    <>
                      <ul className={styles.sessionList}>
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
                            <time
                              className={styles.sessionTime}
                              dateTime={session.occurredOn}
                            >
                              {formatSessionDate(session.occurredOn)}
                            </time>
                            <div className={styles.sessionCopy}>
                              <strong>
                                {jiuJitsuClassTypeLabels[session.classType]}
                              </strong>
                              <span>
                                {session.durationMinutes}m
                                {session.sparringRounds > 0
                                  ? ` · ${session.sparringRounds}r`
                                  : ""}
                              </span>
                            </div>
                            <div className={styles.sessionActions}>
                              <button
                                disabled={pendingRemovalId !== null}
                                onClick={() =>
                                  setDayEditor({
                                    dateKey: session.occurredOn,
                                    session,
                                  })
                                }
                                type="button"
                              >
                                Edit
                              </button>
                              <button
                                disabled={pendingRemovalId !== null}
                                onClick={() => void handleRemove(session.id)}
                                type="button"
                              >
                                {pendingRemovalId === session.id
                                  ? "Removing"
                                  : "Delete"}
                              </button>
                            </div>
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
                  <p aria-live="polite" className={styles.feedback}>
                    {feedback}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </WorkspacePanel>
      </WorkspaceGrid>

      <NimbusModal
        isOpen={dayEditor !== null}
        onClose={closeComposer}
        size="lg"
        title={editingSession === null ? "Log a session" : "Edit session"}
      >
        <div className={styles.composer}>
          <form
            className={styles.form}
            key={editingSession?.id ?? dayEditor?.dateKey ?? "new"}
            onSubmit={handleSubmit}
          >
            <NimbusDatePopover
              label="Date"
              max={todayAsInputValue()}
              onChange={setOccurredOn}
              value={occurredOn}
            />
            <PillSelect
              label="Session"
              name="classType"
              onChange={(value) => setClassType(value as JiuJitsuClassType)}
              options={Object.entries(jiuJitsuClassTypeLabels).map(
                ([value, label]) => ({ label, value }),
              )}
              value={classType}
            />
            <label>
              Minutes
              <input
                defaultValue={editingSession?.durationMinutes ?? 60}
                max="360"
                min="1"
                name="durationMinutes"
                required
                type="number"
              />
            </label>
            <label>
              Rounds
              <input
                defaultValue={editingSession?.sparringRounds ?? 0}
                max="50"
                min="0"
                name="sparringRounds"
                required
                type="number"
              />
            </label>
            <div className={styles.details}>
              <div className={styles.wideField}>
                <ImageDropField
                  busy={photoBusy}
                  imageDataUrl={photoDataUrl}
                  label="Session photo"
                  onClear={() => setPhotoDataUrl(null)}
                  onFile={(file) => {
                    void handlePhotoFile(file);
                  }}
                />
              </div>
              <label className={styles.wideField}>
                Techniques
                <input
                  defaultValue={editingSession?.techniques.join(", ") ?? ""}
                  name="techniques"
                  placeholder="Comma-separated"
                  type="text"
                />
              </label>
              <label className={styles.wideField}>
                Reflection
                <textarea
                  defaultValue={editingSession?.reflection ?? ""}
                  maxLength={1200}
                  name="reflection"
                  rows={2}
                />
              </label>
              <label className={styles.wideField}>
                Notes
                <textarea
                  defaultValue={editingSession?.notes ?? ""}
                  maxLength={1200}
                  name="notes"
                  rows={2}
                />
              </label>
              <label className={styles.check}>
                <input
                  defaultChecked={editingSession?.mobilityWork ?? false}
                  name="mobilityWork"
                  type="checkbox"
                />
                Mobility done
              </label>
            </div>
            <button className={styles.save} disabled={isSaving} type="submit">
              {isSaving
                ? "Saving"
                : editingSession === null
                  ? "Save session"
                  : "Save changes"}
            </button>
            {editingSession !== null ? (
              <button
                className={styles.delete}
                disabled={pendingRemovalId !== null}
                onClick={() => void handleRemove(editingSession.id)}
                type="button"
              >
                Delete session
              </button>
            ) : null}
          </form>
        </div>
      </NimbusModal>
    </NimbusWorkspace>
  );
}
