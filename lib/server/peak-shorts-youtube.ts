import { peakShortsChannel } from "@/lib/peak-shorts";
import {
  getStoredPeakShortsYoutubeToken,
  savePeakShortsYoutubeTokens,
} from "@/lib/server/peak-shorts-youtube-store";

const YOUTUBE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const YOUTUBE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const YOUTUBE_ANALYTICS_API = "https://youtubeanalytics.googleapis.com/v2";

/** Public Web client id for Nimbus Peak Shorts (not a secret). */
const DEFAULT_CLIENT_ID =
  "604277353553-v1a6o0hh7ihfcg7tkks4qu7ihck51d7t.apps.googleusercontent.com";
const DEFAULT_REDIRECT_URI =
  "https://nimbus-ops.vercel.app/api/admin/peak-shorts/youtube/callback";

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
] as const;

export type PeakShortsYoutubeConfig = Readonly<{
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}>;

export type PeakShortsLiveVideo = Readonly<{
  duration: string | null;
  id: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  title: string;
  viewCount: number | null;
}>;

export type PeakShortsLiveSnapshot = Readonly<{
  analyticsOk: boolean;
  channelId: string;
  handle: string;
  recentVideos: readonly PeakShortsLiveVideo[];
  subscriberCount: number | null;
  title: string;
  videoCount: number | null;
  viewCount: number | null;
}>;

