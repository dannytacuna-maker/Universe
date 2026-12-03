"use client";

import { useEffect, useState } from "react";

import {
  resolveCalendarEventTone,
  type CalendarScheduleEvent,
  type CalendarSchedulePayload,
} from "@/lib/calendar-schedule";
import { formatCalendarTitle } from "@/lib/nimbus-calendar";

/**
 * Loads this signed-in owner's connected calendar feed (ICS).
 * Per-account only — never shared across users.
 */
export function useConnectedCalendarFeed(enabled = true) {
  const [feedEvents, setFeedEvents] = useState<
    readonly CalendarScheduleEvent[]
  >([]);
  const [feedConnected, setFeedConnected] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setFeedConnected(false);
      setFeedEvents([]);
      return;
    }

    let cancelled = false;
    void fetch("/api/calendar/schedule?lookbackDays=14&dayCount=42", {
      credentials: "same-origin",
    })
      .then(async (response) => {
        const payload = (await response.json()) as CalendarSchedulePayload;
        if (cancelled) return;
        if (payload.status !== "ok") {
          setFeedConnected(false);
          setFeedEvents([]);
          return;
        }
        setFeedConnected(true);
        setFeedEvents(
          payload.events.map((event) => ({
            ...event,
            id: event.id.startsWith("gcal:") ? event.id : `gcal:${event.id}`,
            title: formatCalendarTitle(event.title),
            tone: resolveCalendarEventTone(event),
          })),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setFeedConnected(false);
          setFeedEvents([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { feedConnected, feedEvents };
}
