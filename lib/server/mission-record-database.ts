import { neon } from "@neondatabase/serverless";

import type {
  MissionRecordMutation,
  MissionRecordStoreName,
} from "@/lib/mission-record-collections";

type MissionRecordRow = Readonly<{
  collection: string;
  data: unknown;
  record_id: string;
}>;

type MissionOwnerMigrationRow = Readonly<{
  target_owner_id: string;
}>;

let databaseClient: ReturnType<typeof neon> | null = null;
let schemaPromise: Promise<void> | null = null;

function getMissionDatabase() {
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error("Nimbus cloud storage is not configured.");
  }

  databaseClient ??= neon(databaseUrl);
  return databaseClient;
}

export function isMissionDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function ensureMissionRecordSchema() {
  schemaPromise ??= (async () => {
    const sql = getMissionDatabase();

    await sql`
      CREATE TABLE IF NOT EXISTS mission_record_mutations (
        owner_id TEXT NOT NULL,
        client_mutation_id TEXT NOT NULL,
        accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (owner_id, client_mutation_id)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS mission_records (
        owner_id TEXT NOT NULL,
        collection TEXT NOT NULL,
        record_id TEXT NOT NULL,
        data JSONB,
        source_updated_at TIMESTAMPTZ NOT NULL,
        server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at TIMESTAMPTZ,
        PRIMARY KEY (owner_id, collection, record_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mission_records_owner_updated_index
      ON mission_records (owner_id, server_updated_at DESC)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS mission_owner_migrations (
        source_owner_id TEXT NOT NULL,
        target_owner_id TEXT NOT NULL,
        migrated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (source_owner_id, target_owner_id)
      )
    `;
  })();

  return schemaPromise;
}

/** Undo mistaken copies of legacy "daniel" data onto member accounts. */
export async function purgeNonAdminLegacyMigrations(adminOwnerId: string) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();

  const mistaken = (await sql`
    SELECT target_owner_id
    FROM mission_owner_migrations
    WHERE source_owner_id = 'daniel'
      AND target_owner_id <> ${adminOwnerId}
  `) as unknown as MissionOwnerMigrationRow[];

  for (const row of mistaken) {
    await clearMistakenLegacyCopyForOwner(row.target_owner_id);
  }
}

export async function clearMistakenLegacyCopyForOwner(ownerId: string) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();

  const mistaken = (await sql`
    SELECT target_owner_id
    FROM mission_owner_migrations
    WHERE source_owner_id = 'daniel'
      AND target_owner_id = ${ownerId}
    LIMIT 1
  `) as unknown as MissionOwnerMigrationRow[];

  if (mistaken.length === 0) return;

  await sql`
    DELETE FROM mission_records
    WHERE owner_id = ${ownerId}
  `;
  await sql`
    DELETE FROM mission_record_mutations
    WHERE owner_id = ${ownerId}
  `;
  await sql`
    DELETE FROM mission_owner_migrations
    WHERE source_owner_id = 'daniel'
      AND target_owner_id = ${ownerId}
  `;
}

/** Full wipe of one owner's synced mission records (admin account reset). */
export async function clearAllMissionRecordsForOwner(ownerId: string) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();

  await sql`
    DELETE FROM mission_records
    WHERE owner_id = ${ownerId}
  `;
  await sql`
    DELETE FROM mission_record_mutations
    WHERE owner_id = ${ownerId}
  `;
  await sql`
    DELETE FROM mission_owner_migrations
    WHERE source_owner_id = ${ownerId}
       OR target_owner_id = ${ownerId}
  `;
}

export async function migrateMissionRecordOwner(
  sourceOwnerId: string,
  targetOwnerId: string,
) {
  if (sourceOwnerId === targetOwnerId) return;

  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();
  const existingMigration = (await sql`
    SELECT target_owner_id
    FROM mission_owner_migrations
    WHERE source_owner_id = ${sourceOwnerId}
      AND target_owner_id = ${targetOwnerId}
    LIMIT 1
  `) as MissionOwnerMigrationRow[];

  if (existingMigration.length > 0) return;

  await sql`
    INSERT INTO mission_records (
      owner_id,
      collection,
      record_id,
      data,
      source_updated_at,
      server_updated_at,
      deleted_at
    )
    SELECT
      ${targetOwnerId},
      collection,
      record_id,
      data,
      source_updated_at,
      server_updated_at,
      deleted_at
    FROM mission_records
    WHERE owner_id = ${sourceOwnerId}
    ON CONFLICT (owner_id, collection, record_id) DO UPDATE SET
      data = EXCLUDED.data,
      source_updated_at = EXCLUDED.source_updated_at,
      server_updated_at = GREATEST(
        mission_records.server_updated_at,
        EXCLUDED.server_updated_at
      ),
      deleted_at = EXCLUDED.deleted_at
    WHERE EXCLUDED.source_updated_at >= mission_records.source_updated_at
  `;
  await sql`
    INSERT INTO mission_record_mutations (
      owner_id,
      client_mutation_id,
      accepted_at
    )
    SELECT ${targetOwnerId}, client_mutation_id, accepted_at
    FROM mission_record_mutations
    WHERE owner_id = ${sourceOwnerId}
    ON CONFLICT (owner_id, client_mutation_id) DO NOTHING
  `;
  await sql`
    INSERT INTO mission_owner_migrations (source_owner_id, target_owner_id)
    VALUES (${sourceOwnerId}, ${targetOwnerId})
    ON CONFLICT (source_owner_id, target_owner_id) DO NOTHING
  `;
}

