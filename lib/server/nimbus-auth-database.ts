import { createHash, randomBytes } from "node:crypto";

import { neon } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";

import {
  mergeOwnedDocuments,
  normalizeOwnedDocument,
  type OwnedDocument,
  type OwnedRecord,
} from "@/lib/nimbus-owned-document-merge";
import type {
  FeedbackKind,
  NimbusUserRole,
} from "@/lib/nimbus-auth-types";
import { deleteStoredCalendarIcsUrl } from "@/lib/server/calendar-feed-store";
import { clearAllMissionRecordsForOwner } from "@/lib/server/mission-record-database";

export type { FeedbackKind, NimbusUserRole };

export type NimbusUser = Readonly<{
  createdAt: string;
  dataResetAt: string | null;
  disabledAt: string | null;
  displayName: string | null;
  email: string;
  id: string;
  role: NimbusUserRole;
  username: string;
}>;

export type NimbusUserActivity = Readonly<{
  collections: ReadonlyArray<Readonly<{ count: number; id: string; label: string }>>;
  lastSeenAt: string | null;
  recordCount: number;
  sessionCount: number;
}>;

export type NimbusUserWithActivity = NimbusUser &
  Readonly<{
    activity: NimbusUserActivity;
  }>;

export type NimbusUserWithHash = NimbusUser &
  Readonly<{
    passwordHash: string;
  }>;

type UserRow = Readonly<{
  created_at: string | Date;
  data_reset_at?: string | Date | null;
  disabled_at: string | Date | null;
  display_name: string | null;
  email: string;
  id: string;
  password_hash: string;
  role: string;
  username: string;
}>;

type SessionRow = Readonly<{
  expires_at: string | Date;
  id: string;
  user_id: string;
}>;

const bcryptRounds = 12;
const sessionTtlMs = 1000 * 60 * 60 * 24 * 30;

let databaseClient: ReturnType<typeof neon> | null = null;
let schemaPromise: Promise<void> | null = null;

function getDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error("Nimbus auth storage is not configured.");
  }
  databaseClient ??= neon(databaseUrl);
  return databaseClient;
}

export function isNimbusAuthDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapUser(row: UserRow): NimbusUser {
  return {
    createdAt: toIso(row.created_at),
    dataResetAt:
      row.data_reset_at === null || row.data_reset_at === undefined
        ? null
        : toIso(row.data_reset_at),
    disabledAt:
      row.disabled_at === null ? null : toIso(row.disabled_at),
    displayName:
      typeof row.display_name === "string" && row.display_name.trim()
        ? row.display_name.trim()
        : null,
    email: row.email,
    id: row.id,
    role: row.role === "admin" ? "admin" : "member",
    username: row.username,
  };
}

function mapUserWithHash(row: UserRow): NimbusUserWithHash {
  return {
    ...mapUser(row),
    passwordHash: row.password_hash,
  };
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function isBenignSchemaRace(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const code =
    "code" in error && typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : null;
  // 23505: concurrent CREATE TABLE IF NOT EXISTS racing on pg_type.
  // 42710: concurrent ADD CONSTRAINT when another request already added it.
  // 42P07: duplicate_table race.
  return code === "23505" || code === "42710" || code === "42P07";
}

async function runSchemaStatement(
  run: () => Promise<unknown>,
  attempts = 3,
) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await run();
      return;
    } catch (error: unknown) {
      lastError = error;
      if (!isBenignSchemaRace(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
    }
  }
  // Table already exists from the racing request — safe to continue.
  if (isBenignSchemaRace(lastError)) return;
  throw lastError;
}

