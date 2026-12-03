import { neon } from "@neondatabase/serverless";

type CalendarFeedRow = Readonly<{
  ics_url: string;
}>;

let databaseClient: ReturnType<typeof neon> | null = null;
let schemaPromise: Promise<void> | null = null;

function getDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Nimbus cloud storage is not configured.");
  }

  databaseClient ??= neon(databaseUrl);
  return databaseClient;
}

function ensureSchema() {
  schemaPromise ??= (async () => {
    const sql = getDatabase();
    await sql`
      CREATE TABLE IF NOT EXISTS mission_calendar_feeds (
        owner_id TEXT PRIMARY KEY,
        ics_url TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  })();

  return schemaPromise;
}

export function isCalendarFeedStoreConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function getEnvCalendarIcsUrl() {
  const value = process.env.MISSION_CONTROL_CALENDAR_ICS_URL?.trim();
  return value || null;
}

export async function getStoredCalendarIcsUrl(ownerId: string) {
  // Per-owner only. Never hand the env ICS URL to arbitrary accounts —
  // that leaked one user’s timetable into every session that hit this path.
  if (!isCalendarFeedStoreConfigured()) {
    return null;
  }

  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT ics_url
    FROM mission_calendar_feeds
    WHERE owner_id = ${ownerId}
    LIMIT 1
  `) as unknown as CalendarFeedRow[];

  return rows[0]?.ics_url ?? null;
}

export async function deleteStoredCalendarIcsUrl(ownerId: string) {
  if (!isCalendarFeedStoreConfigured()) return;
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    DELETE FROM mission_calendar_feeds
    WHERE owner_id = ${ownerId}
  `;
}

export function isValidGoogleCalendarIcsUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return false;
    if (url.hostname !== "calendar.google.com") return false;
    return /\/calendar\/ical\/[^/]+\/private-[^/]+\/basic\.ics$/i.test(
      url.pathname,
    );
  } catch {
    return false;
  }
}

/** Google secret iCal, Apple iCloud public/subscribe, or generic https .ics feed. */
export function isValidCalendarSubscribeUrl(value: string) {
  const normalized = value.trim();
  if (isValidGoogleCalendarIcsUrl(normalized)) return true;
  try {
    const url = new URL(normalized);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    const path = url.pathname.toLowerCase();
    if (host === "calendars.icloud.com" || host.endsWith(".icloud.com")) {
      return true;
    }
    if (path.endsWith(".ics") || path.includes("/ical/") || path.includes("/calendar/")) {
      return true;
    }
    return url.searchParams.has("cid") || host.includes("calendar");
  } catch {
    return false;
  }
}

export async function saveCalendarIcsUrl(ownerId: string, icsUrl: string) {
  const normalized = icsUrl.trim();
  if (!isValidCalendarSubscribeUrl(normalized)) {
    throw new Error(
      "Paste a Google secret iCal URL or an Apple/public calendar subscribe link (https…).",
    );
  }

  await ensureSchema();
  const sql = getDatabase();
  await sql`
    INSERT INTO mission_calendar_feeds (owner_id, ics_url, updated_at)
    VALUES (${ownerId}, ${normalized}, NOW())
    ON CONFLICT (owner_id)
    DO UPDATE SET ics_url = EXCLUDED.ics_url, updated_at = NOW()
  `;

  return normalized;
}
