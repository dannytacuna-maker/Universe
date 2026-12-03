import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { requireMissionUserApi } from "@/lib/server/mission-auth";
import {
  exchangeGmailCode,
  fetchGmailProfileEmail,
} from "@/lib/server/gmail";
import {
  getStoredGmailToken,
  saveGmailTokens,
} from "@/lib/server/gmail-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;

  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const expectedState = request.cookies.get("nimbus_gmail_oauth_state")?.value;
  const oauthUser = request.cookies.get("nimbus_gmail_oauth_user")?.value;

  const appOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin;
  const done = new URL("/?section=settings", appOrigin);

  if (error) {
    done.searchParams.set("gmail", "denied");
    return NextResponse.redirect(done);
  }

  if (
    !code ||
    !state ||
    !expectedState ||
    state !== expectedState ||
    oauthUser !== gate.owner.id
  ) {
    done.searchParams.set("gmail", "state");
    return NextResponse.redirect(done);
  }

  try {
    const tokens = await exchangeGmailCode(code);
    const existing = await getStoredGmailToken(gate.owner.id).catch(() => null);
    const refreshToken = tokens.refresh_token ?? existing?.refresh_token;
    if (!refreshToken) {
      done.searchParams.set("gmail", "norefresh");
      return NextResponse.redirect(done);
    }

    let emailAddress = existing?.email_address ?? null;
    try {
      emailAddress =
        (await fetchGmailProfileEmail(tokens.access_token)) ?? emailAddress;
    } catch {
      // Profile lookup is optional at connect time.
    }

    await saveGmailTokens({
      accessToken: tokens.access_token,
      emailAddress,
      expiresInSeconds: tokens.expires_in,
      refreshToken,
      scope: tokens.scope,
      userId: gate.owner.id,
    });
    done.searchParams.set("gmail", "ok");
  } catch {
    done.searchParams.set("gmail", "token");
  }

  const response = NextResponse.redirect(done);
  response.cookies.set("nimbus_gmail_oauth_state", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set("nimbus_gmail_oauth_user", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