export async function applyMissionRecordMutations(
  ownerId: string,
  mutations: readonly MissionRecordMutation[],
) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();

  for (const mutation of mutations) {
    const serializedData =
      mutation.data === null ? null : JSON.stringify(mutation.data);
    const deletedAt = mutation.kind === "delete" ? mutation.createdAt : null;

    await sql`
      WITH accepted AS (
        INSERT INTO mission_record_mutations (
          owner_id,
          client_mutation_id
        )
        VALUES (${ownerId}, ${mutation.clientMutationId})
        ON CONFLICT (owner_id, client_mutation_id) DO NOTHING
        RETURNING client_mutation_id
      )
      INSERT INTO mission_records (
        owner_id,
        collection,
        record_id,
        data,
        source_updated_at,
        deleted_at
      )
      SELECT
        ${ownerId},
        ${mutation.collection},
        ${mutation.recordId},
        ${serializedData}::jsonb,
        ${mutation.sourceUpdatedAt}::timestamptz,
        ${deletedAt}::timestamptz
      FROM accepted
      ON CONFLICT (owner_id, collection, record_id) DO UPDATE SET
        data = EXCLUDED.data,
        source_updated_at = EXCLUDED.source_updated_at,
        server_updated_at = NOW(),
        deleted_at = EXCLUDED.deleted_at
      WHERE EXCLUDED.source_updated_at >= mission_records.source_updated_at
    `;
  }
}

export async function listMissionRecords(ownerId: string) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();
  const rows = (await sql`
    SELECT collection, record_id, data
    FROM mission_records
    WHERE owner_id = ${ownerId} AND deleted_at IS NULL
    ORDER BY server_updated_at ASC
  `) as MissionRecordRow[];
  const collections: Partial<Record<MissionRecordStoreName, unknown[]>> = {};

  for (const row of rows) {
    const collection = row.collection as MissionRecordStoreName;
    const records = collections[collection] ?? [];
    records.push(row.data);
    collections[collection] = records;
  }

  return collections;
}

const collectionActivityLabels: Record<string, string> = {
  "calendar-events": "Calendar events",
  "jiu-jitsu-sessions": "Jiu-Jitsu sessions",
  "mission-notes": "Notes",
  "mission-projects": "Projects",
  "mission-workspace": "Workspace",
  "personal-records": "Strength PRs",
  "reading-books": "Books",
  "reading-sessions": "Reading sessions",
  "strength-sessions": "Strength sessions",
  "university-assignments": "Assignments",
  "university-grades": "Grades",
  "university-notes": "Operations notes",
  "weekly-reviews": "Weekly reviews",
};

export async function summarizeOwnerRecordActivity(ownerId: string) {
  await ensureMissionRecordSchema();
  const sql = getMissionDatabase();
  const rows = (await sql`
    SELECT
      collection,
      COUNT(*)::int AS count,
      MAX(server_updated_at) AS last_updated
    FROM mission_records
    WHERE owner_id = ${ownerId} AND deleted_at IS NULL
    GROUP BY collection
    ORDER BY count DESC
  `) as unknown as ReadonlyArray<{
    collection: string;
    count: number;
    last_updated: string | Date | null;
  }>;

  const collections = rows.map((row) => ({
    count: row.count,
    id: row.collection,
    label:
      collectionActivityLabels[row.collection] ??
      row.collection.replace(/-/g, " "),
  }));

  return {
    collections,
    lastUpdatedAt:
      rows[0]?.last_updated === null || rows[0]?.last_updated === undefined
        ? null
        : rows[0].last_updated instanceof Date
          ? rows[0].last_updated.toISOString()
          : new Date(rows[0].last_updated).toISOString(),
    recordCount: collections.reduce((sum, item) => sum + item.count, 0),
  };
}