export function ensureNimbusAuthSchema() {
  schemaPromise ??= (async () => {
    const sql = getDatabase();

    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          disabled_at TIMESTAMPTZ
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        ALTER TABLE nimbus_users
        ADD COLUMN IF NOT EXISTS display_name TEXT
      `,
    );
    await runSchemaStatement(
      () => sql`
        ALTER TABLE nimbus_users
        ADD COLUMN IF NOT EXISTS data_reset_at TIMESTAMPTZ
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES nimbus_users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE INDEX IF NOT EXISTS nimbus_sessions_user_index
        ON nimbus_sessions (user_id)
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_feedback (
          id TEXT PRIMARY KEY,
          from_user_id TEXT NOT NULL REFERENCES nimbus_users(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (
            kind IN ('message', 'suggestion', 'issue', 'section-request')
          ),
          subject TEXT,
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          read_at TIMESTAMPTZ,
          archived_at TIMESTAMPTZ
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        ALTER TABLE nimbus_feedback
        DROP CONSTRAINT IF EXISTS nimbus_feedback_kind_check
      `,
    );
    await runSchemaStatement(
      () => sql`
        ALTER TABLE nimbus_feedback
        ADD CONSTRAINT nimbus_feedback_kind_check
        CHECK (
          kind IN ('message', 'suggestion', 'issue', 'section-request')
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE INDEX IF NOT EXISTS nimbus_feedback_inbox_index
        ON nimbus_feedback (archived_at, created_at DESC)
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_user_notes (
          user_id TEXT NOT NULL REFERENCES nimbus_users(id) ON DELETE CASCADE,
          notes JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id)
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_user_projects (
          user_id TEXT NOT NULL REFERENCES nimbus_users(id) ON DELETE CASCADE,
          projects JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id)
        )
      `,
    );
    await runSchemaStatement(
      () => sql`
        CREATE TABLE IF NOT EXISTS nimbus_user_calendar (
          user_id TEXT NOT NULL REFERENCES nimbus_users(id) ON DELETE CASCADE,
          calendar JSONB NOT NULL DEFAULT '{"records":[],"removedSeedIds":[],"version":2}'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id)
        )
      `,
    );
  })().catch((error: unknown) => {
    schemaPromise = null;
    throw error;
  });

  return schemaPromise;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, bcryptRounds);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export async function ensureAdminBootstrap() {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();

  const admins = (await sql`
    SELECT id FROM nimbus_users WHERE role = 'admin' LIMIT 1
  `) as unknown as ReadonlyArray<{ id: string }>;
  if (admins.length === 0) {
    const email = normalizeEmail(
      process.env.NIMBUS_ADMIN_EMAIL ??
        process.env.MISSION_CONTROL_OWNER_EMAIL ??
        "",
    );
    const username = normalizeUsername(
      process.env.NIMBUS_ADMIN_USERNAME ?? "daniel",
    );
    const password = process.env.NIMBUS_ADMIN_PASSWORD ?? "";

    if (!email || !password) {
      console.warn(
        "Nimbus admin bootstrap skipped: set NIMBUS_ADMIN_EMAIL and NIMBUS_ADMIN_PASSWORD.",
      );
    } else {
      const id = `user_${randomBytes(12).toString("hex")}`;
      const passwordHash = await hashPassword(password);

      await sql`
        INSERT INTO nimbus_users (id, username, email, password_hash, role)
        VALUES (${id}, ${username}, ${email}, ${passwordHash}, 'admin')
        ON CONFLICT (email) DO NOTHING
      `;
    }
  }

  await ensureDemoJohnBootstrap();
}

/** Public demo member for walkthroughs — calendar/workspace seeds on first login. */
export async function ensureDemoJohnBootstrap() {
  await ensureNimbusAuthSchema();
  const existing = await findUserByLogin("johnsmith");
  if (existing !== null) return existing;

  try {
    return await createUser({
      email: "john.smith@nimbus.demo",
      password: "DemoJohn1!",
      role: "member",
      username: "johnsmith",
    });
  } catch (error: unknown) {
    // Race / unique conflict — treat as already present.
    const again = await findUserByLogin("johnsmith");
    if (again !== null) return again;
    const message =
      error instanceof Error ? error.message : "Demo account bootstrap failed.";
    console.warn(message);
    return null;
  }
}

export async function findUserByLogin(login: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const normalized = login.trim().toLowerCase();

  const rows = (await sql`
    SELECT *
    FROM nimbus_users
    WHERE email = ${normalized} OR username = ${normalized}
    LIMIT 1
  `) as UserRow[];

  const row = rows[0];
  return row === undefined ? null : mapUserWithHash(row);
}

export async function getUserById(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT *
    FROM nimbus_users
    WHERE id = ${userId}
    LIMIT 1
  `) as UserRow[];
  const row = rows[0];
  return row === undefined ? null : mapUser(row);
}

export async function listUsers() {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT *
    FROM nimbus_users
    ORDER BY created_at ASC
  `) as UserRow[];
  return rows.map(mapUser);
}

export async function getUserSessionStats(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      COUNT(*)::int AS session_count,
      MAX(created_at) AS last_seen_at
    FROM nimbus_sessions
    WHERE user_id = ${userId}
  `) as unknown as ReadonlyArray<{
    last_seen_at: string | Date | null;
    session_count: number;
  }>;
  const row = rows[0];
  return {
    lastSeenAt:
      row?.last_seen_at === null || row?.last_seen_at === undefined
        ? null
        : toIso(row.last_seen_at),
    sessionCount: row?.session_count ?? 0,
  };
}

export async function createUser(input: {
  displayName?: string | null;
  email: string;
  password: string;
  role?: NimbusUserRole;
  username: string;
}) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const id = `user_${randomBytes(12).toString("hex")}`;
  const email = normalizeEmail(input.email);
  const username = normalizeUsername(input.username);
  const displayName = input.displayName?.trim() || null;
  const role = input.role ?? "member";
  const passwordHash = await hashPassword(input.password);

  if (!email || !username || input.password.length < 8) {
    throw new Error("Username, email, and an 8+ character password are required.");
  }

  await sql`
    INSERT INTO nimbus_users (id, username, email, password_hash, role, display_name)
    VALUES (${id}, ${username}, ${email}, ${passwordHash}, ${role}, ${displayName})
  `;

  const user = await getUserById(id);
  if (user === null) throw new Error("User could not be created.");
  return user;
}

