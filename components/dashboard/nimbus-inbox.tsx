"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { PanelRightCloseIcon } from "@/components/icons/panel-right-close";
import { PanelRightOpenIcon } from "@/components/icons/panel-right-open";
import {
  universityNoteKindLabels,
  type UniversityNoteKind,
} from "@/components/universe/galaxies/university/university-record";
import { useUniversityRecords } from "@/components/universe/galaxies/university/use-university-records";
import {
  calendarEventToneLabels,
  eventsForDateKey,
  formatClock,
  resolveCalendarEventTone,
  startOfLocalDay,
  toDateKey,
  type CalendarScheduleEvent,
} from "@/lib/calendar-schedule";
import { navigateInputForCalendarEvent } from "@/lib/connected-day";
import type { DashboardSectionId } from "@/lib/dashboard-sections";
import { mergeLocalAndFeedCalendarEvents } from "@/lib/calendar-event-merge";
import {
  formatCalendarTitle,
  nimbusCalendarEventsAround,
} from "@/lib/nimbus-calendar";
import {
  projectStageDotColors,
  projectStageLabels,
  projectUrgentDotColor,
  type NimbusProject,
} from "@/lib/nimbus-projects";
import { isModuleEnabled, moduleLabel } from "@/lib/workspace-modules";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import styles from "./nimbus-inbox.module.css";
import { useConnectedCalendarFeed } from "./use-connected-calendar-feed";
import { useNimbusCalendar } from "./use-nimbus-calendar";
import { useNimbusProjects } from "./use-nimbus-projects";
import { useNimbusWorkspace } from "./use-nimbus-workspace";

export type NimbusInboxPulse = Readonly<{
  activeReadingBook: string | null;
  activeReadingProgress: number | null;
  jiuJitsuWeeklySessions: number;
  jiuJitsuWeeklyTarget: number;
  strengthWeeklyCompleted: number;
  strengthWeeklyTarget: number;
}>;

type NimbusInboxProps = Readonly<{
  collapsed: boolean;
  /** Fill parent rail column; skip own width animation. */
  embedded?: boolean;
  /** When true, Focus open/close is owned by the admin rail dock. */
  hideCollapseControl?: boolean;
  onToggle: () => void;
  pulse: NimbusInboxPulse;
}>;

const TICK_MS = 30_000;
const OPEN_WIDTH = 320;
const CLOSED_WIDTH = 40;
const FOCUS_LIMIT = 3;

/** University Focus: course deliverables + exams. Work Focus: career deliverables. */
const universityOpsNoteKinds = new Set<UniversityNoteKind>([
  "assignment",
  "final",
  "midterm",
  "presentation",
]);
const workOpsNoteKinds = new Set<UniversityNoteKind>([
  "assignment",
  "presentation",
]);

type OpsItem = Readonly<{
  id: string;
  kindLabel: string;
  overdue: boolean;
  sortKey: string;
  title: string;
  whenLabel: string;
}>;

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

function eventProgress(event: CalendarScheduleEvent, now: Date) {
  const start = new Date(event.startsAt).getTime();
  const end = eventEndMs(event);
  if (end <= start) return 100;
  const t = now.getTime();
  if (t <= start) return 0;
  if (t >= end) return 100;
  return Math.round(((t - start) / (end - start)) * 100);
}

function formatCountdown(target: Date, now: Date) {
  const ms = target.getTime() - now.getTime();
  if (ms <= 0) return "now";
  const mins = Math.round(ms / 60_000);
  if (mins < 1) return "in <1m";
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours >= 48) return `in ${Math.round(hours / 24)}d`;
  if (rem === 0) return `in ${hours}h`;
  return `in ${hours}h ${rem}m`;
}

