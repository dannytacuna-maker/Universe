import {
  getStoredGmailToken,
  saveGmailBrief,
  saveGmailTokens,
  type GmailBriefItem,
  type GmailHomeworkProposal,
} from "@/lib/server/gmail-store";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";

const DEFAULT_CLIENT_ID =
  "604277353553-v1a6o0hh7ihfcg7tkks4qu7ihck51d7t.apps.googleusercontent.com";
const DEFAULT_REDIRECT_URI =
  "https://nimbus-ops.vercel.app/api/gmail/callback";

const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"] as const;

const HOMEWORK_RE =
  /\b(assignment|homework|due\b|submit|canvas|exam|midterm|final\b|quiz|coursework|deliverable|deadline)\b/i;

export type GmailConfig = Readonly<{
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}>;

export function getGmailConfig(): GmailConfig | null {
  const clientId =
    process.env.GMAIL_CLIENT_ID?.trim() ||
    process.env.YOUTUBE_CLIENT_ID?.trim() ||
    process.env.GOOGLE_YT_CLIENT_ID?.trim() ||
    DEFAULT_CLIENT_ID;
  const clientSecret =
    process.env.GMAIL_CLIENT_SECRET?.trim() ||
    process.env.YOUTUBE_CLIENT_SECRET?.trim() ||
    process.env.GOOGLE_YT_CLIENT_SECRET?.trim() ||
    "";
  const redirectUri =
    process.env.GMAIL_REDIRECT_URI?.trim() || DEFAULT_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

export function isGmailConfigured() {
  return getGmailConfig() !== null;
}

export function buildGmailAuthUrl(state: string) {
  const config = getGmailConfig();
  if (!config) return null;
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeGmailCode(code: string) {
  const config = getGmailConfig();
  if (!config) throw new Error("Gmail OAuth is not configured.");
  const body = new URLSearchParams({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Gmail token exchange failed: ${detail.slice(0, 240)}`);
  }
  return (await response.json()) as {
    access_token: string;
    expires_in?: number;
    refresh_token?: string;
    scope?: string;
    token_type?: string;
  };
}

async function refreshAccessToken(refreshToken: string) {
  const config = getGmailConfig();
  if (!config) throw new Error("Gmail OAuth is not configured.");
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Gmail token refresh failed: ${detail.slice(0, 240)}`);
  }
  return (await response.json()) as {
    access_token: string;
    expires_in?: number;
    scope?: string;
  };
}

export async function getGmailAccessToken(userId: string) {
  const stored = await getStoredGmailToken(userId);
  if (!stored?.refresh_token) return null;

  const expiresAt = stored.access_token_expires_at
    ? Date.parse(stored.access_token_expires_at)
    : 0;
  if (
    stored.access_token &&
    Number.isFinite(expiresAt) &&
    expiresAt > Date.now() + 60_000
  ) {
    return {
      accessToken: stored.access_token,
      emailAddress: stored.email_address,
    };
  }

  const refreshed = await refreshAccessToken(stored.refresh_token);
  await saveGmailTokens({
    accessToken: refreshed.access_token,
    emailAddress: stored.email_address,
    expiresInSeconds: refreshed.expires_in ?? null,
    refreshToken: stored.refresh_token,
    scope: refreshed.scope ?? stored.scope,
    userId,
  });
  return {
    accessToken: refreshed.access_token,
    emailAddress: stored.email_address,
  };
}

export async function isGmailConnected(userId: string) {
  try {
    const stored = await getStoredGmailToken(userId);
    return Boolean(stored?.refresh_token);
  } catch {
    return false;
  }
}

async function gmailGet<T>(accessToken: string, path: string): Promise<T> {
  const response = await fetch(`${GMAIL_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Gmail API ${path}: ${detail.slice(0, 240)}`);
  }
  return (await response.json()) as T;
}

function headerValue(
  headers: readonly Readonly<{ name: string; value: string }>[] | undefined,
  name: string,
) {
  const match = headers?.find(
    (header) => header.name.toLowerCase() === name.toLowerCase(),
  );
  return match?.value ?? "";
}

function extractDueAt(text: string): string {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso?.[1]) return `${iso[1]}T23:59:00.000Z`;
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (slash) {
    const month = slash[1]!.padStart(2, "0");
    const day = slash[2]!.padStart(2, "0");
    return `${slash[3]}-${month}-${day}T23:59:00.000Z`;
  }
  const fallback = new Date();
  fallback.setDate(fallback.getDate() + 7);
  return fallback.toISOString();
}

function titleFromSubject(subject: string) {
  const cleaned = subject
    .replace(/^(re|fw|fwd):\s*/gi, "")
    .trim()
    .slice(0, 160);
  return cleaned || "University task from email";
}

export async function fetchGmailProfileEmail(accessToken: string) {
  const profile = await gmailGet<{ emailAddress?: string }>(
    accessToken,
    "/users/me/profile",
  );
  return profile.emailAddress?.trim() || null;
}

export async function scanGmailInbox(userId: string) {
  const auth = await getGmailAccessToken(userId);
  if (!auth) throw new Error("Gmail is not connected.");

  const list = await gmailGet<{
    messages?: readonly Readonly<{ id: string; threadId: string }>[];
  }>(
    auth.accessToken,
    "/users/me/messages?maxResults=30&q=" +
      encodeURIComponent("newer_than:14d -category:promotions -category:social"),
  );

  const brief: GmailBriefItem[] = [];
  const homework: GmailHomeworkProposal[] = [];
  const messages = list.messages ?? [];

  for (const message of messages.slice(0, 24)) {
    const detail = await gmailGet<{
      id: string;
      snippet?: string;
      threadId: string;
      payload?: {
        headers?: readonly Readonly<{ name: string; value: string }>[];
      };
    }>(auth.accessToken, `/users/me/messages/${message.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);

    const subject = headerValue(detail.payload?.headers, "Subject");
    const from = headerValue(detail.payload?.headers, "From");
    const snippet = (detail.snippet ?? "").trim();
    const haystack = `${subject}\n${snippet}\n${from}`;

    const item: GmailBriefItem = {
      from,
      id: detail.id,
      snippet: snippet.slice(0, 280),
      subject: subject.slice(0, 200) || "(no subject)",
      threadId: detail.threadId,
    };

    if (HOMEWORK_RE.test(haystack)) {
      homework.push({
        courseHint: "",
        details: snippet.slice(0, 2_000) || subject,
        dueAt: extractDueAt(haystack),
        from,
        id: `gmail-hw-${detail.id}`,
        messageId: detail.id,
        status: "pending",
        subject: item.subject,
        summary: `Add university task from: ${item.subject}`,
        title: titleFromSubject(subject),
      });
    } else if (brief.length < 12) {
      brief.push(item);
    }
  }

  await saveGmailBrief({ brief, homework, userId });

  return {
    brief,
    emailAddress: auth.emailAddress,
    homework,
  };
}