export async function updateUser(
  userId: string,
  patch: Readonly<{
    disabled?: boolean;
    displayName?: string | null;
    email?: string;
    password?: string;
    role?: NimbusUserRole;
    username?: string;
  }>,
) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const existing = await getUserById(userId);
  if (existing === null) throw new Error("User not found.");

  const nextUsername =
    patch.username === undefined
      ? existing.username
      : normalizeUsername(patch.username);
  const nextEmail =
    patch.email === undefined ? existing.email : normalizeEmail(patch.email);
  const nextDisplayName =
    patch.displayName === undefined
      ? existing.displayName
      : patch.displayName?.trim() || null;
  const nextRole = patch.role ?? existing.role;

  if (!nextUsername || !nextEmail) {
    throw new Error("Username and email are required.");
  }

  if (existing.role === "admin" && nextRole !== "admin") {
    throw new Error("The main admin account must stay admin.");
  }

  await sql`
    UPDATE nimbus_users
    SET
      username = ${nextUsername},
      email = ${nextEmail},
      display_name = ${nextDisplayName},
      role = ${nextRole}
    WHERE id = ${userId}
  `;

  if (typeof patch.password === "string" && patch.password.length > 0) {
    await setUserPassword(userId, patch.password);
  }

  if (typeof patch.disabled === "boolean") {
    await setUserDisabled(userId, patch.disabled);
  }

  const user = await getUserById(userId);
  if (user === null) throw new Error("User not found after update.");
  return user;
}

export async function deleteUser(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  await sql`DELETE FROM nimbus_users WHERE id = ${userId} AND role <> 'admin'`;
}

