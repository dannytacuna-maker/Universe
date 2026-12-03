"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { NimbusDatePopover } from "@/components/ui/nimbus-date-popover";
import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import { NimbusTimePopover } from "@/components/ui/nimbus-time-popover";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import { PillSelect } from "@/components/ui/pill-select";
import {
  addDays,
  buildCalendarDayRange,
  buildCalendarMonthGrid,
  buildCalendarWeek,
  calendarEventToneLabels,
  scheduleToneOptions,
  eventsForDateKey,
  formatClock,
  resolveCalendarEventTone,
  startOfLocalDay,
  startOfMonth,
  startOfWeekMonday,
  toDateKey,
  type CalendarEventTone,
  type CalendarScheduleEvent,
  type CalendarWeekDay,
} from "@/lib/calendar-schedule";
import { navigateInputForCalendarEvent } from "@/lib/connected-day";
import { mergeLocalAndFeedCalendarEvents } from "@/lib/calendar-event-merge";
import {
  draftFromConnectedFeedEvent,
  formatCalendarTitle,
  getNimbusCalendarRecord,
  nimbusCalendarEventsAround,
  nimbusCalendarRecordToDraft,
  resolveRecordIdFromOccurrenceId,
  type NimbusCalendarDraft,
  type NimbusCalendarRecurrence,
  type NimbusCalendarRecord,
} from "@/lib/nimbus-calendar";
import { useMediaQuery } from "@/lib/use-media-query";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import styles from "./schedule-workspace.module.css";
import { useConnectedCalendarFeed } from "./use-connected-calendar-feed";
import { useNimbusCalendar } from "./use-nimbus-calendar";
import { useNimbusSettings } from "./use-nimbus-settings";
import { useNimbusWorkspace } from "./use-nimbus-workspace";

type ScheduleView = "day" | "2days" | "3days" | "4days" | "week" | "month";

type PanelState =
  | Readonly<{ kind: "closed" }>
  | Readonly<{
      kind: "detail";
      occurrenceId: string;
      event: CalendarScheduleEvent;
      record: NimbusCalendarRecord;
    }>
  | Readonly<{
      kind: "feed-detail";
      event: CalendarScheduleEvent;
    }>
  | Readonly<{ kind: "create"; draft: NimbusCalendarDraft }>
  | Readonly<{ kind: "edit"; draft: NimbusCalendarDraft }>;

const toneOptions = scheduleToneOptions;

const GRID_START_HOUR = 7;
const GRID_END_HOUR = 22;
const PX_PER_HOUR = 80;
const GRID_HOURS = GRID_END_HOUR - GRID_START_HOUR;
/** Below this, hide location — title + time only. */
const COMPACT_EVENT_HEIGHT = 56;
/** Below this, title only. */
const MICRO_EVENT_HEIGHT = 34;

const viewSelectOptions = [
  { label: "Day", value: "day" },
  { label: "2 days", value: "2days" },
  { label: "3 days", value: "3days" },
  { label: "4 days", value: "4days" },
  { label: "Week", value: "week" },
  { label: "Month", value: "month" },
] as const;

/** Admin craft preview: fewer zoom levels, easier to read. */
const craftViewSelectOptions = [
  { label: "Day", value: "day" },
  { label: "3 days", value: "3days" },
  { label: "Week", value: "week" },
  { label: "Month", value: "month" },
] as const;

/** Denser than default so more of the day fits without scrolling. */
const CRAFT_PX_PER_HOUR = 52;

const weekdayOptions = [
  { label: "Sunday", value: "0" },
  { label: "Monday", value: "1" },
  { label: "Tuesday", value: "2" },
  { label: "Wednesday", value: "3" },
  { label: "Thursday", value: "4" },
  { label: "Friday", value: "5" },
  { label: "Saturday", value: "6" },
] as const;

const recurrenceOptions = [
  { label: "Every week", value: "weekly" },
  { label: "One day only", value: "once" },
] as const;

function viewDayCount(view: ScheduleView): number {
  switch (view) {
    case "day":
      return 1;
    case "2days":
      return 2;
    case "3days":
      return 3;
    case "4days":
      return 4;
    case "week":
      return 7;
    case "month":
      return 0;
    default: {
      const _exhaustive: never = view;
      return _exhaustive;
    }
  }
}

function minutesOfDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

function eventGeometry(event: CalendarScheduleEvent, pxPerHour: number) {
  const start = new Date(event.startsAt);
  const end = event.endsAt
    ? new Date(event.endsAt)
    : new Date(start.getTime() + 30 * 60_000);
  const startMinutes = Math.max(
    minutesOfDay(start),
    GRID_START_HOUR * 60,
  );
  const endMinutes = Math.min(minutesOfDay(end), GRID_END_HOUR * 60);
  const top =
    ((startMinutes - GRID_START_HOUR * 60) / 60) * pxPerHour;
  const natural =
    ((Math.max(endMinutes, startMinutes + 15) - startMinutes) / 60) *
    pxPerHour;
  const height = Math.max(MICRO_EVENT_HEIGHT, natural);
  return { height, top };
}

