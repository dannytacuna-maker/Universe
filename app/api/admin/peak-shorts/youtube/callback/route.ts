import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { requireMissionAdminApi } from "@/lib/server/mission-auth";
import { exchangePeakShortsYoutubeCode } from "@/lib/server/peak-shorts-youtube";
import {
  getStoredPeakShortsYoutubeToken,
  savePeakShortsYoutubeTokens,
} from "@/lib/server/peak-shorts-youtube-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const gate = await requireMissionAdminApi();
  if (!gate.ok) return gate.response;

  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const expectedState = request.cookies.get("peak_shorts_yt_oauth_state")?.value;

  const appOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin;
  const done = new URL("/?section=peak-shorts", appOrigin);

  if (error) {
    done.searchParams.set("yt", "denied");
    return NextResponse.redirect(done);
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    done.searchParams.set("yt", "state");
    return NextResponse.redirect(done);
  }

  try {
    const tokens = await exchangePeakShortsYoutubeCode(code);
    const existing = await getStoredPeakShortsYoutubeToken().catch(() => null);
    const refreshToken = tokens.refresh_token ?? existing?.refresh_token;
    if (!refreshToken) {
      done.searchParams.set("yt", "norefresh");
      return NextResponse.redirect(done);
    }

    await savePeakShortsYoutubeTokens({
      accessToken: tokens.access_token,
      expiresInSeconds: tokens.expires_in,
      refreshToken,
      scope: tokens.scope,
    });
    done.searchParams.set("yt", "ok");
  } catch {
    done.searchParams.set("yt", "token");
  }

  const response = NextResponse.redirect(done);
  response.cookies.set("peak_shorts_yt_oauth_state", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
