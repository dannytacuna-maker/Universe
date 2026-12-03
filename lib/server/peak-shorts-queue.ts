import { readFileSync } from "node:fs";
import path from "node:path";

import {
  type PeakShortsVideo,
  type PeakShortsVideoStatus,
} from "@/lib/peak-shorts";

/** Bundled sample — never assign as a product `assetUrl`. */
export const PEAK_SHORTS_SAMPLE_ASSET =
  "/peak-shorts/sample-aura-v1.mp4";

export type PeakShortsRawQueueItem = Readonly<{
  assetUrl?: string | null;
  category?: string;
  duration?: number;
  file?: string | null;
  order?: number;
  preview?: string | null;
  publishAt?: string | null;
  status?: string;
  status_note?: string;
  title?: string;
  video_id?: string | null;
}>;

export type PeakShortsQueueSnapshot = Readonly<{
  channel: string;
  items: readonly PeakShortsVideo[];
  scheduleSlots: readonly string[];
  source: "neon" | "seed";
  syncedAt: string | null;
  timezone: string;
}>;

export function isRealPeakShortsAssetUrl(url: string | null | undefined) {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed === PEAK_SHORTS_SAMPLE_ASSET) return false;
  if (trimmed.includes("sample-aura-v1.mp4")) return false;
  return trimmed.startsWith("http://") || trimmed.startsWith("https://");
}

function mapQueueStatus(raw: string | undefined): PeakShortsVideoStatus {
  switch (raw) {
    case "scheduled":
      return "scheduled";
    case "public":
    case "uploaded":
      return "live";
    case "dropped":
    case "deleted":
      return "rejected";
    case "pending":
      return "needs_sound";
    case "draft":
      return "draft";
    default:
      return "approved";
  }
}

function assetUrlForItem(item: PeakShortsRawQueueItem): string | null {
  if (typeof item.assetUrl === "string") {
    const url = item.assetUrl.trim();
    if (isRealPeakShortsAssetUrl(url)) return url;
  }
  return null;
}

/** Past "scheduled" publish times are already due — treat as live. */
export function reconcilePeakShortsStatus(
  status: PeakShortsVideoStatus,
  scheduledAt: string | null,
  now: Date = new Date(),
): PeakShortsVideoStatus {
  if (status !== "scheduled" || !scheduledAt) return status;
  const when = Date.parse(scheduledAt);
  if (!Number.isFinite(when)) return status;
  if (when <= now.getTime()) return "live";
  return "scheduled";
}

export function mapRawQueueItemToVideo(
  item: PeakShortsRawQueueItem,
  index: number,
  now: Date = new Date(),
): PeakShortsVideo {
  const category = item.category?.trim() || `item-${index}`;
  const scheduledAt = item.publishAt ?? null;
  const status = reconcilePeakShortsStatus(
    mapQueueStatus(item.status),
    scheduledAt,
    now,
  );
  const stamp = now.toISOString();
  return {
    assetUrl: assetUrlForItem(item),
    category,
    clipIds: [],
    createdAt: stamp,
    description: item.status_note?.trim() || "",
    id: `ps-queue-${category}-${item.order ?? index}`,
    rankingLabels: [],
    scheduledAt,
    source: "pipeline",
    status,
    thumbnailUrl: null,
    title: item.title?.trim() || category,
    updatedAt: stamp,
    youtubeId: item.video_id ?? null,
  };
}

function loadSeedFile(): {
  channel?: string;
  items?: PeakShortsRawQueueItem[];
  schedule_plan?: { slots_local?: string[]; timezone?: string };
  timezone?: string;
} | null {
  try {
    const seedPath = path.join(
      process.cwd(),
      "lib",
      "server",
      "peak-shorts-upload-queue.seed.json",
    );
    const raw = readFileSync(seedPath, "utf8");
    return JSON.parse(raw) as {
      channel?: string;
      items?: PeakShortsRawQueueItem[];
      schedule_plan?: { slots_local?: string[]; timezone?: string };
      timezone?: string;
    };
  } catch {
    return null;
  }
}

export function buildQueueSnapshotFromRaw(input: {
  channel?: string;
  items: readonly PeakShortsRawQueueItem[];
  scheduleSlots?: readonly string[];
  source: "neon" | "seed";
  syncedAt?: string | null;
  timezone?: string;
  now?: Date;
}): PeakShortsQueueSnapshot {
  const now = input.now ?? new Date();
  const videos = input.items
    .map((item, index) => mapRawQueueItemToVideo(item, index, now))
    .filter((video) => video.status !== "rejected")
    .sort((left, right) => {
      const leftKey = left.scheduledAt ?? left.updatedAt;
      const rightKey = right.scheduledAt ?? right.updatedAt;
      return rightKey.localeCompare(leftKey);
    });

  return {
    channel: input.channel ?? "@PeakShortsRanked",
    items: videos,
    scheduleSlots:
      input.scheduleSlots ?? ["11:00", "13:00", "16:00", "18:00", "21:00"],
    source: input.source,
    syncedAt: input.syncedAt ?? null,
    timezone: input.timezone ?? "Europe/Madrid",
  };
}

export function loadPeakShortsSeedQueue(
  now: Date = new Date(),
): PeakShortsQueueSnapshot {
  const seed = loadSeedFile();
  const items = seed?.items ?? [];
  return buildQueueSnapshotFromRaw({
    channel: seed?.channel,
    items,
    now,
    scheduleSlots: seed?.schedule_plan?.slots_local,
    source: "seed",
    syncedAt: null,
    timezone: seed?.timezone ?? seed?.schedule_plan?.timezone,
  });
}

/** Waiting = future schedule or unfinished pipeline (never past scheduled). */
export function waitingVideosFromSnapshot(
  snapshot: PeakShortsQueueSnapshot,
  now: Date = new Date(),
): PeakShortsVideo[] {
  return snapshot.items.filter((video) => {
    const status = reconcilePeakShortsStatus(
      video.status,
      video.scheduledAt,
      now,
    );
    if (status === "live" || status === "rejected") return false;
    if (status === "scheduled") {
      if (!video.scheduledAt) return true;
      const when = Date.parse(video.scheduledAt);
      return Number.isFinite(when) && when > now.getTime();
    }
    return (
      status === "draft" ||
      status === "needs_sound" ||
      status === "approved"
    );
  });
}

/** @deprecated use waitingVideosFromSnapshot */
export function pipelineVideosFromSnapshot(
  snapshot: PeakShortsQueueSnapshot,
): PeakShortsVideo[] {
  return waitingVideosFromSnapshot(snapshot);
}

export function forceLiveIfOnChannel(
  video: PeakShortsVideo,
  youtubeIds: ReadonlySet<string>,
): PeakShortsVideo {
  if (video.youtubeId && youtubeIds.has(video.youtubeId)) {
    if (video.status === "live") return video;
    return { ...video, status: "live" };
  }
  return video;
}
