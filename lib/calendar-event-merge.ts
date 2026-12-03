import { toDateKey, type CalendarScheduleEvent } from "@/lib/calendar-schedule";
import { resolveRecordIdFromOccurrenceId } from "@/lib/nimbus-calendar";

/** Local wall-clock slot — merge feed + Nimbus without double-booking. */
export function localCalendarSlotKey(event: CalendarScheduleEvent) {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return event.startsAt;
  const hours = String(start.getHours()).padStart(2, "0");
  const minutes = String(start.getMinutes()).padStart(2, "0");
  return `${toDateKey(start)}T${hours}:${minutes}`;
}

export function isSeedCalendarOccurrenceId(occurrenceId: string) {
  const recordId = resolveRecordIdFromOccurrenceId(occurrenceId);
  return recordId.startsWith("seed-") || recordId.startsWith("demo-");
}

/**
 * When a connected feed is live, drop invented seeds and prefer feed events.
 * Custom/local events the user created stay.
 */
export function mergeLocalAndFeedCalendarEvents(
  local: readonly CalendarScheduleEvent[],
  feedEvents: readonly CalendarScheduleEvent[],
  feedConnected: boolean,
): CalendarScheduleEvent[] {
  if (!feedConnected) return [...local];

  const localKept = local.filter(
    (event) => !isSeedCalendarOccurrenceId(event.id),
  );
  const seen = new Set(localKept.map(localCalendarSlotKey));
  const extras = feedEvents.filter((event) => {
    const key = localCalendarSlotKey(event);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return [...localKept, ...extras].sort(
    (left, right) =>
      new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
  );
}
