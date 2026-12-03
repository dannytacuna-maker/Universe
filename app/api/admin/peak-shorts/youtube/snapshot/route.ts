import { NextResponse } from "next/server";

import { requireMissionAdminApi } from "@/lib/server/mission-auth";
import {
  fetchPeakShortsLiveSnapshot,
  isPeakShortsYoutubeConfigured,
  isPeakShortsYoutubeConnected,
} from "@/lib/server/peak-shorts-youtube";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionAdminApi();
  if (!gate.ok) return gate.response;

  if (!isPeakShortsYoutubeConfigured()) {
    return NextResponse.json(
      { error: "Set YOUTUBE_CLIENT_SECRET on Vercel first." },
      { status: 503 },
    );
  }
  if (!(await isPeakShortsYoutubeConnected())) {
    return NextResponse.json(
      { error: "Connect YouTube first." },
      { status: 401 },
    );
  }

  try {
    const snapshot = await fetchPeakShortsLiveSnapshot();
    return NextResponse.json({ snapshot });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "YouTube snapshot failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
