"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";

import { NimbusCharacter } from "@/components/brand/nimbus-character";
import { ActivityHeatmap } from "@/components/ui/activity-heatmap";
import {
  motionDistance,
  motionDurations,
  motionEase,
  stagedEnterDelay,
} from "@/lib/design/motion";
import {
  buildCalendarWeek,
  calendarEventToneLabels,
  eventsForDateKey,
  formatClock,
  resolveCalendarEventTone,
  startOfLocalDay,
  startOfWeekMonday,
  toDateKey,
  type CalendarScheduleEvent,
} from "@/lib/calendar-schedule";
import type { DashboardSectionId } from "@/lib/dashboard-sections";
import { navigateInputForCalendarEvent } from "@/lib/connected-day";
import { mergeLocalAndFeedCalendarEvents } from "@/lib/calendar-event-merge";
import {
  formatCalendarTitle,
  nimbusCalendarEventsAround,
} from "@/lib/nimbus-calendar";
import { isModuleEnabled } from "@/lib/workspace-modules";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import { DashboardNavIcon } from "./dashboard-nav-icon";
import styles from "./home-status-page.module.css";
import { useConnectedCalendarFeed } from "./use-connected-calendar-feed";
import { useNimbusCalendar } from "./use-nimbus-calendar";
import { useNimbusProfile } from "./use-nimbus-profile";
import { useNimbusWorkspace } from "./use-nimbus-workspace";

export type HomeTrainingDay = Readonly<{
  dateKey: string;
  count: number;
  kind: "jiu-jitsu" | "strength";
}>;

export type HomeStatusSnapshot = Readonly<{
  activeReadingBook: string | null;
  activeReadingProgress: number | null;
  jiuJitsuSessionCount: number;
  jiuJitsuWeeklySessions: number;
  jiuJitsuWeeklyTarget: number;
  openUniversityAssignments: number;
  overdueUniversityAssignments: number;
  strengthSessionCount: number;
  strengthWeeklyCompleted: number;
  strengthWeeklyTarget: number;
  trainingDays: readonly HomeTrainingDay[];
  universityClearedAssignments: number;
  universityProgress: number | null;
  universityTotalAssignments: number;
}>;

type HomeStatusPageProps = Readonly<{
  snapshot: HomeStatusSnapshot;
}>;

const TICK_MS = 30_000;

function eventEndMs(event: CalendarScheduleEvent) {
  if (event.endsAt) return new Date(event.endsAt).getTime();
  return new Date(event.startsAt).getTime() + 60 * 60 * 1000;
}

function eventIsHappeningNow(event: CalendarScheduleEvent, now: Date) {
  const start = new Date(event.startsAt).getTime();
  const end = eventEndMs(event);
  const t = now.getTime();
  return t >= start && t < end;
}

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function StatProgress({
  label,
  percent,
}: Readonly<{ label: string; percent: number }>) {
  return (
    <div className={styles.progressBlock}>
      <div className={styles.progressTrack}>
        <span
          aria-hidden="true"
          className={styles.progressFill}
          style={
            {
              "--progress-width": `${clampPercent(percent)}%`,
            } as CSSProperties
          }
        />
      </div>
      <span className={styles.progressLabel}>{label}</span>
    </div>
  );
}