/**
 * Wipe a member's durable Nimbus data and bump data_reset_at so their next
 * signed-in load clears device localStorage/IndexedDB and shows intro again.
 */
export async function resetMemberAccountData(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const user = await getUserById(userId);
  if (user === null) {
    throw new Error("User not found.");
  }
  if (user.role === "admin") {
    throw new Error("Admin accounts cannot be reset this way.");
  }

  await sql`DELETE FROM nimbus_user_notes WHERE user_id = ${userId}`;
  await sql`DELETE FROM nimbus_user_projects WHERE user_id = ${userId}`;
  await sql`DELETE FROM nimbus_user_calendar WHERE user_id = ${userId}`;
  await sql`DELETE FROM nimbus_sessions WHERE user_id = ${userId}`;
  // Owner-scoped side stores — must not survive reset or the wiped account
  // reconnects to the previous calendar / mission pack.
  await deleteStoredCalendarIcsUrl(userId);
  await clearAllMissionRecordsForOwner(userId);
  await sql`
    UPDATE nimbus_users
    SET data_reset_at = NOW()
    WHERE id = ${userId}
  `;

  return getUserById(userId);
}

export async function setUserPassword(userId: string, password: string) {
  await ensureNimbusAuthSchema();
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const sql = getDatabase();
  const passwordHash = await hashPassword(password);
  await sql`
    UPDATE nimbus_users
    SET password_hash = ${passwordHash}
    WHERE id = ${userId}
  `;
}

export async function setUserDisabled(userId: string, disabled: boolean) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  if (disabled) {
    await sql`
      UPDATE nimbus_users
      SET disabled_at = NOW()
      WHERE id = ${userId} AND role <> 'admin'
    `;
  } else {
    await sql`
      UPDATE nimbus_users
      SET disabled_at = NULL
      WHERE id = ${userId}
    `;
  }
}

export async function createSession(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const id = `sess_${randomBytes(12).toString("hex")}`;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + sessionTtlMs).toISOString();

  await sql`
    INSERT INTO nimbus_sessions (id, user_id, token_hash, expires_at)
    VALUES (${id}, ${userId}, ${tokenHash}, ${expiresAt}::timestamptz)
  `;

  return { expiresAt, token };
}

export async function deleteSessionByToken(token: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const tokenHash = hashSessionToken(token);
  await sql`DELETE FROM nimbus_sessions WHERE token_hash = ${tokenHash}`;
}

export async function getUserForSessionToken(token: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const tokenHash = hashSessionToken(token);

  const sessions = (await sql`
    SELECT id, user_id, expires_at
    FROM nimbus_sessions
    WHERE token_hash = ${tokenHash}
    LIMIT 1
  `) as SessionRow[];
  const session = sessions[0];
  if (session === undefined) return null;

  if (Date.parse(toIso(session.expires_at)) <= Date.now()) {
    await sql`DELETE FROM nimbus_sessions WHERE id = ${session.id}`;
    return null;
  }

  const user = await getUserById(session.user_id);
  if (user === null || user.disabledAt !== null) {
    await sql`DELETE FROM nimbus_sessions WHERE id = ${session.id}`;
    return null;
  }

  return user;
}

export type NimbusFeedback = Readonly<{
  archivedAt: string | null;
  body: string;
  createdAt: string;
  fromEmail: string;
  fromUserId: string;
  fromUsername: string;
  id: string;
  kind: FeedbackKind;
  readAt: string | null;
  subject: string | null;
}>;

type FeedbackRow = Readonly<{
  archived_at: string | Date | null;
  body: string;
  created_at: string | Date;
  email: string;
  from_user_id: string;
  id: string;
  kind: string;
  read_at: string | Date | null;
  subject: string | null;
  username: string;
}>;

