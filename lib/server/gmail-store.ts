import { neon } from "@neondatabase/serverless";

type GmailTokenRow = Readonly<{
  access_token: string | null;
  access_token_expires_at: string | null;
  email_address: string | null;
  refresh_token: string;
  scope: string | null;
  user_id: string;
}>;

export type GmailBriefItem = Readonly<{
  from: string;
  id: string;
  snippet: string;
  subject: string;
  threadId: string;
}>;

export type GmailHomeworkProposal = Readonly<{
  courseHint: string;
  details: string;
  dueAt: string;
  from: string;
  id: string;
  messageId: string;
  status: "pending" | "approved" | "rejected";
  subject: string;
  summary: string;
  title: string;
}>;

type GmailBriefRow = Readonly<{
  brief_json: string;
  homework_json: string;
  scanned_at: string;
  user_id: string;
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
      CREATE TABLE IF NOT EXISTS nimbus_gmail_tokens (
        user_id TEXT PRIMARY KEY,
        refresh_token TEXT NOT NULL,
        access_token TEXT,
        access_token_expires_at TIMESTAMPTZ,
        scope TEXT,
        email_address TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS nimbus_gmail_brief (
        user_id TEXT PRIMARY KEY,
        brief_json TEXT NOT NULL DEFAULT '[]',
        homework_json TEXT NOT NULL DEFAULT '[]',
        scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  })();
  return schemaPromise;
}

export function isGmailStoreConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export async function getStoredGmailToken(userId: string) {
  if (!isGmailStoreConfigured()) return null;
  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      user_id,
      refresh_token,
      access_token,
      access_token_expires_at::text AS access_token_expires_at,
      scope,
      email_address
    FROM nimbus_gmail_tokens
    WHERE user_id = ${userId}
    LIMIT 1
  `) as unknown as GmailTokenRow[];
  return rows[0] ?? null;
}

export async function saveGmailTokens(input: {
  accessToken?: string | null;
  emailAddress?: string | null;
  expiresInSeconds?: number | null;
  refreshToken: string;
  scope?: string | null;
  userId: string;
}) {
  if (!isGmailStoreConfigured()) {
    throw new Error("Nimbus cloud storage is not configured.");
  }
  await ensureSchema();
  const sql = getDatabase();
  const expiresAt =
    input.expiresInSeconds && input.expiresInSeconds > 0
      ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString()
      : null;

  await sql`
    INSERT INTO nimbus_gmail_tokens (
      user_id,
      refresh_token,
      access_token,
      access_token_expires_at,
      scope,
      email_address,
      updated_at
    )
    VALUES (
      ${input.userId},
      ${input.refreshToken},
      ${input.accessToken ?? null},
      ${expiresAt},
      ${input.scope ?? null},
      ${input.emailAddress ?? null},
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      refresh_token = EXCLUDED.refresh_token,
      access_token = EXCLUDED.access_token,
      access_token_expires_at = EXCLUDED.access_token_expires_at,
      scope = EXCLUDED.scope,
      email_address = COALESCE(EXCLUDED.email_address, nimbus_gmail_tokens.email_address),
      updated_at = NOW()
  `;
}

export async function clearGmailTokens(userId: string) {
  if (!isGmailStoreConfigured()) return;
  await ensureSchema();
  const sql = getDatabase();
  await sql`DELETE FROM nimbus_gmail_tokens WHERE user_id = ${userId}`;
  await sql`DELETE FROM nimbus_gmail_brief WHERE user_id = ${userId}`;
}

export async function saveGmailBrief(input: {
  brief: readonly GmailBriefItem[];
  homework: readonly GmailHomeworkProposal[];
  userId: string;
}) {
  if (!isGmailStoreConfigured()) {
    throw new Error("Nimbus cloud storage is not configured.");
  }
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    INSERT INTO nimbus_gmail_brief (
      user_id,
      brief_json,
      homework_json,
      scanned_at
    )
    VALUES (
      ${input.userId},
      ${JSON.stringify(input.brief)},
      ${JSON.stringify(input.homework)},
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      brief_json = EXCLUDED.brief_json,
      homework_json = EXCLUDED.homework_json,
      scanned_at = NOW()
  `;
}

function parseBrief(raw: string): GmailBriefItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is GmailBriefItem =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as GmailBriefItem).id === "string" &&
        typeof (entry as GmailBriefItem).subject === "string",
    );
  } catch {
    return [];
  }
}

function parseHomework(raw: string): GmailHomeworkProposal[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is GmailHomeworkProposal =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as GmailHomeworkProposal).id === "string" &&
        typeof (entry as GmailHomeworkProposal).title === "string" &&
        typeof (entry as GmailHomeworkProposal).summary === "string",
    );
  } catch {
    return [];
  }
}

export async function getGmailBrief(userId: string) {
  if (!isGmailStoreConfigured()) {
    return { brief: [] as GmailBriefItem[], homework: [] as GmailHomeworkProposal[], scannedAt: null as string | null };
  }
  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      user_id,
      brief_json,
      homework_json,
      scanned_at::text AS scanned_at
    FROM nimbus_gmail_brief
    WHERE user_id = ${userId}
    LIMIT 1
  `) as unknown as GmailBriefRow[];
  const row = rows[0];
  if (!row) {
    return { brief: [], homework: [], scannedAt: null };
  }
  return {
    brief: parseBrief(row.brief_json),
    homework: parseHomework(row.homework_json),
    scannedAt: row.scanned_at,
  };
}

export async function updateGmailHomeworkStatus(
  userId: string,
  proposalId: string,
  status: "approved" | "rejected",
) {
  const current = await getGmailBrief(userId);
  const homework = current.homework.map((entry) =>
    entry.id === proposalId ? { ...entry, status } : entry,
  );
  await saveGmailBrief({
    brief: current.brief,
    homework,
    userId,
  });
  return homework.find((entry) => entry.id === proposalId) ?? null;
}
