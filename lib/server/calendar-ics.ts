import ical, {
  expandRecurringEvent,
  type EventInstance,
  type VEvent,
} from "node-ical";

import type {
  CalendarScheduleEvent,
  CalendarSchedulePayload,
} from "@/lib/calendar-schedule";

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function asDate(value: Date | string | undefined | null) {
  if (value === undefined || value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function textValue(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (value && typeof value === "object" && "val" in value) {
    return textValue((value as { val: unknown }).val);
  }
  return null;
}

function isCancelledStatus(status: unknown) {
  return String(status ?? "").toUpperCase() === "CANCELLED";
}

function isAllDayEvent(start: Date, end: Date | null, dateType?: string) {
  if (dateType === "date") return true;

  const startLooksDateOnly =
    start.getUTCHours() === 0 &&
    start.getUTCMinutes() === 0 &&
    start.getUTCSeconds() === 0;
  if (!startLooksDateOnly) return false;
  if (end === null) return true;
  return (
    end.getUTCHours() === 0 &&
    end.getUTCMinutes() === 0 &&
    end.getUTCSeconds() === 0
  );
}

function overlapsWindow(
  start: Date,
  end: Date | null,
  rangeStart: Date,
  rangeEnd: Date,
) {
  const eventEnd = end ?? start;
  return eventEnd >= rangeStart && start < rangeEnd;
}

function pushInstance(
  events: CalendarScheduleEvent[],
  input: Readonly<{
    allDay: boolean;
    end: Date | null;
    htmlLink: string | null;
    id: string;
    location: string | null;
    start: Date;
    title: string;
  }>,
) {
  events.push({
    allDay: input.allDay,
    endsAt: input.end?.toISOString() ?? null,
    htmlLink: input.htmlLink,
    id: input.id,
    location: input.location,
    startsAt: input.start.toISOString(),
    title: input.title,
  });
}

function instanceFromExpansion(
  base: VEvent,
  instance: EventInstance,
  uid: string,
): CalendarScheduleEvent | null {
  const source = instance.event ?? base;
  if (isCancelledStatus(source.status)) return null;
  const start = asDate(instance.start);
  if (start === null) return null;
  const end = asDate(instance.end);
  const title =
    textValue(instance.summary) ??
    textValue(source.summary) ??
    textValue(base.summary) ??
    "Untitled event";
  const location =
    textValue(source.location) ?? textValue(base.location) ?? null;
  const htmlLink =
    typeof source.url === "string"
      ? source.url
      : typeof base.url === "string"
        ? base.url
        : null;
  const allDay =
    instance.isFullDay ||
    isAllDayEvent(start, end, source.datetype ?? base.datetype);

  return {
    allDay,
    endsAt: end?.toISOString() ?? null,
    htmlLink,
    id: `${uid}-${start.toISOString()}`,
    location,
    startsAt: start.toISOString(),
    title,
  };
}

export async function fetchIcsCalendarSchedule(
  icsUrl: string,
  options: Readonly<{
    dayCount?: number;
    lookbackDays?: number;
    now?: Date;
  }> = {},
): Promise<CalendarSchedulePayload> {
  const dayCount = options.dayCount ?? 21;
  const lookbackDays = options.lookbackDays ?? 7;
  const now = options.now ?? new Date();
  const rangeStart = addDays(now, -lookbackDays);
  const rangeEnd = addDays(now, dayCount);

  let data: Awaited<ReturnType<typeof ical.async.fromURL>>;
  try {
    data = await ical.async.fromURL(icsUrl);
  } catch (error) {
    return {
      detail:
        error instanceof Error
          ? error.message
          : "Could not load the calendar feed.",
      events: [],
      status: "unavailable",
    };
  }

  const events: CalendarScheduleEvent[] = [];

  for (const item of Object.values(data)) {
    if (!item || typeof item !== "object") continue;
    if (!("type" in item) || item.type !== "VEVENT") continue;

    const vevent = item as VEvent;
    // Overrides are applied via expandRecurringEvent — skip standalone copies.
    if (vevent.recurrenceid) continue;
    if (isCancelledStatus(vevent.status)) continue;

    const baseStart = asDate(vevent.start);
    if (baseStart === null) continue;

    const title = textValue(vevent.summary) ?? "Untitled event";
    const location = textValue(vevent.location);
    const htmlLink = typeof vevent.url === "string" ? vevent.url : null;
    const uid =
      typeof vevent.uid === "string" && vevent.uid.trim()
        ? vevent.uid.trim()
        : `${baseStart.toISOString()}-${title}`;

    if (vevent.rrule) {
      try {
        const instances = expandRecurringEvent(vevent, {
          excludeExdates: true,
          from: rangeStart,
          includeOverrides: true,
          to: rangeEnd,
        });
        for (const instance of instances) {
          const mapped = instanceFromExpansion(vevent, instance, uid);
          if (mapped) events.push(mapped);
        }
      } catch {
        // Fall through to single-instance push if expansion fails.
        const baseEnd = asDate(vevent.end);
        if (!overlapsWindow(baseStart, baseEnd, rangeStart, rangeEnd)) {
          continue;
        }
        pushInstance(events, {
          allDay: isAllDayEvent(baseStart, baseEnd, vevent.datetype),
          end: baseEnd,
          htmlLink,
          id: uid,
          location,
          start: baseStart,
          title,
        });
      }
      continue;
    }

    const baseEnd = asDate(vevent.end);
    if (!overlapsWindow(baseStart, baseEnd, rangeStart, rangeEnd)) continue;

    pushInstance(events, {
      allDay: isAllDayEvent(baseStart, baseEnd, vevent.datetype),
      end: baseEnd,
      htmlLink,
      id: uid,
      location,
      start: baseStart,
      title,
    });
  }

  events.sort(
    (left, right) =>
      new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
  );

  return {
    detail: null,
    events: events.slice(0, 400),
    status: "ok",
  };
}