export async function createFeedback(input: {
  body: string;
  fromUserId: string;
  kind: FeedbackKind;
  subject?: string | null;
}) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const id = `fb_${randomBytes(12).toString("hex")}`;
  const body = input.body.trim();
  if (body.length === 0) throw new Error("Write a message before sending.");

  await sql`
    INSERT INTO nimbus_feedback (id, from_user_id, kind, subject, body)
    VALUES (
      ${id},
      ${input.fromUserId},
      ${input.kind},
      ${input.subject?.trim() || null},
      ${body.slice(0, 8000)}
    )
  `;
  return id;
}

export async function listFeedbackInbox() {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      f.*,
      u.email,
      u.username
    FROM nimbus_feedback f
    INNER JOIN nimbus_users u ON u.id = f.from_user_id
    WHERE f.archived_at IS NULL
    ORDER BY f.created_at DESC
    LIMIT 200
  `) as FeedbackRow[];

  return rows.map(
    (row): NimbusFeedback => ({
      archivedAt: row.archived_at === null ? null : toIso(row.archived_at),
      body: row.body,
      createdAt: toIso(row.created_at),
      fromEmail: row.email,
      fromUserId: row.from_user_id,
      fromUsername: row.username,
      id: row.id,
      kind:
        row.kind === "suggestion" ||
        row.kind === "issue" ||
        row.kind === "section-request"
          ? row.kind
          : "message",
      readAt: row.read_at === null ? null : toIso(row.read_at),
      subject: row.subject,
    }),
  );
}

export async function markFeedbackRead(feedbackId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  await sql`
    UPDATE nimbus_feedback
    SET read_at = COALESCE(read_at, NOW())
    WHERE id = ${feedbackId}
  `;
}

export async function archiveFeedback(feedbackId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  await sql`
    UPDATE nimbus_feedback
    SET archived_at = NOW(), read_at = COALESCE(read_at, NOW())
    WHERE id = ${feedbackId}
  `;
}

export async function getUserNotes(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT notes
    FROM nimbus_user_notes
    WHERE user_id = ${userId}
    LIMIT 1
  `) as unknown as ReadonlyArray<{ notes: unknown }>;
  return rows[0]?.notes ?? [];
}

export async function saveUserNotes(userId: string, notes: unknown) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const payload = JSON.stringify(notes);
  await sql`
    INSERT INTO nimbus_user_notes (user_id, notes, updated_at)
    VALUES (${userId}, ${payload}::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      notes = EXCLUDED.notes,
      updated_at = NOW()
  `;
}

type LooseOwnedRecord = OwnedRecord & Record<string, unknown>;

function mapLooseOwnedRecord(value: unknown): LooseOwnedRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as { id?: unknown; updatedAt?: unknown };
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (typeof record.updatedAt !== "string") return null;
  return value as LooseOwnedRecord;
}

function toProjectsDocument(raw: unknown): OwnedDocument<LooseOwnedRecord> {
  return normalizeOwnedDocument(raw, mapLooseOwnedRecord);
}

function toCalendarDocument(raw: unknown): OwnedDocument<LooseOwnedRecord> {
  if (raw === null || raw === undefined) {
    return { deletedIds: [], records: [] };
  }
  if (typeof raw === "object" && raw !== null && "records" in raw) {
    const store = raw as {
      deletedIds?: unknown;
      records?: unknown;
      removedSeedIds?: unknown;
      version?: unknown;
    };
    const base = normalizeOwnedDocument(
      {
        deletedIds: store.deletedIds,
        records: store.records,
      },
      mapLooseOwnedRecord,
    );
    return base;
  }
  return { deletedIds: [], records: [] };
}

