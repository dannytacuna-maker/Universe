import { NextResponse } from "next/server";

import { requireMissionUserApi } from "@/lib/server/mission-auth";
import { isGmailConfigured, isGmailConnected } from "@/lib/server/gmail";
import { getStoredGmailToken } from "@/lib/server/gmail-store";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;

  const configured = isGmailConfigured();
  const connected = configured
    ? await isGmailConnected(gate.owner.id)
    : false;
  const stored = connected
    ? await getStoredGmailToken(gate.owner.id).catch(() => null)
    : null;

  return NextResponse.json({
    configured,
    connected,
    emailAddress: stored?.email_address ?? null,
  });
}
