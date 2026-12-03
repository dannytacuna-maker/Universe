import { neon } from "@neondatabase/serverless";

import {
  buildQueueSnapshotFromRaw,
  loadPeakShortsSeedQueue,
  type PeakShortsQueueSnapshot,
  type PeakShortsRawQueueItem,
} from "@/lib/server/peak-shorts-queue";

type QueueRow = Readonly<{
  channel: string | null;
  items_json: string;
  schedule_slots_json: string;
  synced_at: string;
  timezone: string | null;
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
      CREATE TABLE IF NOT EXISTS peak_shorts_upload_queue (
        id TEXT PRIMARY KEY DEFAULT 'default',
        channel TEXT,
        timezone TEXT,
        schedule_slots_json TEXT NOT NULL DEFAULT '[]',
        items_json TEXT NOT NULL DEFAULT '[]',
        synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  })();
  return schemaPromise;
}

export function isPeakShortsQueueStoreConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function parseItems(raw: string): PeakShortsRawQueueItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as PeakShortsRawQueueItem[];
  } catch {
    return [];
  }
}

function parseSlots(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export async function getStoredPeakShortsQueue(): Promise<PeakShortsQueueSnapshot> {
  if (!isPeakShortsQueueStoreConfigured()) {
    return loadPeakShortsSeedQueue();
  }
  try {
    await ensureSchema();
    const sql = getDatabase();
    const rows = (await sql`
      SELECT
        channel,
        timezone,
        schedule_slots_json,
        items_json,
        synced_at::text AS synced_at
      FROM peak_shorts_upload_queue
      WHERE id = 'default'
      LIMIT 1
    `) as unknown as QueueRow[];
    const row = rows[0];
    if (!row) return loadPeakShortsSeedQueue();
    return buildQueueSnapshotFromRaw({
      channel: row.channel ?? undefined,
      items: parseItems(row.items_json),
      scheduleSlots: parseSlots(row.schedule_slots_json),
      source: "neon",
      syncedAt: row.synced_at,
      timezone: row.timezone ?? undefined,
    });
  } catch {
    return loadPeakShortsSeedQueue();
  }
}

export async function savePeakShortsQueue(input: {
  channel?: string;
  items: readonly PeakShortsRawQueueItem[];
  scheduleSlots?: readonly string[];
  timezone?: string;
}): Promise<PeakShortsQueueSnapshot> {
  if (!isPeakShortsQueueStoreConfigured()) {
    throw new Error("Nimbus cloud storage is not configured.");
  }
  await ensureSchema();
  const sql = getDatabase();
  const slots = input.scheduleSlots ?? [
    "11:00",
    "13:00",
    "16:00",
    "18:00",
    "21:00",
  ];
  await sql`
    INSERT INTO peak_shorts_upload_queue (
      id,
      channel,
      timezone,
      schedule_slots_json,
      items_json,
      synced_at
    )
    VALUES (
      'default',
      ${input.channel ?? "@PeakShortsRanked"},
      ${input.timezone ?? "Europe/Madrid"},
      ${JSON.stringify(slots)},
      ${JSON.stringify(input.items)},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      channel = EXCLUDED.channel,
      timezone = EXCLUDED.timezone,
      schedule_slots_json = EXCLUDED.schedule_slots_json,
      items_json = EXCLUDED.items_json,
      synced_at = NOW()
  `;
  return getStoredPeakShortsQueue();
}
