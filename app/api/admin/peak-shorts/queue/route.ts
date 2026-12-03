import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { buildPeakShortsOverview } from "@/lib/peak-shorts";
import {
  isSameOriginRequest,
  requireMissionAdminApi,
} from "@/lib/server/mission-auth";
import {
  waitingVideosFromSnapshot,
  type PeakShortsRawQueueItem,
} from "@/lib/server/peak-shorts-queue";
import {
  getStoredPeakShortsQueue,
  savePeakShortsQueue,
} from "@/lib/server/peak-shorts-queue-store";

export const runtime = "nodejs";

function workerAuthorized(request: NextRequest) {
  const secret = process.env.PEAK_SHORTS_WORKER_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  return header.slice("Bearer ".length) === secret;
}

/** Admin queue — reconciled (past scheduled → live). */
export async function GET() {
  const gate = await requireMissionAdminApi();
  if (!gate.ok) return gate.response;

  const snapshot = await getStoredPeakShortsQueue();
  const waiting = waitingVideosFromSnapshot(snapshot);
  const liveFromQueue = snapshot.items.filter(
    (video) => video.status === "live",
  );

  return NextResponse.json({
    overview: buildPeakShortsOverview(snapshot.items),
    liveFromQueue,
    pipeline: waiting,
    queue: snapshot.items,
    scheduleSlots: snapshot.scheduleSlots,
    source: snapshot.source,
    syncedAt: snapshot.syncedAt,
    timezone: snapshot.timezone,
    waiting,
  });
}

/**
 * Worker sync: POST upload_queue.json body (or { items, scheduleSlots, … }).
 * Auth: admin session (same-origin) OR Bearer PEAK_SHORTS_WORKER_SECRET.
 * Include HTTPS `assetUrl` per item for real MP4 drawer playback.
 */
export async function POST(request: NextRequest) {
  const asWorker = workerAuthorized(request);
  if (!asWorker) {
    const gate = await requireMissionAdminApi();
    if (!gate.ok) return gate.response;
    if (!isSameOriginRequest(request)) {
      return NextResponse.json({ error: "Bad origin." }, { status: 403 });
    }
  }

  const body = (await request.json().catch(() => null)) as {
    channel?: string;
    items?: PeakShortsRawQueueItem[];
    scheduleSlots?: string[];
    schedule_plan?: { slots_local?: string[]; timezone?: string };
    timezone?: string;
  } | null;

  if (!body || !Array.isArray(body.items)) {
    return NextResponse.json(
      { error: "Expected JSON with an items array (upload_queue shape)." },
      { status: 400 },
    );
  }

  try {
    const snapshot = await savePeakShortsQueue({
      channel: body.channel,
      items: body.items,
      scheduleSlots: body.scheduleSlots ?? body.schedule_plan?.slots_local,
      timezone: body.timezone ?? body.schedule_plan?.timezone,
    });
    return NextResponse.json({
      ok: true,
      count: snapshot.items.length,
      source: snapshot.source,
      syncedAt: snapshot.syncedAt,
      waiting: waitingVideosFromSnapshot(snapshot).length,
    });
  } catch (caught: unknown) {
    const message =
      caught instanceof Error ? caught.message : "Could not save queue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
