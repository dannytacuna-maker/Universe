import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  isSameOriginRequest,
  requireMissionAdminApi,
} from "@/lib/server/mission-auth";
import {
  cancelPeakShortsJob,
  claimNextPeakShortsJob,
  completePeakShortsJob,
  getPeakShortsProductionState,
  listPeakShortsJobs,
  setPeakShortsProductionPaused,
} from "@/lib/server/peak-shorts-jobs-store";
import { runPeakShortsDailyEnqueue } from "@/lib/server/peak-shorts-production";

export const runtime = "nodejs";

function workerAuthorized(request: NextRequest) {
  const secret = process.env.PEAK_SHORTS_WORKER_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  return header.slice("Bearer ".length) === secret;
}

/** Admin + producer: list jobs / production state. */
export async function GET(request: NextRequest) {
  const asWorker = workerAuthorized(request);
  if (!asWorker) {
    const gate = await requireMissionAdminApi();
    if (!gate.ok) return gate.response;
  }

  const [jobs, production] = await Promise.all([
    listPeakShortsJobs(),
    getPeakShortsProductionState(),
  ]);
  return NextResponse.json({ jobs, production });
}

/**
 * Producer claim / complete, or admin pause / cancel / force-enqueue.
 * Worker: Authorization Bearer PEAK_SHORTS_WORKER_SECRET
 * Admin: session cookie + same origin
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
    action?: string;
    error?: string;
    jobId?: string;
    paused?: boolean;
  } | null;

  const action = body?.action;
  if (!action) {
    return NextResponse.json({ error: "Missing action." }, { status: 400 });
  }

  switch (action) {
    case "claim": {
      const job = await claimNextPeakShortsJob();
      return NextResponse.json({ job });
    }
    case "complete": {
      if (!body?.jobId) {
        return NextResponse.json({ error: "jobId required." }, { status: 400 });
      }
      await completePeakShortsJob(body.jobId, {
        status: "done",
        error: null,
      });
      return NextResponse.json({ ok: true });
    }
    case "fail": {
      if (!body?.jobId) {
        return NextResponse.json({ error: "jobId required." }, { status: 400 });
      }
      await completePeakShortsJob(body.jobId, {
        status: "failed",
        error: body.error ?? "Producer failed.",
      });
      return NextResponse.json({ ok: true });
    }
    case "cancel": {
      if (!asWorker) {
        // admin only path already gated
      }
      if (!body?.jobId) {
        return NextResponse.json({ error: "jobId required." }, { status: 400 });
      }
      await cancelPeakShortsJob(body.jobId);
      return NextResponse.json({ ok: true });
    }
    case "pause": {
      if (asWorker) {
        return NextResponse.json({ error: "Admin only." }, { status: 403 });
      }
      const production = await setPeakShortsProductionPaused(
        body.paused !== false,
      );
      return NextResponse.json({ production });
    }
    case "resume": {
      if (asWorker) {
        return NextResponse.json({ error: "Admin only." }, { status: 403 });
      }
      const production = await setPeakShortsProductionPaused(false);
      return NextResponse.json({ production });
    }
    case "enqueue-now": {
      if (asWorker) {
        return NextResponse.json({ error: "Admin only." }, { status: 403 });
      }
      const result = await runPeakShortsDailyEnqueue();
      return NextResponse.json({ ok: true, ...result });
    }
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
}
