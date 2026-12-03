import {
  deleteStoredCalendarIcsUrl,
  getStoredCalendarIcsUrl,
  isCalendarFeedStoreConfigured,
  saveCalendarIcsUrl,
} from "@/lib/server/calendar-feed-store";
import { fetchIcsCalendarSchedule } from "@/lib/server/calendar-ics";
import {
  getMissionAuthorization,
  isMissionAuthConfigured,
  isSameOriginRequest,
} from "@/lib/server/mission-auth";

export const runtime = "nodejs";

function jsonSchedule(
  body: Readonly<{
    detail: string | null;
    events?: readonly unknown[];
    status: "ok" | "needs_calendar_access" | "unavailable";
  }>,
  status = 200,
) {
  return Response.json(
    {
      detail: body.detail,
      events: body.events ?? [],
      status: body.status,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
      status,
    },
  );
}

function readWindowDays(request: Request) {
  const url = new URL(request.url);
  const lookbackRaw = Number(url.searchParams.get("lookbackDays"));
  const dayCountRaw = Number(url.searchParams.get("dayCount"));
  const lookbackDays = Number.isFinite(lookbackRaw)
    ? Math.min(31, Math.max(0, Math.floor(lookbackRaw)))
    : 14;
  const dayCount = Number.isFinite(dayCountRaw)
    ? Math.min(62, Math.max(7, Math.floor(dayCountRaw)))
    : 35;
  return { dayCount, lookbackDays };
}

export async function GET(request: Request) {
  try {
    if (!isMissionAuthConfigured()) {
      return jsonSchedule(
        {
          detail: "Nimbus auth is not configured.",
          status: "unavailable",
        },
        503,
      );
    }

    const authorization = await getMissionAuthorization();
    if (authorization.owner === null) {
      return jsonSchedule(
        {
          detail: authorization.authenticated
            ? "This account cannot access schedule data."
            : "Sign in to load your schedule.",
          status: "unavailable",
        },
        authorization.authenticated ? 403 : 401,
      );
    }

    const icsUrl = await getStoredCalendarIcsUrl(authorization.owner.id);
    if (!icsUrl) {
      return jsonSchedule({
        detail:
          "Paste your Google Calendar secret iCal URL once. Calendar → Settings → Integrate calendar → Secret address in iCal format.",
        status: "needs_calendar_access",
      });
    }

    const window = readWindowDays(request);
    return jsonSchedule(await fetchIcsCalendarSchedule(icsUrl, window));
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Could not load schedule.";
    return jsonSchedule(
      {
        detail,
        status: "unavailable",
      },
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!isMissionAuthConfigured()) {
      return jsonSchedule(
        {
          detail: "Nimbus auth is not configured.",
          status: "unavailable",
        },
        503,
      );
    }

    if (!isSameOriginRequest(request)) {
      return jsonSchedule(
        {
          detail: "Cross-origin calendar updates are blocked.",
          status: "unavailable",
        },
        403,
      );
    }

    const authorization = await getMissionAuthorization();
    if (authorization.owner === null) {
      return jsonSchedule(
        {
          detail: "Sign in to connect your calendar feed.",
          status: "unavailable",
        },
        401,
      );
    }

    if (!isCalendarFeedStoreConfigured()) {
      return jsonSchedule(
        {
          detail:
            "Cloud storage is not configured. Set MISSION_CONTROL_CALENDAR_ICS_URL instead.",
          status: "unavailable",
        },
        503,
      );
    }

    const body = (await request.json()) as { icsUrl?: unknown };
    const icsUrl = typeof body.icsUrl === "string" ? body.icsUrl : "";
    const saved = await saveCalendarIcsUrl(authorization.owner.id, icsUrl);
    const schedule = await fetchIcsCalendarSchedule(saved);
    return jsonSchedule(schedule);
  } catch (error) {
    return jsonSchedule(
      {
        detail:
          error instanceof Error
            ? error.message
            : "Could not save calendar feed.",
        status: "unavailable",
      },
      400,
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!isMissionAuthConfigured()) {
      return jsonSchedule(
        {
          detail: "Nimbus auth is not configured.",
          status: "unavailable",
        },
        503,
      );
    }

    if (!isSameOriginRequest(request)) {
      return jsonSchedule(
        {
          detail: "Cross-origin calendar updates are blocked.",
          status: "unavailable",
        },
        403,
      );
    }

    const authorization = await getMissionAuthorization();
    if (authorization.owner === null) {
      return jsonSchedule(
        {
          detail: "Sign in to disconnect your calendar feed.",
          status: "unavailable",
        },
        401,
      );
    }

    if (!isCalendarFeedStoreConfigured()) {
      return jsonSchedule(
        {
          detail: "Cloud storage is not configured.",
          status: "unavailable",
        },
        503,
      );
    }

    await deleteStoredCalendarIcsUrl(authorization.owner.id);
    return jsonSchedule({
      detail: "Calendar disconnected. Connect again anytime from Settings.",
      status: "needs_calendar_access",
    });
  } catch (error) {
    return jsonSchedule(
      {
        detail:
          error instanceof Error
            ? error.message
            : "Could not disconnect calendar feed.",
        status: "unavailable",
      },
      400,
    );
  }
}
