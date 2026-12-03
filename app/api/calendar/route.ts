import type { NimbusCalendarRecord } from "@/lib/nimbus-calendar";
import {
  getMissionAuthorization,
  isSameOriginRequest,
} from "@/lib/server/mission-auth";
import {
  getUserCalendar,
  saveUserCalendar,
} from "@/lib/server/nimbus-auth-database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const calendarTones = new Set([
  "french",
  "jiujitsu",
  "neutral",
  "reading",
  "strength",
  "university",
]);

function isCalendarRecord(value: unknown): value is NimbusCalendarRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<NimbusCalendarRecord>;
  if (typeof record.id !== "string" || record.id.length === 0) return false;
  if (typeof record.title !== "string") return false;
  if (typeof record.startTime !== "string") return false;
  if (typeof record.endTime !== "string") return false;
  if (typeof record.updatedAt !== "string") return false;
  if (record.recurrence !== "once" && record.recurrence !== "weekly") {
    return false;
  }
  if (record.source !== "custom" && record.source !== "seed") return false;
  if (typeof record.tone !== "string" || !calendarTones.has(record.tone)) {
    return false;
  }
  if (record.location !== null && typeof record.location !== "string") {
    return false;
  }
  if (record.dateKey !== null && typeof record.dateKey !== "string") {
    return false;
  }
  if (
    record.weekday !== null &&
    (typeof record.weekday !== "number" ||
      !Number.isInteger(record.weekday) ||
      record.weekday < 0 ||
      record.weekday > 6)
  ) {
    return false;
  }
  return true;
}

function isCalendarStore(value: unknown): value is {
  deletedIds: string[];
  records: NimbusCalendarRecord[];
  removedSeedIds: string[];
  version: 2;
} {
  if (typeof value !== "object" || value === null) return false;
  const store = value as {
    deletedIds?: unknown;
    records?: unknown;
    removedSeedIds?: unknown;
    version?: unknown;
  };
  if (store.version !== 2) return false;
  if (!Array.isArray(store.records) || !store.records.every(isCalendarRecord)) {
    return false;
  }
  if (
    !Array.isArray(store.removedSeedIds) ||
    !store.removedSeedIds.every((id) => typeof id === "string")
  ) {
    return false;
  }
  if (
    store.deletedIds !== undefined &&
    (!Array.isArray(store.deletedIds) ||
      !store.deletedIds.every((id) => typeof id === "string"))
  ) {
    return false;
  }
  return true;
}

export async function GET() {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const calendar = await getUserCalendar(authorization.owner.id);
  return Response.json({ calendar });
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const calendar =
    typeof body === "object" &&
    body !== null &&
    "calendar" in body
      ? (body as { calendar: unknown }).calendar
      : null;

  if (!isCalendarStore(calendar)) {
    return Response.json({ error: "Invalid calendar payload." }, { status: 400 });
  }

  await saveUserCalendar(authorization.owner.id, calendar);
  return Response.json({ ok: true });
}
