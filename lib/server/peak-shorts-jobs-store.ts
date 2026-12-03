import { neon } from "@neondatabase/serverless";

export type PeakShortsJobKind = "hunt_render_publish";

export type PeakShortsJobStatus =
  | "queued"
  | "running"
  | "done"
  | "failed"
  | "cancelled";

export type PeakShortsJob = Readonly<{
  createdAt: string;
  error: string | null;
  id: string;
  kind: PeakShortsJobKind;
  publishAt: string;
  slotLocal: string;
  status: PeakShortsJobStatus;
  titleHint: string | null;
  updatedAt: string;
}>;

export type PeakShortsProductionState = Readonly<{
  lastCronAt: string | null;
  lastRunDetail: string | null;
  paused: boolean;
  updatedAt: string | null;
}>;

type JobRow = Readonly<{
  created_at: string;
  error: string | null;
  id: string;
  kind: string;
  publish_at: string;
  slot_local: string;
  status: string;
  title_hint: string | null;
  updated_at: string;
}>;

type StateRow = Readonly<{
  last_cron_at: string | null;
  last_run_detail: string | null;
  paused: boolean;
  updated_at: string | null;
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
      CREATE TABLE IF NOT EXISTS peak_shorts_jobs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        slot_local TEXT NOT NULL,
        publish_at TIMESTAMPTZ NOT NULL,
        title_hint TEXT,
        error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS peak_shorts_production_state (
        id TEXT PRIMARY KEY DEFAULT 'default',
        paused BOOLEAN NOT NULL DEFAULT FALSE,
        last_cron_at TIMESTAMPTZ,
        last_run_detail TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      INSERT INTO peak_shorts_production_state (id, paused)
      VALUES ('default', FALSE)
      ON CONFLICT (id) DO NOTHING
    `;
  })();
  return schemaPromise;
}

export function isPeakShortsJobsStoreConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function mapJob(row: JobRow): PeakShortsJob {
  return {
    createdAt: row.created_at,
    error: row.error,
    id: row.id,
    kind: "hunt_render_publish",
    publishAt: row.publish_at,
    slotLocal: row.slot_local,
    status: row.status as PeakShortsJobStatus,
    titleHint: row.title_hint,
    updatedAt: row.updated_at,
  };
}

export async function getPeakShortsProductionState(): Promise<PeakShortsProductionState> {
  if (!isPeakShortsJobsStoreConfigured()) {
    return {
      lastCronAt: null,
      lastRunDetail: null,
      paused: false,
      updatedAt: null,
    };
  }
  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      paused,
      last_cron_at::text AS last_cron_at,
      last_run_detail,
      updated_at::text AS updated_at
    FROM peak_shorts_production_state
    WHERE id = 'default'
    LIMIT 1
  `) as unknown as StateRow[];
  const row = rows[0];
  return {
    lastCronAt: row?.last_cron_at ?? null,
    lastRunDetail: row?.last_run_detail ?? null,
    paused: Boolean(row?.paused),
    updatedAt: row?.updated_at ?? null,
  };
}

export async function setPeakShortsProductionPaused(paused: boolean) {
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    UPDATE peak_shorts_production_state
    SET paused = ${paused}, updated_at = NOW()
    WHERE id = 'default'
  `;
  return getPeakShortsProductionState();
}

export async function touchPeakShortsCron(detail: string) {
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    UPDATE peak_shorts_production_state
    SET
      last_cron_at = NOW(),
      last_run_detail = ${detail},
      updated_at = NOW()
    WHERE id = 'default'
  `;
}

export async function enqueuePeakShortsJobs(
  jobs: readonly Readonly<{
    id: string;
    publishAt: string;
    slotLocal: string;
    titleHint?: string | null;
  }>[],
) {
  await ensureSchema();
  const sql = getDatabase();
  let inserted = 0;
  for (const job of jobs) {
    const result = (await sql`
      INSERT INTO peak_shorts_jobs (
        id, kind, status, slot_local, publish_at, title_hint, created_at, updated_at
      )
      VALUES (
        ${job.id},
        'hunt_render_publish',
        'queued',
        ${job.slotLocal},
        ${job.publishAt},
        ${job.titleHint ?? null},
        NOW(),
        NOW()
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `) as unknown as { id: string }[];
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

export async function listPeakShortsJobs(limit = 40): Promise<PeakShortsJob[]> {
  if (!isPeakShortsJobsStoreConfigured()) return [];
  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id,
      kind,
      status,
      slot_local,
      publish_at::text AS publish_at,
      title_hint,
      error,
      created_at::text AS created_at,
      updated_at::text AS updated_at
    FROM peak_shorts_jobs
    ORDER BY publish_at ASC
    LIMIT ${limit}
  `) as unknown as JobRow[];
  return rows.map(mapJob);
}

export async function claimNextPeakShortsJob(): Promise<PeakShortsJob | null> {
  await ensureSchema();
  const state = await getPeakShortsProductionState();
  if (state.paused) return null;
  const sql = getDatabase();
  const queued = (await sql`
    SELECT
      id,
      kind,
      status,
      slot_local,
      publish_at::text AS publish_at,
      title_hint,
      error,
      created_at::text AS created_at,
      updated_at::text AS updated_at
    FROM peak_shorts_jobs
    WHERE status = 'queued'
    ORDER BY publish_at ASC
    LIMIT 1
  `) as unknown as JobRow[];
  const next = queued[0];
  if (!next) return null;
  const claimed = (await sql`
    UPDATE peak_shorts_jobs
    SET status = 'running', updated_at = NOW()
    WHERE id = ${next.id} AND status = 'queued'
    RETURNING
      id,
      kind,
      status,
      slot_local,
      publish_at::text AS publish_at,
      title_hint,
      error,
      created_at::text AS created_at,
      updated_at::text AS updated_at
  `) as unknown as JobRow[];
  return claimed[0] ? mapJob(claimed[0]) : null;
}

export async function completePeakShortsJob(
  id: string,
  input: { error?: string | null; status: "done" | "failed" | "cancelled" },
) {
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    UPDATE peak_shorts_jobs
    SET
      status = ${input.status},
      error = ${input.error ?? null},
      updated_at = NOW()
    WHERE id = ${id}
  `;
}

export async function cancelPeakShortsJob(id: string) {
  await completePeakShortsJob(id, { status: "cancelled", error: "Cancelled from desk." });
}