export function getPeakShortsYoutubeConfig(): PeakShortsYoutubeConfig | null {
  const clientId =
    process.env.YOUTUBE_CLIENT_ID?.trim() ||
    process.env.GOOGLE_YT_CLIENT_ID?.trim() ||
    DEFAULT_CLIENT_ID;
  const clientSecret =
    process.env.YOUTUBE_CLIENT_SECRET?.trim() ||
    process.env.GOOGLE_YT_CLIENT_SECRET?.trim() ||
    "";
  const redirectUri =
    process.env.YOUTUBE_REDIRECT_URI?.trim() || DEFAULT_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

export function isPeakShortsYoutubeConfigured() {
  return getPeakShortsYoutubeConfig() !== null;
}

export function peakShortsYoutubeChannelId() {
  return process.env.YOUTUBE_CHANNEL_ID?.trim() || peakShortsChannel.id;
}

export async function isPeakShortsYoutubeConnected() {
  if (process.env.YOUTUBE_REFRESH_TOKEN?.trim()) return true;
  try {
    const stored = await getStoredPeakShortsYoutubeToken();
    return Boolean(stored?.refresh_token);
  } catch {
    return false;
  }
}

export function buildPeakShortsYoutubeAuthUrl(state: string) {
  const config = getPeakShortsYoutubeConfig();
  if (!config) return null;
  const url = new URL(YOUTUBE_AUTH_URL);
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

export async function exchangePeakShortsYoutubeCode(code: string) {
  const config = getPeakShortsYoutubeConfig();
  if (!config) {
    throw new Error("YouTube OAuth is not configured.");
  }
  const body = new URLSearchParams({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch(YOUTUBE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`YouTube token exchange failed: ${detail.slice(0, 240)}`);
  }
  return (await response.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope: string;
    token_type: string;
  };
}

async function resolveRefreshToken() {
  const envToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();
  if (envToken) return envToken;
  const stored = await getStoredPeakShortsYoutubeToken();
  return stored?.refresh_token ?? null;
}

export async function getPeakShortsYoutubeAccessToken() {
  const config = getPeakShortsYoutubeConfig();
  if (!config) {
    throw new Error("YouTube OAuth is not configured.");
  }

  const stored = await getStoredPeakShortsYoutubeToken().catch(() => null);
  if (
    stored?.access_token &&
    stored.access_token_expires_at &&
    Date.parse(stored.access_token_expires_at) > Date.now() + 60_000
  ) {
    return stored.access_token;
  }

  const refreshToken = stored?.refresh_token ?? (await resolveRefreshToken());
  if (!refreshToken) {
    throw new Error("YouTube is not connected.");
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch(YOUTUBE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`YouTube token refresh failed: ${detail.slice(0, 240)}`);
  }
  const tokens = (await response.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
  };

  await savePeakShortsYoutubeTokens({
    accessToken: tokens.access_token,
    expiresInSeconds: tokens.expires_in,
    refreshToken,
    scope: tokens.scope ?? stored?.scope ?? null,
  });

  return tokens.access_token;
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatIsoDuration(iso: string | null | undefined) {
  if (!iso) return null;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

async function fetchAllUploadIds(
  accessToken: string,
  uploadsPlaylistId: string,
) {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL(`${YOUTUBE_API}/playlistItems`);
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("playlistId", uploadsPlaylistId);
    url.searchParams.set("maxResults", "50");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`YouTube playlist fetch failed: ${detail.slice(0, 240)}`);
    }
    const payload = (await response.json()) as {
      items?: Array<{ contentDetails?: { videoId?: string } }>;
      nextPageToken?: string;
    };
    for (const item of payload.items ?? []) {
      const id = item.contentDetails?.videoId;
      if (id) ids.push(id);
    }
    pageToken = payload.nextPageToken;
  } while (pageToken);

  return ids;
}

async function fetchVideosByIds(accessToken: string, ids: readonly string[]) {
  const videos: PeakShortsLiveVideo[] = [];
  for (let index = 0; index < ids.length; index += 50) {
    const chunk = ids.slice(index, index + 50);
    const response = await fetch(
      `${YOUTUBE_API}/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(chunk.join(","))}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`YouTube videos fetch failed: ${detail.slice(0, 240)}`);
    }
    const payload = (await response.json()) as {
      items?: Array<{
        id: string;
        contentDetails?: { duration?: string };
        snippet?: {
          publishedAt?: string;
          title?: string;
          thumbnails?: {
            medium?: { url?: string };
            high?: { url?: string };
            default?: { url?: string };
          };
        };
        statistics?: { viewCount?: string };
      }>;
    };
    for (const item of payload.items ?? []) {
      videos.push({
        id: item.id,
        title: item.snippet?.title?.trim() || "Untitled",
        publishedAt: item.snippet?.publishedAt ?? null,
        thumbnailUrl:
          item.snippet?.thumbnails?.medium?.url ??
          item.snippet?.thumbnails?.high?.url ??
          item.snippet?.thumbnails?.default?.url ??
          null,
        viewCount: asNumber(item.statistics?.viewCount),
        duration: formatIsoDuration(item.contentDetails?.duration),
      });
    }
  }
  return videos.toSorted((a, b) =>
    (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""),
  );
}

export async function fetchPeakShortsLiveSnapshot(): Promise<PeakShortsLiveSnapshot> {
  const accessToken = await getPeakShortsYoutubeAccessToken();
  const channelId = peakShortsYoutubeChannelId();

  const channelResponse = await fetch(
    `${YOUTUBE_API}/channels?part=snippet,statistics,contentDetails&id=${encodeURIComponent(channelId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!channelResponse.ok) {
    const detail = await channelResponse.text();
    throw new Error(`YouTube channel fetch failed: ${detail.slice(0, 240)}`);
  }
  const channelPayload = (await channelResponse.json()) as {
    items?: Array<{
      id: string;
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
      snippet?: {
        customUrl?: string;
        title?: string;
      };
      statistics?: {
        subscriberCount?: string;
        videoCount?: string;
        viewCount?: string;
      };
    }>;
  };
  const channel = channelPayload.items?.[0];
  if (!channel) {
    throw new Error("Peak Shorts channel was not returned by YouTube.");
  }

  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error("Uploads playlist missing for Peak Shorts.");
  }

  const uploadIds = await fetchAllUploadIds(accessToken, uploadsPlaylistId);
  const videos = await fetchVideosByIds(accessToken, uploadIds);

  let analyticsOk = false;
  try {
    const end = new Date();
    const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const startDay = start.toISOString().slice(0, 10);
    const endDay = end.toISOString().slice(0, 10);
    const analyticsResponse = await fetch(
      `${YOUTUBE_ANALYTICS_API}/reports?ids=channel==${encodeURIComponent(channelId)}&startDate=${startDay}&endDate=${endDay}&metrics=views`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    analyticsOk = analyticsResponse.ok;
  } catch {
    analyticsOk = false;
  }

  return {
    analyticsOk,
    channelId: channel.id,
    handle: channel.snippet?.customUrl?.startsWith("@")
      ? channel.snippet.customUrl
      : peakShortsChannel.handle,
    recentVideos: videos,
    subscriberCount: asNumber(channel.statistics?.subscriberCount),
    title: channel.snippet?.title?.trim() || peakShortsChannel.title,
    videoCount: asNumber(channel.statistics?.videoCount),
    viewCount: asNumber(channel.statistics?.viewCount),
  };
}