function buildHourMarks(pxPerHour: number) {
  return Array.from({ length: GRID_HOURS + 1 }, (_, index) => {
    const hour = GRID_START_HOUR + index;
    return {
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      top: index * pxPerHour,
    };
  });
}

function createDraftForDay(day: Date): NimbusCalendarDraft {
  return {
    dateKey: toDateKey(day),
    endTime: "11:00",
    location: "",
    recurrence: "once",
    startTime: "10:00",
    title: "",
    tone: "university",
    weekday: day.getDay(),
  };
}

function formatSpanLabel(
  days: readonly CalendarWeekDay[],
  view: ScheduleView,
  anchor: Date,
) {
  if (view === "month") {
    return new Intl.DateTimeFormat("en-GB", {
      month: "long",
      year: "numeric",
    }).format(anchor);
  }
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return "";
  if (days.length === 1) {
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "numeric",
    }).format(first.date);
  }
  const sameMonth = first.date.getMonth() === last.date.getMonth();
  const startMonth = new Intl.DateTimeFormat("en-GB", {
    month: "short",
  }).format(first.date);
  const startDay = first.date.getDate();
  const endDay = last.date.getDate();
  if (sameMonth) {
    return `${startMonth} ${startDay} – ${endDay}`;
  }
  const endMonth = new Intl.DateTimeFormat("en-GB", {
    month: "short",
  }).format(last.date);
  return `${startMonth} ${startDay} – ${endMonth} ${endDay}`;
}

function formatEventWhen(event: CalendarScheduleEvent) {
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : null;
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(start);
  const time = end
    ? `${formatClock(start)} – ${formatClock(end)}`
    : formatClock(start);
  return `${day} · ${time}`;
}

function shiftAnchor(anchor: Date, view: ScheduleView, direction: -1 | 1) {
  if (view === "month") {
    return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
  }
  if (view === "week") {
    return addDays(startOfWeekMonday(anchor), direction * 7);
  }
  return addDays(startOfLocalDay(anchor), direction * viewDayCount(view));
}

type ScheduleWorkspaceProps = Readonly<{
  /** Denser craft calendar chrome (view set, feed merge, flush board). */
  craftPreview?: boolean;
  /** Admin planner: side agenda, EasyUI-like chrome, drag to reschedule. */
  enhancedCraft?: boolean;
}>;

type EventDragState = Readonly<{
  dateKey: string;
  durationMinutes: number;
  eventId: string;
  originClientY: number;
  originTop: number;
  pointerId: number;
  recordId: string;
  startMinutes: number;
}>;

const DRAG_THRESHOLD_PX = 4;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function padClock(value: number) {
  return String(value).padStart(2, "0");
}

