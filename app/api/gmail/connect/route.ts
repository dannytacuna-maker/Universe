import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";

import { requireMissionUserApi } from "@/lib/server/mission-auth";
import {
  buildGmailAuthUrl,
  isGmailConfigured,
} from "@/lib/server/gmail";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;

  if (!isGmailConfigured()) {
    return NextResponse.json(
      {
        error:
          "Set GMAIL_CLIENT_SECRET or YOUTUBE_CLIENT_SECRET on Vercel, then redeploy.",
      },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const authUrl = buildGmailAuthUrl(state);
  if (!authUrl) {
    return NextResponse.json(
      { error: "Could not build Gmail auth URL." },
      { status: 500 },
    );
  }

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("nimbus_gmail_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
  response.cookies.set("nimbus_gmail_oauth_user", gate.owner.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
  return response;
}
