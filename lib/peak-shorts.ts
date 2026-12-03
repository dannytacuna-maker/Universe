export const peakShortsChannel = {
  handle: "@PeakShortsRanked",
  id: "UCEv9XZpSwJMffYutdIY8wsw",
  title: "Peak Shorts",
} as const;

export type PeakShortsVideoStatus =
  | "draft"
  | "needs_sound"
  | "approved"
  | "scheduled"
  | "live"
  | "rejected";

export type PeakShortsVideo = Readonly<{
  /** HTTPS or same-origin MP4 for the drawer player (not a YouTube embed). */
  assetUrl: string | null;
  category: string | null;
  clipIds: readonly string[];
  createdAt: string;
  description: string;
  id: string;
  rankingLabels: readonly string[];
  scheduledAt: string | null;
  source: "manual" | "pipeline";
  status: PeakShortsVideoStatus;
  thumbnailUrl: string | null;
  title: string;
  updatedAt: string;
  youtubeId: string | null;
}>;

export type PeakShortsOverview = Readonly<{
  awaitingApproval: number;
  lastPosts: readonly PeakShortsVideo[];
  scheduled: number;
  subscriberCount: number;
  viewCountApprox: number;
}>;

export const peakShortsStatusLabels = {
  approved: "Approved",
  draft: "Draft",
  live: "Live",
  needs_sound: "Needs sound",
  rejected: "Rejected",
  scheduled: "Scheduled",
} as const satisfies Record<PeakShortsVideoStatus, string>;

export const peakShortsRules = [
  "No movie, TV, news, celebrity, or music-label content.",
  "No close-up child faces.",
  "No GTA 6 trailers, marketing, or leaks.",
  "No reused clips (check ranking_used_clips).",
  "No em-dashes in anything published.",
  "Trending sounds: Daniel adds in the app — send file, do not auto-upload.",
] as const;

/** Cold empty fallback only — product desk prefers Neon + YouTube. */
export const peakShortsSampleQueue: readonly PeakShortsVideo[] = [];

export function buildPeakShortsOverview(
  queue: readonly PeakShortsVideo[] = peakShortsSampleQueue,
): PeakShortsOverview {
  return {
    subscriberCount: 54,
    viewCountApprox: 52_000,
    awaitingApproval: queue.filter(
      (video) => video.status === "draft" || video.status === "needs_sound",
    ).length,
    scheduled: queue.filter((video) => video.status === "scheduled").length,
    lastPosts: queue.filter((video) => video.status === "live").slice(0, 5),
  };
}

export function youtubeStudioUrl(videoId: string | null) {
  if (!videoId) return null;
  return `https://studio.youtube.com/video/${videoId}/edit`;
}

export function youtubeWatchUrl(videoId: string | null) {
  if (!videoId) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}
