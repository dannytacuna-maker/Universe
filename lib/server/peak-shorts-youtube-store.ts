import { neon } from "@neondatabase/serverless";

import { peakShortsChannel } from "@/lib/peak-shorts";

function defaultChannelId() {
  return process.env.YOUTUBE_CHANNEL_ID?.trim() || peakShortsChannel.id;
}

type YoutubeTokenRow = Readonly<{
  access_token: string | null;
  access_token_expires_at: string | null;
  channel_id: string;
  refresh_token: string;
  scope: string | null;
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
      CREATE TABLE IF NOT EXISTS peak_shorts_youtube_tokens (
        channel_id TEXT PRIMARY KEY,
        refresh_token TEXT NOT NULL,
        access_token TEXT,
        access_token_expires_at TIMESTAMPTZ,
        scope TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  })();
  return schemaPromise;
}

export function isPeakShortsYoutubeStoreConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export async function getStoredPeakShortsYoutubeToken(
  channelId: string = defaultChannelId(),
) {
  if (!isPeakShortsYoutubeStoreConfigured()) return null;
  await ensureSchema();
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      channel_id,
      refresh_token,
      access_token,
      access_token_expires_at::text AS access_token_expires_at,
      scope
    FROM peak_shorts_youtube_tokens
    WHERE channel_id = ${channelId}
    LIMIT 1
  `) as unknown as YoutubeTokenRow[];
  return rows[0] ?? null;
}

export async function savePeakShortsYoutubeTokens(input: {
  accessToken?: string | null;
  channelId?: string;
  expiresInSeconds?: number | null;
  refreshToken: string;
  scope?: string | null;
}) {
  if (!isPeakShortsYoutubeStoreConfigured()) {
    throw new Error("Nimbus cloud storage is not configured.");
  }
  await ensureSchema();
  const sql = getDatabase();
  const channelId = input.channelId ?? defaultChannelId();
  const expiresAt =
    input.expiresInSeconds && input.expiresInSeconds > 0
      ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString()
      : null;

  await sql`
    INSERT INTO peak_shorts_youtube_tokens (
      channel_id,
      refresh_token,
      access_token,
      access_token_expires_at,
      scope,
      updated_at
    )
    VALUES (
      ${channelId},
      ${input.refreshToken},
      ${input.accessToken ?? null},
      ${expiresAt},
      ${input.scope ?? null},
      NOW()
    )
    ON CONFLICT (channel_id) DO UPDATE SET
      refresh_token = EXCLUDED.refresh_token,
      access_token = EXCLUDED.access_token,
      access_token_expires_at = EXCLUDED.access_token_expires_at,
      scope = EXCLUDED.scope,
      updated_at = NOW()
  `;
}

export async function clearPeakShortsYoutubeTokens(
  channelId: string = defaultChannelId(),
) {
  if (!isPeakShortsYoutubeStoreConfigured()) return;
  await ensureSchema();
  const sql = getDatabase();
  await sql`
    DELETE FROM peak_shorts_youtube_tokens
    WHERE channel_id = ${channelId}
  `;
}
