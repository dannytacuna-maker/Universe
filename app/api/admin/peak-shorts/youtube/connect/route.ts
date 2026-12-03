import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";

import { requireMissionAdminApi } from "@/lib/server/mission-auth";
import {
  buildPeakShortsYoutubeAuthUrl,
  isPeakShortsYoutubeConfigured,
} from "@/lib/server/peak-shorts-youtube";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionAdminApi();
  if (!gate.ok) return gate.response;

  if (!isPeakShortsYoutubeConfigured()) {
    return NextResponse.json(
      {
        error:
          "Set YOUTUBE_CLIENT_SECRET on Vercel (Production), then redeploy.",
      },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const authUrl = buildPeakShortsYoutubeAuthUrl(state);
  if (!authUrl) {
    return NextResponse.json(
      { error: "Could not build YouTube auth URL." },
      { status: 500 },
    );
  }

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("peak_shorts_yt_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
  return response;
}