export async function getUserProjects(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT projects
    FROM nimbus_user_projects
    WHERE user_id = ${userId}
    LIMIT 1
  `) as unknown as ReadonlyArray<{ projects: unknown }>;
  const document = toProjectsDocument(rows[0]?.projects ?? []);
  return {
    deletedIds: document.deletedIds,
    projects: document.records,
  };
}

export async function saveUserProjects(
  userId: string,
  projects: unknown,
  deletedIds: unknown = [],
) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const existing = await getUserProjects(userId);
  const incoming = normalizeOwnedDocument(
    { deletedIds, projects },
    mapLooseOwnedRecord,
  );
  // Empty project payload + brand-new tombstones is the classic wipe race
  // (boot sync before local hydrate). Ignore novel tombstones in that case.
  const existingDeleted = new Set(existing.deletedIds);
  const safeIncomingDeleted =
    incoming.records.length === 0 && existing.projects.length > 0
      ? incoming.deletedIds.filter((id) => existingDeleted.has(id))
      : incoming.deletedIds;
  const merged = mergeOwnedDocuments(
    {
      deletedIds: existing.deletedIds,
      records: existing.projects as LooseOwnedRecord[],
    },
    {
      deletedIds: safeIncomingDeleted,
      records: incoming.records,
    },
  );
  const payload = JSON.stringify({
    deletedIds: merged.deletedIds,
    projects: merged.records,
  });
  await sql`
    INSERT INTO nimbus_user_projects (user_id, projects, updated_at)
    VALUES (${userId}, ${payload}::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      projects = EXCLUDED.projects,
      updated_at = NOW()
  `;
  return {
    deletedIds: merged.deletedIds,
    projects: merged.records,
  };
}

export async function getUserCalendar(userId: string) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT calendar
    FROM nimbus_user_calendar
    WHERE user_id = ${userId}
    LIMIT 1
  `) as unknown as ReadonlyArray<{ calendar: unknown }>;
  const raw = rows[0]?.calendar ?? null;
  if (raw === null) return null;
  if (typeof raw === "object" && raw !== null && "records" in raw) {
    const store = raw as {
      deletedIds?: unknown;
      records?: unknown;
      removedSeedIds?: unknown;
      version?: unknown;
    };
    const document = toCalendarDocument(raw);
    return {
      deletedIds: document.deletedIds,
      records: document.records,
      removedSeedIds: Array.isArray(store.removedSeedIds)
        ? store.removedSeedIds.filter((id) => typeof id === "string")
        : [],
      version: 2 as const,
    };
  }
  return null;
}

export async function saveUserCalendar(userId: string, calendar: unknown) {
  await ensureNimbusAuthSchema();
  const sql = getDatabase();
  const existing = await getUserCalendar(userId);
  const incomingStore =
    typeof calendar === "object" && calendar !== null
      ? (calendar as {
          deletedIds?: unknown;
          records?: unknown;
          removedSeedIds?: unknown;
          version?: unknown;
        })
      : {};
  const incoming = normalizeOwnedDocument(
    {
      deletedIds: incomingStore.deletedIds,
      records: incomingStore.records,
    },
    mapLooseOwnedRecord,
  );
  const existingDoc: OwnedDocument<LooseOwnedRecord> = existing
    ? {
        deletedIds: existing.deletedIds,
        records: existing.records as LooseOwnedRecord[],
      }
    : { deletedIds: [], records: [] };
  const merged = mergeOwnedDocuments(existingDoc, incoming);
  const removedSeedIds = [
    ...new Set([
      ...(existing?.removedSeedIds ?? []),
      ...(Array.isArray(incomingStore.removedSeedIds)
        ? incomingStore.removedSeedIds.filter((id) => typeof id === "string")
        : []),
    ]),
  ];
  const payload = JSON.stringify({
    deletedIds: merged.deletedIds,
    records: merged.records,
    removedSeedIds,
    version: 2,
  });
  await sql`
    INSERT INTO nimbus_user_calendar (user_id, calendar, updated_at)
    VALUES (${userId}, ${payload}::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      calendar = EXCLUDED.calendar,
      updated_at = NOW()
  `;
  return {
    deletedIds: merged.deletedIds,
    records: merged.records,
    removedSeedIds,
    version: 2 as const,
  };
}