function formatTimeLeft(end: Date, now: Date) {
  const ms = end.getTime() - now.getTime();
  if (ms <= 0) return "ending";
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return `${mins}m left`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hours}h left`;
  return `${hours}h ${rem}m left`;
}

function formatRelativeDay(date: Date, today: Date) {
  const dayMs = 86_400_000;
  const delta = Math.round(
    (startOfLocalDay(date).getTime() - startOfLocalDay(today).getTime()) /
      dayMs,
  );
  if (delta === 0) return "today";
  if (delta === 1) return "tomorrow";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatDateKeyLabel(dateKey: string, now: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "No date";
  const due = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(due.getTime())) return "No date";
  const dayMs = 86_400_000;
  const delta = Math.round(
    (startOfLocalDay(due).getTime() - startOfLocalDay(now).getTime()) / dayMs,
  );
  if (delta < 0) return "Overdue";
  if (delta === 0) return "Today";
  if (delta === 1) return "Tomorrow";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  }).format(due);
}

function projectDeadlineMs(project: NimbusProject) {
  if (!project.dueDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(project.dueDateKey)) {
    return Number.POSITIVE_INFINITY;
  }
  return new Date(`${project.dueDateKey}T23:59:59`).getTime();
}

function prioritizeProjects(
  projects: readonly NimbusProject[],
  now: Date,
): NimbusProject[] {
  const nowMs = now.getTime();
  return [...projects].sort((a, b) => {
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    const aDue = projectDeadlineMs(a);
    const bDue = projectDeadlineMs(b);
    const aOverdue = aDue < nowMs;
    const bOverdue = bDue < nowMs;
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
    if (aDue !== bDue) return aDue - bDue;
    return a.title.localeCompare(b.title);
  });
}

function buildOpsFocusItems(
  notes: ReadonlyArray<{
    content: string;
    id: string;
    kind: UniversityNoteKind;
    notedOn: string | null;
  }>,
  kinds: ReadonlySet<UniversityNoteKind>,
  now: Date,
): OpsItem[] {
  const items: OpsItem[] = [];
  const seen = new Set<string>();

  for (const note of notes) {
    if (!kinds.has(note.kind)) continue;
    const title = note.content.trim();
    if (!title) continue;
    if (!note.notedOn || !/^\d{4}-\d{2}-\d{2}$/.test(note.notedOn)) continue;
    const key = title.slice(0, 96).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const overdue =
      new Date(`${note.notedOn}T23:59:59`).getTime() < now.getTime();
    items.push({
      id: `note-${note.id}`,
      kindLabel: universityNoteKindLabels[note.kind],
      overdue,
      sortKey: `${note.notedOn}T12:00:00`,
      title: title.slice(0, 96),
      whenLabel: formatDateKeyLabel(note.notedOn, now),
    });
  }

  return items
    .sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      return a.sortKey.localeCompare(b.sortKey);
    })
    .slice(0, FOCUS_LIMIT);
}

const collapseSpring = {
  type: "spring" as const,
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export function NimbusInbox({
  collapsed,
  embedded = false,
  hideCollapseControl = false,
  onToggle,
  pulse,
}: NimbusInboxProps) {
  const navigate = useDashboardNavigationStore((state) => state.navigate);
  const { records } = useNimbusCalendar();
  const { projects } = useNimbusProjects();
  const university = useUniversityRecords();
  const { workspace } = useNimbusWorkspace();
  const shouldReduceMotion = useReducedMotion() === true;
  const [now, setNow] = useState(() => new Date());
  const showWorkFocus = isModuleEnabled("work", workspace);
  const showUniversityFocus = isModuleEnabled("university", workspace);
  const workLabel = moduleLabel("work", workspace);
  const universityLabel = moduleLabel("university", workspace);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const go = (section: DashboardSectionId) => {
    navigate({ section });
  };

  const today = useMemo(() => startOfLocalDay(now), [now]);
  const todayKey = toDateKey(now);
  const { feedConnected, feedEvents } = useConnectedCalendarFeed(true);
  const events = useMemo(
    () =>
      mergeLocalAndFeedCalendarEvents(
        nimbusCalendarEventsAround(now, 3, records),
        feedEvents,
        feedConnected,
      ),
    [feedConnected, feedEvents, now, records],
  );
  const todayEvents = useMemo(
    () => eventsForDateKey(events, todayKey),
    [events, todayKey],
  );

  const happeningNow = useMemo(
    () => todayEvents.find((event) => eventIsHappeningNow(event, now)) ?? null,
    [now, todayEvents],
  );

  const nextUp = useMemo(() => {
    const upcoming = events
      .filter((event) => new Date(event.startsAt).getTime() > now.getTime())
      .sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
      );
    return upcoming[0] ?? null;
  }, [events, now]);

  const focusEvent = happeningNow ?? nextUp;
  const focusIsNow = happeningNow !== null;
  const focusStart =
    focusEvent === null ? null : new Date(focusEvent.startsAt);
  const focusEnd =
    focusEvent === null
      ? null
      : focusEvent.endsAt
        ? new Date(focusEvent.endsAt)
        : null;
  const focusTone =
    focusEvent === null ? null : resolveCalendarEventTone(focusEvent);

  const workItems = useMemo(
    () =>
      showWorkFocus
        ? buildOpsFocusItems(university.notes, workOpsNoteKinds, now)
        : [],
    [now, showWorkFocus, university.notes],
  );
  const universityItems = useMemo(
    () =>
      showUniversityFocus
        ? buildOpsFocusItems(university.notes, universityOpsNoteKinds, now)
        : [],
    [now, showUniversityFocus, university.notes],
  );

  const projectItems = useMemo(() => {
    const active = projects.filter(
      (project) =>
        project.stage !== "done" &&
        (project.urgent ||
          project.stage === "todo" ||
          project.stage === "in-progress" ||
          project.stage === "in-review"),
    );
    return prioritizeProjects(active, now).slice(0, FOCUS_LIMIT);
  }, [now, projects]);

  const reminders = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      meta: string;
      section: DashboardSectionId;
      tone: "alert" | "neutral" | "positive";
    }> = [];

    if (
      isModuleEnabled("jiu-jitsu", workspace) &&
      pulse.jiuJitsuWeeklySessions < pulse.jiuJitsuWeeklyTarget
    ) {
      items.push({
        id: "jj",
        label: "Jiu-Jitsu this week",
        meta: `${pulse.jiuJitsuWeeklySessions}/${pulse.jiuJitsuWeeklyTarget} sessions`,
        section: "jiu-jitsu",
        tone: pulse.jiuJitsuWeeklySessions === 0 ? "alert" : "neutral",
      });
    }

    if (
      isModuleEnabled("strength-physique", workspace) &&
      pulse.strengthWeeklyCompleted < pulse.strengthWeeklyTarget
    ) {
      items.push({
        id: "strength",
        label: "Strength this week",
        meta: `${pulse.strengthWeeklyCompleted}/${pulse.strengthWeeklyTarget} sessions`,
        section: "strength-physique",
        tone: pulse.strengthWeeklyCompleted === 0 ? "alert" : "neutral",
      });
    }

    if (isModuleEnabled("reading", workspace)) {
      if (pulse.activeReadingBook) {
        const rounded =
          pulse.activeReadingProgress === null
            ? null
            : Math.round(pulse.activeReadingProgress);
        items.push({
          id: "reading",
          label: pulse.activeReadingBook,
          meta:
            rounded === null ? "Continue reading" : `${rounded}% · keep going`,
          section: "reading",
          tone: "positive",
        });
      } else {
        items.push({
          id: "reading-empty",
          label: "Pick a book",
          meta: "Nothing in progress",
          section: "reading",
          tone: "neutral",
        });
      }
    }

    return items.slice(0, FOCUS_LIMIT);
  }, [pulse, workspace]);

  return (
    <motion.aside
      animate={
        embedded
          ? undefined
          : {
              width: collapsed ? CLOSED_WIDTH : OPEN_WIDTH,
            }
      }
      aria-label={collapsed ? "Focus collapsed" : "Focus"}
      className={styles.rail}
      data-collapsed={collapsed ? "true" : undefined}
      data-embedded={embedded ? "true" : undefined}
      initial={false}
      style={embedded ? { width: "100%" } : undefined}
      transition={shouldReduceMotion ? { duration: 0.01 } : collapseSpring}
    >
      {collapsed ? (
        hideCollapseControl ? (
          <div aria-hidden="true" className={styles.expandEdge} />
        ) : (
          <button
            aria-expanded={false}
            aria-label="Expand Focus"
            className={styles.expandEdge}
            onClick={onToggle}
            type="button"
          >
            <PanelRightOpenIcon className="mc-animated-icon" size={16} />
            <span className={styles.expandLabel}>Focus</span>
          </button>
        )
      ) : (
        <>
          <header className={styles.head}>
            <h2 className={styles.title}>Focus</h2>
            {hideCollapseControl ? null : (
              <button
                aria-expanded={true}
                aria-label="Collapse Focus"
                className={`mc-press ${styles.collapseButton}`}
                onClick={onToggle}
                type="button"
              >
                <PanelRightCloseIcon className="mc-animated-icon" size={16} />
              </button>
            )}
          </header>

          <div className={`scroll-line ${styles.scroll}`}>
            <section className={styles.section} aria-label="Now">
              <p className={styles.sectionLabel}>
                {focusIsNow ? "Now" : "Next up"}
              </p>
              {focusEvent === null ||
              focusStart === null ||
              focusTone === null ? (
                <p className={styles.empty}>Nothing on the clock.</p>
              ) : (
                <button
                  className={styles.nowBlock}
                  data-live={focusIsNow ? "true" : undefined}
                  onClick={() => {
                    navigate(
                      navigateInputForCalendarEvent(focusEvent, workspace),
                    );
                  }}
                  type="button"
                >
                  <strong className={styles.nowTitle}>
                    {formatCalendarTitle(focusEvent.title)}
                  </strong>
                  <span className={styles.nowMeta}>
                    {calendarEventToneLabels[focusTone]}
                    {" · "}
                    {focusIsNow
                      ? formatTimeLeft(
                          new Date(eventEndMs(focusEvent)),
                          now,
                        )
                      : formatCountdown(focusStart, now)}
                  </span>
                  <span className={styles.nowWhen}>
                    {focusIsNow
                      ? `${formatClock(focusStart)}${
                          focusEnd ? `–${formatClock(focusEnd)}` : ""
                        }`
                      : `${formatRelativeDay(focusStart, today)} · ${formatClock(focusStart)}`}
                    {!focusIsNow && focusEvent.location
                      ? ` · ${focusEvent.location}`
                      : ""}
                  </span>
                  {focusIsNow ? (
                    <div aria-hidden="true" className={styles.nowProgress}>
                      <span
                        style={
                          {
                            "--progress-width": `${eventProgress(focusEvent, now)}%`,
                          } as CSSProperties
                        }
                      />
                    </div>
                  ) : null}
                </button>
              )}
            </section>

            {showWorkFocus ? (
              <section
                className={styles.section}
                aria-label={`${workLabel} upcoming`}
              >
                <div className={styles.sectionHead}>
                  <p className={styles.sectionLabel}>{workLabel}</p>
                  <button
                    className={styles.sectionLink}
                    onClick={() => go("work")}
                    type="button"
                  >
                    Open
                  </button>
                </div>
                {workItems.length === 0 ? (
                  <p className={styles.empty}>No upcoming deliverables.</p>
                ) : (
                  <ul className={styles.list}>
                    {workItems.map((item) => (
                      <li key={item.id}>
                        <button
                          className={styles.row}
                          data-tone={item.overdue ? "alert" : "neutral"}
                          onClick={() => go("work")}
                          type="button"
                        >
                          <i aria-hidden="true" className={styles.dot} />
                          <span className={styles.rowCopy}>
                            <strong>{item.title}</strong>
                            <span>
                              {item.kindLabel} · {item.whenLabel}
                              {item.overdue ? " · overdue" : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}

            {showUniversityFocus ? (
              <section
                className={styles.section}
                aria-label={`${universityLabel} upcoming`}
              >
                <div className={styles.sectionHead}>
                  <p className={styles.sectionLabel}>{universityLabel}</p>
                  <button
                    className={styles.sectionLink}
                    onClick={() => go("university")}
                    type="button"
                  >
                    Open
                  </button>
                </div>
                {universityItems.length === 0 ? (
                  <p className={styles.empty}>
                    No upcoming finals or midterms.
                  </p>
                ) : (
                  <ul className={styles.list}>
                    {universityItems.map((item) => (
                      <li key={item.id}>
                        <button
                          className={styles.row}
                          data-tone={item.overdue ? "alert" : "neutral"}
                          onClick={() => go("university")}
                          type="button"
                        >
                          <i aria-hidden="true" className={styles.dot} />
                          <span className={styles.rowCopy}>
                            <strong>{item.title}</strong>
                            <span>
                              {item.kindLabel} · {item.whenLabel}
                              {item.overdue ? " · overdue" : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}

            <section className={styles.section} aria-label="Projects">
              <div className={styles.sectionHead}>
                <p className={styles.sectionLabel}>Projects</p>
                <button
                  className={styles.sectionLink}
                  onClick={() => go("projects")}
                  type="button"
                >
                  Board
                </button>
              </div>
              {projectItems.length === 0 ? (
                <p className={styles.empty}>No active projects.</p>
              ) : (
                <ul className={styles.list}>
                  {projectItems.map((project) => (
                    <li key={project.id}>
                      <button
                        className={styles.row}
                        data-tone={project.urgent ? "alert" : "neutral"}
                        onClick={() => go("projects")}
                        type="button"
                      >
                        <i
                          aria-hidden="true"
                          className={styles.dot}
                          style={{
                            background: project.urgent
                              ? projectUrgentDotColor
                              : projectStageDotColors[project.stage],
                          }}
                        />
                        <span className={styles.rowCopy}>
                          <strong>{project.title}</strong>
                          <span>
                            {projectStageLabels[project.stage]}
                            {project.urgent ? " · urgent" : ""}
                            {project.dueDateKey
                              ? ` · ${formatDateKeyLabel(project.dueDateKey, now)}`
                              : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.section} aria-label="Reminders">
              <p className={styles.sectionLabel}>Reminders</p>
              <ul className={styles.list}>
                {reminders.map((item) => (
                  <li key={item.id}>
                    <button
                      className={styles.row}
                      data-tone={item.tone}
                      onClick={() => go(item.section)}
                      type="button"
                    >
                      <i aria-hidden="true" className={styles.dot} />
                      <span className={styles.rowCopy}>
                        <strong>{item.label}</strong>
                        <span>{item.meta}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </motion.aside>
  );
}
