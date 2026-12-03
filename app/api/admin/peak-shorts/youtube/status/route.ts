import { NextResponse } from "next/server";

import { requireMissionAdminApi } from "@/lib/server/mission-auth";
import {
  isPeakShortsYoutubeConfigured,
  isPeakShortsYoutubeConnected,
  peakShortsYoutubeChannelId,
} from "@/lib/server/peak-shorts-youtube";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionAdminApi();
  if (!gate.ok) return gate.response;

  return NextResponse.json({
    channelId: peakShortsYoutubeChannelId(),
    configured: isPeakShortsYoutubeConfigured(),
    connected: await isPeakShortsYoutubeConnected(),
  });
}