function minutesToClock(totalMinutes: number) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${padClock(hours)}:${padClock(minutes)}`;
}

function snapMinutes(value: number, step = 15) {
  return Math.round(value / step) * step;
}

export function ScheduleWorkspace({
  craftPreview = false,
  enhancedCraft = false,
}: ScheduleWorkspaceProps) {
  const { records, remove, restore, save } = useNimbusCalendar();
  const settings = useNimbusSettings();
  const { workspace } = useNimbusWorkspace();
  const toast = useNimbusToast();
  const shouldReduceMotion = useReducedMotion() === true;
  const isCompactSchedule = useMediaQuery("(max-width: 48rem)");
  const navigate = useDashboardNavigationStore((state) => state.navigate);
  const scheduleFocusDateKey = useDashboardNavigationStore(
    (state) => state.scheduleFocusDateKey,
  );
  const clearScheduleFocus = useDashboardNavigationStore(
    (state) => state.clearScheduleFocus,
  );
  const [now] = useState(() => new Date());
  const [view, setView] = useState<ScheduleView>(
    craftPreview ? "3days" : "4days",
  );
  const [compactDefaultApplied, setCompactDefaultApplied] = useState(false);
  const pxPerHour = craftPreview ? CRAFT_PX_PER_HOUR : PX_PER_HOUR;
  const gridHeight = GRID_HOURS * pxPerHour;
  const hourMarks = useMemo(
    () => buildHourMarks(pxPerHour),
    [pxPerHour],
  );
  const viewOptions = craftPreview
    ? [...craftViewSelectOptions]
    : [...viewSelectOptions];
  const [anchor, setAnchor] = useState(() => startOfLocalDay(new Date()));
  const [focusedDateKey, setFocusedDateKey] = useState<string | null>(null);
  const [agendaOpen, setAgendaOpen] = useState(true);
  const [panel, setPanel] = useState<PanelState>({ kind: "closed" });
  const [formError, setFormError] = useState<string | null>(null);
  const [dragState, setDragState] = useState<EventDragState | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const dragMovedRef = useRef(false);
  const timedScrollRef = useRef<HTMLDivElement | null>(null);
  const monthScrollRef = useRef<HTMLDivElement | null>(null);
  const { feedConnected, feedEvents } = useConnectedCalendarFeed(craftPreview);
  const showSideAgenda = enhancedCraft && view !== "month";

  useEffect(() => {
    if (!isCompactSchedule || compactDefaultApplied) return;
    setView((current) =>
      current === "week" || current === "4days" ? "3days" : current,
    );
    setCompactDefaultApplied(true);
  }, [compactDefaultApplied, isCompactSchedule]);

  useEffect(() => {
    if (scheduleFocusDateKey === null) return;
    const focusDate = new Date(`${scheduleFocusDateKey}T12:00:00`);
    if (Number.isNaN(focusDate.getTime())) {
      clearScheduleFocus();
      return;
    }
    setAnchor(startOfLocalDay(focusDate));
    setFocusedDateKey(scheduleFocusDateKey);
    setView("day");
    clearScheduleFocus();
  }, [clearScheduleFocus, scheduleFocusDateKey]);

  const today = startOfLocalDay(now);
  const todayKey = toDateKey(today);

  const visibleDays = useMemo(() => {
    if (view === "month") {
      return buildCalendarMonthGrid(anchor, { now });
    }
    if (view === "week") {
      return buildCalendarWeek(anchor, { now });
    }
    return buildCalendarDayRange(anchor, viewDayCount(view), { now });
  }, [anchor, now, view]);

  const events = useMemo(() => {
    const local = nimbusCalendarEventsAround(
      anchor,
      view === "month" ? 3 : 2,
      records,
    );
    if (!craftPreview) return local;
    return mergeLocalAndFeedCalendarEvents(local, feedEvents, feedConnected);
  }, [anchor, craftPreview, feedConnected, feedEvents, records, view]);

  const daysWithEvents = useMemo(() => {
    return visibleDays.map((day) => {
      const dayEvents = eventsForDateKey(events, day.dateKey)
        .filter((event) => !event.allDay)
        .toSorted((first, second) =>
          first.startsAt.localeCompare(second.startsAt),
        );
      return { ...day, events: dayEvents };
    });
  }, [events, visibleDays]);

  const agendaDateKey = useMemo(() => {
    if (
      focusedDateKey !== null &&
      visibleDays.some((day) => day.dateKey === focusedDateKey)
    ) {
      return focusedDateKey;
    }
    if (visibleDays.some((day) => day.dateKey === todayKey)) {
      return todayKey;
    }
    return visibleDays[0]?.dateKey ?? todayKey;
  }, [focusedDateKey, todayKey, visibleDays]);

  const agendaEvents = useMemo(() => {
    return eventsForDateKey(events, agendaDateKey).toSorted((first, second) => {
      if (first.allDay !== second.allDay) {
        return first.allDay ? -1 : 1;
      }
      return first.startsAt.localeCompare(second.startsAt);
    });
  }, [agendaDateKey, events]);

  const agendaLabel = useMemo(() => {
    const day =
      visibleDays.find((entry) => entry.dateKey === agendaDateKey) ?? null;
    if (!day) return "Day agenda";
    if (agendaDateKey === todayKey) {
      return `Today · ${day.weekday} ${day.dayNumber}`;
    }
    return `${day.weekday} ${day.dayNumber}`;
  }, [agendaDateKey, todayKey, visibleDays]);

  // Snap the grid to the focused day's first event (fallback: earliest in range).
  useLayoutEffect(() => {
    if (view === "month") {
      const scroller = monthScrollRef.current;
      if (!scroller) return;
      const firstBusy = daysWithEvents.find((day) => day.events.length > 0);
      const targetKey = firstBusy?.dateKey ?? todayKey;
      const cell = scroller.querySelector<HTMLElement>(
        `[data-date-key="${targetKey}"]`,
      );
      if (cell) {
        cell.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      return;
    }

    const focusedDay = daysWithEvents.find(
      (day) => day.dateKey === agendaDateKey,
    );
    const scanDays =
      focusedDay && focusedDay.events.length > 0
        ? [focusedDay]
        : daysWithEvents;

    let earliestMinutes: number | null = null;
    for (const day of scanDays) {
      for (const event of day.events) {
        const start = new Date(event.startsAt);
        const minutes = start.getHours() * 60 + start.getMinutes();
        if (earliestMinutes === null || minutes < earliestMinutes) {
          earliestMinutes = minutes;
        }
      }
    }

    const focusMinutes =
      earliestMinutes === null
        ? Math.max(
            GRID_START_HOUR * 60,
            now.getHours() * 60 + now.getMinutes() - 45,
          )
        : Math.max(GRID_START_HOUR * 60, earliestMinutes);
    const top = Math.max(
      0,
      ((focusMinutes - GRID_START_HOUR * 60) / 60) * pxPerHour - 6,
    );

    const apply = () => {
      const scroller = timedScrollRef.current;
      if (!scroller) return;
      scroller.scrollTop = top;
    };
    apply();
    const frame = window.requestAnimationFrame(apply);
    return () => window.cancelAnimationFrame(frame);
  }, [agendaDateKey, anchor, daysWithEvents, now, pxPerHour, todayKey, view]);

  const activeOccurrenceId =
    panel.kind === "detail"
      ? panel.occurrenceId
      : panel.kind === "feed-detail"
        ? panel.event.id
        : null;

  const closePanel = () => {
    setPanel({ kind: "closed" });
    setFormError(null);
  };

  const openDetail = (event: CalendarScheduleEvent) => {
    setFormError(null);
    // Connected feed events (ICS) are the same Schedule — show native detail.
    if (event.id.startsWith("gcal:")) {
      setPanel({ kind: "feed-detail", event });
      return;
    }
    const recordId = resolveRecordIdFromOccurrenceId(event.id);
    const record = getNimbusCalendarRecord(recordId);
    if (!record) return;
    setPanel({ kind: "detail", occurrenceId: event.id, event, record });
  };

  const openCreate = (day: Date = today) => {
    setFormError(null);
    setPanel({ kind: "create", draft: createDraftForDay(day) });
  };

  const beginEventDrag = (
    event: CalendarScheduleEvent,
    dayDateKey: string,
    geometry: Readonly<{ height: number; top: number }>,
    pointer: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (!enhancedCraft || event.id.startsWith("gcal:") || event.allDay) return;
    if (pointer.button !== 0) return;
    const recordId = resolveRecordIdFromOccurrenceId(event.id);
    const record = getNimbusCalendarRecord(recordId);
    if (!record) return;
    const start = new Date(event.startsAt);
    const end = event.endsAt
      ? new Date(event.endsAt)
      : new Date(start.getTime() + 30 * 60_000);
    const durationMinutes = Math.max(
      15,
      Math.round((end.getTime() - start.getTime()) / 60_000),
    );
    dragMovedRef.current = false;
    setDragOffsetY(0);
    setDragState({
      dateKey: dayDateKey,
      durationMinutes,
      eventId: event.id,
      originClientY: pointer.clientY,
      originTop: geometry.top,
      pointerId: pointer.pointerId,
      recordId,
      startMinutes: minutesOfDay(start),
    });
    pointer.currentTarget.setPointerCapture(pointer.pointerId);
  };

  const onEventPointerMove = (
    pointer: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (!dragState || pointer.pointerId !== dragState.pointerId) return;
    const deltaY = pointer.clientY - dragState.originClientY;
    if (Math.abs(deltaY) > DRAG_THRESHOLD_PX) {
      dragMovedRef.current = true;
    }
    setDragOffsetY(deltaY);
  };

  const finishEventDrag = (
    pointer: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (!dragState || pointer.pointerId !== dragState.pointerId) return;
    const activeDrag = dragState;
    const moved = dragMovedRef.current;
    const deltaY = pointer.clientY - activeDrag.originClientY;
    const deltaMinutes = snapMinutes((deltaY / pxPerHour) * 60);
    const nextStart = snapMinutes(
      clamp(
        activeDrag.startMinutes + deltaMinutes,
        GRID_START_HOUR * 60,
        GRID_END_HOUR * 60 - activeDrag.durationMinutes,
      ),
    );
    const record = getNimbusCalendarRecord(activeDrag.recordId);
    setDragState(null);
    setDragOffsetY(0);
    try {
      pointer.currentTarget.releasePointerCapture(pointer.pointerId);
    } catch {
      // Capture may already be released.
    }
    if (!moved || !record || nextStart === activeDrag.startMinutes) return;
    const draft = nimbusCalendarRecordToDraft(record, activeDrag.dateKey);
    save({
      ...draft,
      dateKey: activeDrag.dateKey,
      endTime: minutesToClock(nextStart + activeDrag.durationMinutes),
      startTime: minutesToClock(nextStart),
      weekday:
        record.recurrence === "weekly"
          ? (record.weekday ??
            new Date(`${activeDrag.dateKey}T12:00:00`).getDay())
          : new Date(`${activeDrag.dateKey}T12:00:00`).getDay(),
    });
    toast.push({
      title: "Event moved",
      detail: `${formatCalendarTitle(record.title)} · ${minutesToClock(nextStart)}`,
      tone: "success",
    });
  };

  const quickCreateIntent = useDashboardNavigationStore(
    (state) => state.quickCreateIntent,
  );
  const clearQuickCreate = useDashboardNavigationStore(
    (state) => state.clearQuickCreate,
  );

  useEffect(() => {
    if (quickCreateIntent !== "event") return;
    openCreate(today);
    clearQuickCreate();
  }, [clearQuickCreate, quickCreateIntent, today]);

  const openEditFromDetail = () => {
    if (panel.kind !== "detail") return;
    setFormError(null);
    setPanel({
      kind: "edit",
      draft: nimbusCalendarRecordToDraft(
        panel.record,
        toDateKey(new Date(panel.event.startsAt)),
      ),
    });
  };

  /** Feed events: save a Nimbus-owned copy (covers the ICS slot). Google itself stays read-only until OAuth. */
  const openEditFromFeed = () => {
    if (panel.kind !== "feed-detail") return;
    setFormError(null);
    setPanel({
      kind: "create",
      draft: draftFromConnectedFeedEvent(panel.event),
    });
    toast.push({
      title: "Editing in Nimbus",
      detail:
        "Changes save here and replace this slot on your schedule. Google Calendar isn’t updated until Google sign-in is connected.",
      tone: "success",
    });
  };

  const updateDraft = <K extends keyof NimbusCalendarDraft>(
    key: K,
    value: NimbusCalendarDraft[K],
  ) => {
    setPanel((current) => {
      if (current.kind !== "create" && current.kind !== "edit") return current;
      const nextDraft = { ...current.draft, [key]: value };
      if (key === "dateKey" && typeof value === "string") {
        nextDraft.weekday = new Date(`${value}T12:00:00`).getDay();
      }
      return {
        ...current,
        draft: nextDraft,
      };
    });
  };

  const submitForm = () => {
    if (panel.kind !== "create" && panel.kind !== "edit") return;
    const wasCreate = panel.kind === "create";
    try {
      const record = save(panel.draft);
      closePanel();
      toast.push({
        title: wasCreate ? "Event created" : "Event saved",
        detail: record.title,
        tone: "success",
      });
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not save the event.",
      );
    }
  };

  const deleteCurrent = () => {
    const record =
      panel.kind === "detail"
        ? panel.record
        : panel.kind === "edit" && panel.draft.id
          ? getNimbusCalendarRecord(panel.draft.id)
          : null;
    if (!record) return;

    if (
      settings.confirmEventDelete &&
      typeof window !== "undefined" &&
      !window.confirm(`Delete “${record.title}”?`)
    ) {
      return;
    }

    const snapshot = record;
    remove(snapshot.id);
    closePanel();
    toast.push({
      title: "Event deleted",
      detail: snapshot.title,
      tone: "danger",
      onUndo: () => {
        restore(snapshot);
        toast.push({
          title: "Event restored",
          detail: snapshot.title,
          tone: "success",
        });
      },
    });
  };

  const goToday = () => {
    setAnchor(today);
    setFocusedDateKey(todayKey);
  };

  const changeView = (next: string) => {
    const nextView = next as ScheduleView;
    setView(nextView);
    if (nextView === "week") {
      setAnchor(startOfWeekMonday(anchor));
    } else if (nextView === "month") {
      setAnchor(startOfMonth(anchor));
    } else {
      // Day / multi-day ranges start from today (not Monday leftover from Week).
      setAnchor(today);
      setFocusedDateKey(todayKey);
    }
  };

  const drawerOpen = panel.kind !== "closed";
  const drawerTitle =
    panel.kind === "create"
      ? "New event"
      : panel.kind === "edit"
        ? "Edit event"
        : panel.kind === "detail" || panel.kind === "feed-detail"
          ? formatCalendarTitle(panel.event.title)
          : "Calendar";

  const formDraft =
    panel.kind === "create" || panel.kind === "edit" ? panel.draft : null;

  const rangeLabel = formatSpanLabel(visibleDays, view, anchor);
  const monthAnchorMonth = startOfMonth(anchor).getMonth();
  const timedDays =
    view === "month" ? [] : daysWithEvents;

  return (
    <section
      aria-label="Calendar"
      className={styles.workspace}
      data-craft={craftPreview ? "flush" : undefined}
    >
      <div className={styles.workspaceReveal}>
        <AnimatePresence mode="wait">
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className={styles.board}
            data-card-style={settings.eventCardStyle}
            data-craft={craftPreview ? "flush" : undefined}
            data-enhanced={enhancedCraft ? "true" : undefined}
            data-view={view}
            ref={monthScrollRef}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            key={`${view}-${toDateKey(anchor)}`}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.16,
              ease: [0.2, 0, 0, 1],
            }}
          >
            <div className={styles.boardChrome}>
              <h2 className={styles.rangeHeading}>{rangeLabel}</h2>
              <div className={styles.toolbarRight}>
                <PillSelect
                  className={styles.viewSelect}
                  onChange={changeView}
                  options={viewOptions}
                  value={view}
                />
                {showSideAgenda ? (
                  <button
                    aria-expanded={agendaOpen}
                    aria-label={agendaOpen ? "Hide day agenda" : "Show day agenda"}
                    className={styles.todayButton}
                    onClick={() => setAgendaOpen((open) => !open)}
                    type="button"
                  >
                    {agendaOpen ? "Hide agenda" : "Agenda"}
                  </button>
                ) : null}
                <button
                  className={styles.todayButton}
                  onClick={goToday}
                  type="button"
                >
                  Today
                </button>
                <button
                  aria-label="Previous"
                  className={styles.navButton}
                  onClick={() =>
                    setAnchor((current) => shiftAnchor(current, view, -1))
                  }
                  type="button"
                >
                  ←
                </button>
                <button
                  aria-label="Next"
                  className={styles.navButton}
                  onClick={() =>
                    setAnchor((current) => shiftAnchor(current, view, 1))
                  }
                  type="button"
                >
                  →
                </button>
                <button
                  className={styles.primaryButton}
                  onClick={() => openCreate()}
                  type="button"
                >
                  + New event
                </button>
              </div>
            </div>

            {view === "month" ? (
              <div className={styles.monthGrid}>
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                  (label) => (
                    <div className={styles.monthWeekday} key={label}>
                      {label}
                    </div>
                  ),
                )}
                {daysWithEvents.map((day) => {
                  const inMonth = day.date.getMonth() === monthAnchorMonth;
                  const preview = day.events.slice(0, 3);
                  const overflow = day.events.length - preview.length;
                  return (
                    <div
                      className={styles.monthCell}
                      data-date-key={day.dateKey}
                      data-focus={
                        day.dateKey === focusedDateKey ? "true" : undefined
                      }
                      data-outside={inMonth ? undefined : "true"}
                      data-today={day.dateKey === todayKey}
                      key={day.dateKey}
                    >
                      <button
                        className={styles.monthDayButton}
                        onClick={() => {
                          setAnchor(day.date);
                          setFocusedDateKey(day.dateKey);
                          setView("day");
                        }}
                        type="button"
                      >
                        <span className={styles.monthDayNumber}>
                          {day.dayNumber}
                        </span>
                      </button>
                      <div className={styles.monthEventList}>
                        {preview.map((event) => {
                          const tone = resolveCalendarEventTone(event);
                          const start = new Date(event.startsAt);
                          return (
                            <button
                              className={styles.monthEvent}
                              data-tone={tone}
                              key={event.id}
                              onClick={() => openDetail(event)}
                              type="button"
                            >
                              <span
                                aria-hidden="true"
                                className={styles.monthEventDot}
                              />
                              <span className={styles.monthEventTime}>
                                {formatClock(start)}
                              </span>
                              <span className={styles.monthEventTitle}>
                                {formatCalendarTitle(event.title)}
                              </span>
                            </button>
                          );
                        })}
                        {overflow > 0 ? (
                          <button
                            className={styles.monthMore}
                            onClick={() => {
                              setAnchor(day.date);
                              setFocusedDateKey(day.dateKey);
                              setView("day");
                            }}
                            type="button"
                          >
                            +{overflow} more
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className={styles.plannerShell}
                data-agenda={
                  showSideAgenda
                    ? agendaOpen
                      ? "open"
                      : "collapsed"
                    : "off"
                }
              >
                <div className={styles.timedBoard}>
                  <div
                    className={styles.dayHeaderRow}
                    style={{
                      gridTemplateColumns: `3.5rem repeat(${timedDays.length}, minmax(0, 1fr))`,
                    }}
                  >
                    <div
                      className={styles.timeGutterSpacer}
                      aria-hidden="true"
                    />
                    {timedDays.map((day) => (
                      <button
                        className={styles.dayHead}
                        data-focus={
                          day.dateKey === agendaDateKey ? "true" : undefined
                        }
                        data-today={day.dateKey === todayKey}
                        key={day.dateKey}
                        onClick={() => setFocusedDateKey(day.dateKey)}
                        type="button"
                      >
                        {day.dateKey === todayKey ? (
                          <span className={styles.todayLabel}>Today</span>
                        ) : (
                          <span className={styles.dayWeekday}>
                            {day.weekday}
                          </span>
                        )}
                        <span className={styles.dayNumber}>
                          {day.dayNumber}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className={styles.timedScroll} ref={timedScrollRef}>
                    <div
                      className={styles.timedGrid}
                      style={{
                        gridTemplateColumns: `3.5rem repeat(${timedDays.length}, minmax(0, 1fr))`,
                        height: gridHeight,
                      }}
                    >
                      <div className={styles.timeGutter} aria-hidden="true">
                        {hourMarks.map((mark) =>
                          mark.hour === GRID_END_HOUR ? null : (
                            <span
                              className={styles.hourLabel}
                              key={mark.hour}
                              style={{ top: mark.top }}
                            >
                              {mark.label}
                            </span>
                          ),
                        )}
                      </div>

                      {timedDays.map((day) => (
                        <div
                          className={styles.dayLane}
                          data-focus={
                            day.dateKey === agendaDateKey ? "true" : undefined
                          }
                          data-today={day.dateKey === todayKey}
                          key={day.dateKey}
                          onDoubleClick={() => openCreate(day.date)}
                        >
                          {hourMarks.map((mark) =>
                            mark.hour === GRID_END_HOUR ? null : (
                              <div
                                className={styles.hourLine}
                                key={`${day.dateKey}-${mark.hour}`}
                                style={{ top: mark.top }}
                              />
                            ),
                          )}

                          {day.events.map((event, eventIndex) => {
                            const tone = resolveCalendarEventTone(event);
                            const start = new Date(event.startsAt);
                            const end = event.endsAt
                              ? new Date(event.endsAt)
                              : null;
                            const geometry = eventGeometry(event, pxPerHour);
                            const { height } = geometry;
                            const dragging =
                              dragState?.eventId === event.id;
                            const top = dragging
                              ? geometry.top + dragOffsetY
                              : geometry.top;
                            const micro = height < MICRO_EVENT_HEIGHT;
                            const compact =
                              !micro && height < COMPACT_EVENT_HEIGHT;
                            const dense =
                              view === "week" ||
                              (!craftPreview && view === "4days");
                            const timeLabel = end
                              ? `${formatClock(start)}–${formatClock(end)}`
                              : formatClock(start);
                            const showLocation =
                              settings.showEventLocations &&
                              Boolean(event.location) &&
                              !micro &&
                              (craftPreview
                                ? height >= 44
                                : !compact && !dense);
                            const canDrag =
                              enhancedCraft &&
                              !event.id.startsWith("gcal:") &&
                              !event.allDay;
                            return (
                              <motion.button
                                animate={{ opacity: 1, y: 0 }}
                                className={styles.eventCard}
                                data-active={
                                  event.id === activeOccurrenceId
                                }
                                data-compact={
                                  compact || micro ? "true" : undefined
                                }
                                data-dense={dense ? "true" : undefined}
                                data-dragging={
                                  dragging ? "true" : undefined
                                }
                                data-micro={micro ? "true" : undefined}
                                data-tone={tone}
                                initial={
                                  shouldReduceMotion
                                    ? false
                                    : { opacity: 0, y: 6 }
                                }
                                key={event.id}
                                onClick={() => {
                                  if (dragMovedRef.current) {
                                    dragMovedRef.current = false;
                                    return;
                                  }
                                  openDetail(event);
                                }}
                                onPointerCancel={
                                  canDrag ? finishEventDrag : undefined
                                }
                                onPointerDown={
                                  canDrag
                                    ? (pointer) =>
                                        beginEventDrag(
                                          event,
                                          day.dateKey,
                                          geometry,
                                          pointer,
                                        )
                                    : undefined
                                }
                                onPointerMove={
                                  canDrag ? onEventPointerMove : undefined
                                }
                                onPointerUp={
                                  canDrag ? finishEventDrag : undefined
                                }
                                style={{
                                  height,
                                  top,
                                  touchAction: canDrag ? "none" : undefined,
                                  zIndex: dragging ? 5 : undefined,
                                }}
                                title={`${formatCalendarTitle(event.title)} · ${timeLabel}`}
                                transition={{
                                  delay: shouldReduceMotion
                                    ? 0
                                    : Math.min(eventIndex * 0.02, 0.14),
                                  duration: 0.18,
                                }}
                                type="button"
                              >
                                <span
                                  aria-hidden="true"
                                  className={styles.eventDot}
                                  data-tone={tone}
                                />
                                <span className={styles.eventCopy}>
                                  <span className={styles.eventTitle}>
                                    {formatCalendarTitle(event.title)}
                                  </span>
                                  {micro ? null : (
                                    <span className={styles.eventTime}>
                                      {timeLabel}
                                    </span>
                                  )}
                                  {showLocation ? (
                                    <span className={styles.eventLocation}>
                                      {event.location}
                                    </span>
                                  ) : null}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {showSideAgenda ? (
                  <aside
                    aria-label="Day agenda"
                    className={styles.sideAgenda}
                    data-collapsed={agendaOpen ? undefined : "true"}
                  >
                    {agendaOpen ? (
                      <>
                        <div className={styles.sideAgendaChrome}>
                          <p className={styles.sideAgendaLabel}>
                            {agendaLabel}
                          </p>
                          <button
                            className={styles.sideAgendaAdd}
                            onClick={() => {
                              const day =
                                visibleDays.find(
                                  (entry) =>
                                    entry.dateKey === agendaDateKey,
                                )?.date ?? today;
                              openCreate(day);
                            }}
                            type="button"
                          >
                            + Add
                          </button>
                        </div>
                        {agendaEvents.length === 0 ? (
                          <p className={styles.sideAgendaEmpty}>
                            Nothing planned
                          </p>
                        ) : (
                          <ul className={styles.sideAgendaList}>
                            {agendaEvents.map((event) => {
                              const tone = resolveCalendarEventTone(event);
                              const start = new Date(event.startsAt);
                              const end = event.endsAt
                                ? new Date(event.endsAt)
                                : null;
                              const timeLabel = event.allDay
                                ? "All day"
                                : end
                                  ? `${formatClock(start)}–${formatClock(end)}`
                                  : formatClock(start);
                              return (
                                <li key={event.id}>
                                  <button
                                    className={styles.sideAgendaItem}
                                    data-active={
                                      event.id === activeOccurrenceId
                                    }
                                    data-tone={tone}
                                    onClick={() => {
                                      setFocusedDateKey(agendaDateKey);
                                      openDetail(event);
                                    }}
                                    type="button"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className={styles.sideAgendaDot}
                                      data-tone={tone}
                                    />
                                    <span className={styles.sideAgendaCopy}>
                                      <span
                                        className={styles.sideAgendaTitle}
                                      >
                                        {formatCalendarTitle(event.title)}
                                      </span>
                                      <span
                                        className={styles.sideAgendaTime}
                                      >
                                        {timeLabel}
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </>
                    ) : (
                      <button
                        aria-label="Expand day agenda"
                        className={styles.sideAgendaExpand}
                        onClick={() => setAgendaOpen(true)}
                        type="button"
                      >
                        Agenda
                      </button>
                    )}
                  </aside>
                ) : null}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <NimbusDrawer
        footer={
          panel.kind === "feed-detail" ? (
            <>
              <span />
              <button
                className={styles.ghostButton}
                onClick={closePanel}
                type="button"
              >
                Close
              </button>
              <button
                className={styles.ghostButton}
                onClick={() => {
                  const input = navigateInputForCalendarEvent(
                    panel.event,
                    workspace,
                  );
                  closePanel();
                  navigate(input);
                }}
                type="button"
              >
                Open{" "}
                {
                  calendarEventToneLabels[
                    resolveCalendarEventTone(panel.event)
                  ]
                }
              </button>
              <button
                className={styles.saveButton}
                onClick={openEditFromFeed}
                type="button"
              >
                Edit in Nimbus
              </button>
            </>
          ) : panel.kind === "detail" ? (
            <>
              <button
                className={styles.dangerText}
                onClick={deleteCurrent}
                type="button"
              >
                Delete
              </button>
              <button
                className={styles.ghostButton}
                onClick={closePanel}
                type="button"
              >
                Close
              </button>
              <button
                className={styles.ghostButton}
                onClick={() => {
                  const input = navigateInputForCalendarEvent(
                    panel.event,
                    workspace,
                  );
                  closePanel();
                  navigate(input);
                }}
                type="button"
              >
                Open{" "}
                {
                  calendarEventToneLabels[
                    resolveCalendarEventTone(panel.event)
                  ]
                }
              </button>
              <button
                className={styles.saveButton}
                onClick={openEditFromDetail}
                type="button"
              >
                Edit
              </button>
            </>
          ) : panel.kind === "create" || panel.kind === "edit" ? (
            <>
              {panel.kind === "edit" ? (
                <button
                  className={styles.dangerText}
                  onClick={deleteCurrent}
                  type="button"
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
              <button
                className={styles.ghostButton}
                onClick={closePanel}
                type="button"
              >
                Cancel
              </button>
              <button
                className={styles.saveButton}
                onClick={submitForm}
                type="button"
              >
                {panel.kind === "create" ? "Create" : "Save"}
              </button>
            </>
          ) : null
        }
        isOpen={drawerOpen}
        onClose={closePanel}
        title={drawerTitle}
        width="md"
      >
        {panel.kind === "detail" || panel.kind === "feed-detail" ? (
          <div className={styles.detailStack}>
            <span className={styles.toneChip}>
              {calendarEventToneLabels[resolveCalendarEventTone(panel.event)]}
            </span>
            <p className={styles.detailMeta}>
              <strong>{formatEventWhen(panel.event)}</strong>
              {panel.event.location ? (
                <span>{panel.event.location}</span>
              ) : null}
              {panel.kind === "detail" ? (
                <span>
                  {panel.record.recurrence === "weekly"
                    ? "Repeats every week"
                    : "One-time event"}
                </span>
              ) : (
                <span>
                  From connected calendar · edit saves a Nimbus copy (Google
                  stays unchanged until OAuth)
                </span>
              )}
            </p>
          </div>
        ) : null}

        {formDraft ? (
          <div className={styles.form}>
            <label className={styles.field}>
              <span>Title</span>
              <input
                data-autofocus="true"
                onChange={(event) => updateDraft("title", event.target.value)}
                value={formDraft.title}
              />
            </label>

            <div className={styles.fieldRow}>
              <NimbusTimePopover
                label="Start"
                onChange={(time) => updateDraft("startTime", time)}
                value={formDraft.startTime}
              />
              <NimbusTimePopover
                label="End"
                onChange={(time) => updateDraft("endTime", time)}
                value={formDraft.endTime}
              />
            </div>

            <label className={styles.field}>
              <span>Location</span>
              <input
                onChange={(event) =>
                  updateDraft("location", event.target.value)
                }
                value={formDraft.location}
              />
            </label>

            <div className={styles.fieldRow}>
              <PillSelect
                label="Category"
                onChange={(value) =>
                  updateDraft("tone", value as CalendarEventTone)
                }
                options={toneOptions}
                value={formDraft.tone}
              />
              <PillSelect
                label="Repeats"
                onChange={(value) =>
                  updateDraft(
                    "recurrence",
                    value as NimbusCalendarRecurrence,
                  )
                }
                options={[...recurrenceOptions]}
                value={formDraft.recurrence}
              />
            </div>

            <NimbusDatePopover
              label="Date"
              onChange={(dateKey) => updateDraft("dateKey", dateKey)}
              value={formDraft.dateKey}
            />

            {formDraft.recurrence === "weekly" ? (
              <PillSelect
                label="Weekday"
                onChange={(value) => updateDraft("weekday", Number(value))}
                options={[...weekdayOptions]}
                value={String(formDraft.weekday)}
              />
            ) : null}

            {formError ? (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            ) : null}
          </div>
        ) : null}
      </NimbusDrawer>
    </section>
  );
}