function greetingForHour(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function HomeStatusPage({ snapshot }: HomeStatusPageProps) {
  const navigate = useDashboardNavigationStore((state) => state.navigate);
  const { profile } = useNimbusProfile();
  const { records } = useNimbusCalendar();
  const { workspace } = useNimbusWorkspace();
  const shouldReduceMotion = useReducedMotion() === true;
  const [now, setNow] = useState(() => new Date());
  const [greetingReady, setGreetingReady] = useState(false);

  const stage = (chunkIndex: number) =>
    shouldReduceMotion
      ? undefined
      : {
          initial: {
            opacity: 0,
            y: motionDistance.enterY,
          },
          animate: {
            opacity: 1,
            y: 0,
            transition: {
              delay: stagedEnterDelay(Math.min(chunkIndex, 3)),
              duration: motionDurations.pageEnter,
              ease: motionEase.out,
            },
          },
        };

  useEffect(() => {
    setGreetingReady(true);
    const id = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const today = useMemo(() => startOfLocalDay(now), [now]);
  const todayKey = toDateKey(today);
  const firstName =
    profile.displayName.trim().split(/\s+/)[0] ||
    profile.displayName.trim() ||
    "there";
  const greeting = greetingReady
    ? `${greetingForHour(now.getHours())}, ${firstName}`
    : `Welcome, ${firstName}`;
  const weekStart = useMemo(() => startOfWeekMonday(today), [today]);
  const week = useMemo(() => buildCalendarWeek(weekStart), [weekStart]);

  const { feedConnected, feedEvents } = useConnectedCalendarFeed(true);
  const events = useMemo(
    () =>
      mergeLocalAndFeedCalendarEvents(
        nimbusCalendarEventsAround(today, 2, records),
        feedEvents,
        feedConnected,
      ).filter((event) => !event.allDay),
    [feedConnected, feedEvents, records, today],
  );

  const todayEvents = useMemo(() => {
    return [...eventsForDateKey(events, todayKey)].sort((a, b) =>
      a.startsAt.localeCompare(b.startsAt),
    );
  }, [events, todayKey]);

  const weekDays = useMemo(() => {
    return week.map((day) => {
      const dayEvents = [...eventsForDateKey(events, day.dateKey)].sort(
        (a, b) => a.startsAt.localeCompare(b.startsAt),
      );
      const tones = [
        ...new Set(dayEvents.map((event) => resolveCalendarEventTone(event))),
      ].slice(0, 3);
      const titles = dayEvents.map((event) =>
        formatCalendarTitle(event.title),
      );
      return { ...day, count: dayEvents.length, titles, tones };
    });
  }, [events, week]);

  const todayLabel = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(today);

  const go = (section: Exclude<DashboardSectionId, "home">) => {
    navigate({ section });
  };

  const openScheduleDay = (dateKey: string) => {
    navigate({ section: "schedule", scheduleFocusDateKey: dateKey });
  };

  const openEventDomain = (event: CalendarScheduleEvent) => {
    navigate(navigateInputForCalendarEvent(event, workspace));
  };

  const readingProgress =
    snapshot.activeReadingProgress === null
      ? null
      : Math.max(0, Math.min(100, Math.round(snapshot.activeReadingProgress)));

  const readingActive = readingProgress !== null;
  const showJiuJitsu = isModuleEnabled("jiu-jitsu", workspace);
  const showStrength = isModuleEnabled("strength-physique", workspace);
  const showReading = isModuleEnabled("reading", workspace);

  const trainingHeatmapDays = useMemo(() => {
    const merged = new Map<string, number>();
    for (const day of snapshot.trainingDays) {
      if (day.kind === "jiu-jitsu" && !showJiuJitsu) continue;
      if (day.kind === "strength" && !showStrength) continue;
      merged.set(day.dateKey, (merged.get(day.dateKey) ?? 0) + day.count);
    }
    return [...merged.entries()].map(([date, value]) => ({
      date,
      value,
    }));
  }, [showJiuJitsu, showStrength, snapshot.trainingDays]);

  const trainingStatDetail = [
    showJiuJitsu
      ? `${snapshot.jiuJitsuWeeklySessions}/${snapshot.jiuJitsuWeeklyTarget} JJ`
      : null,
    showStrength
      ? `${snapshot.strengthWeeklyCompleted}/${snapshot.strengthWeeklyTarget} gym`
      : null,
  ]
    .filter((bit): bit is string => bit !== null)
    .join(" · ");

  return (
    <section aria-label="Home" className={styles.page}>
      <div className={styles.stack}>
        <motion.header className={styles.greeting} {...stage(0)}>
          <NimbusCharacter
            alt=""
            followPointer
            height={148}
            interactive
            shadow
            variant={{ kind: "expression", name: "hello" }}
          />
          <div className={styles.greetingCopy}>
            <h2 className={styles.greetingTitle}>{greeting}</h2>
            <p className={styles.greetingMeta}>Today · {todayLabel}</p>
          </div>
        </motion.header>

        <motion.div className={styles.weekCard} {...stage(1)}>
          <div className={styles.weekStrip}>
            {weekDays.map((day) => {
              const tip =
                day.titles.length === 0
                  ? "No events — open calendar"
                  : day.titles.join(" · ");
              return (
                <button
                  aria-label={`${new Intl.DateTimeFormat("en-GB", {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                  }).format(day.date)}. ${tip}`}
                  className={styles.weekDay}
                  data-has-events={day.count > 0 ? "true" : undefined}
                  data-today={day.dateKey === todayKey}
                  key={day.dateKey}
                  onClick={() => openScheduleDay(day.dateKey)}
                  title={tip}
                  type="button"
                >
                  <span className={styles.weekWeekday}>
                    {new Intl.DateTimeFormat("en-GB", {
                      weekday: "short",
                    }).format(day.date)}
                  </span>
                  <span className={styles.weekNumber}>{day.dayNumber}</span>
                  <span className={styles.weekDots} aria-hidden="true">
                    {day.tones.length === 0 ? (
                      <i className={styles.dotEmpty} />
                    ) : (
                      day.tones.map((tone) => (
                        <i className={styles.dot} data-tone={tone} key={tone} />
                      ))
                    )}
                  </span>
                  {day.titles.length > 0 ? (
                    <span aria-hidden="true" className={styles.weekTip}>
                      {day.titles.slice(0, 3).map((title) => (
                        <span key={title}>{title}</span>
                      ))}
                      {day.titles.length > 3 ? (
                        <span>+{day.titles.length - 3} more</span>
                      ) : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </motion.div>

        <motion.div className={styles.dayBand} {...stage(2)}>
          <div className={styles.dayColumn}>
            <section aria-label="Today" className={styles.todayCard}>
              <header className={styles.cardHeader}>
                <div className={styles.todayHeading}>
                  <p className={styles.eyebrow}>Today</p>
                  <p className={styles.todaySummary}>
                    {todayEvents.length === 0
                      ? "No events yet"
                      : `${todayEvents.length} event${
                          todayEvents.length === 1 ? "" : "s"
                        }`}
                  </p>
                </div>
              </header>

              {todayEvents.length === 0 ? (
                <p className={styles.emptyCopy}>
                  Nothing on the calendar. Open the week above to add something.
                </p>
              ) : (
                <ul className={styles.eventList}>
                  {todayEvents.map((event) => {
                    const tone = resolveCalendarEventTone(event);
                    const start = new Date(event.startsAt);
                    const end = event.endsAt ? new Date(event.endsAt) : null;
                    const active = eventIsHappeningNow(event, now);
                    return (
                      <li key={event.id}>
                        <button
                          className={styles.eventRowButton}
                          data-active={active ? "true" : undefined}
                          data-tone={tone}
                          onClick={() => openEventDomain(event)}
                          type="button"
                        >
                          <span
                            aria-hidden="true"
                            className={styles.eventDot}
                            data-tone={tone}
                          />
                          <time
                            className={styles.eventTime}
                            dateTime={event.startsAt}
                          >
                            {end
                              ? `${formatClock(start)}–${formatClock(end)}`
                              : formatClock(start)}
                          </time>
                          <span className={styles.eventCopy}>
                            <strong>{formatCalendarTitle(event.title)}</strong>
                            <span className={styles.eventMeta}>
                              {active
                                ? `Now · ${calendarEventToneLabels[tone]}`
                                : calendarEventToneLabels[tone]}
                              {event.location ? ` · ${event.location}` : ""}
                            </span>
                            {active ? (
                              <span className={styles.eventLive}>
                                In progress
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className={styles.trainingColumn}>
              {showJiuJitsu || showStrength ? (
                <div className={styles.trainingBlock}>
                  <span className={styles.cardTop}>
                    <span className={styles.eyebrow}>Training</span>
                    <span className={styles.statDetail}>
                      {trainingStatDetail}
                    </span>
                  </span>
                  <ActivityHeatmap
                    ariaLabel="Training activity"
                    color="#5b4dff"
                    compact
                    data={trainingHeatmapDays}
                    endDate={new Date()}
                    minCell={13}
                    mode="calendar"
                    unit="sessions"
                    weekStart={1}
                    weeks={20}
                  />
                </div>
              ) : null}

              {showReading ? (
                <button
                  className={`${styles.statCell} ${styles.readingCell}`}
                  data-attention={readingActive ? "true" : undefined}
                  onClick={() => go("reading")}
                  type="button"
                >
                  <span className={styles.cardTop}>
                    <span className={styles.eyebrow}>Reading</span>
                    {readingActive ? (
                      <span className={styles.attentionMark}>
                        {readingProgress}%
                      </span>
                    ) : (
                      <DashboardNavIcon section="reading" size={16} />
                    )}
                  </span>
                  <strong className={styles.readingTitle}>
                    {snapshot.activeReadingBook ?? "No active book"}
                  </strong>
                  {readingProgress === null ? (
                    <span className={styles.statDetail}>
                      Pick something to read
                    </span>
                  ) : (
                    <StatProgress label="Continue" percent={readingProgress} />
                  )}
                </button>
              ) : null}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
