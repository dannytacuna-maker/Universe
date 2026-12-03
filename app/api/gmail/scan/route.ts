import { NextResponse } from "next/server";

import { requireMissionUserApi } from "@/lib/server/mission-auth";
import { isGmailConfigured, scanGmailInbox } from "@/lib/server/gmail";

export const runtime = "nodejs";

export async function POST() {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;

  if (!isGmailConfigured()) {
    return NextResponse.json(
      { error: "Gmail OAuth is not configured." },
      { status: 503 },
    );
  }

  try {
    const result = await scanGmailInbox(gate.owner.id);
    return NextResponse.json({
      brief: result.brief,
      emailAddress: result.emailAddress,
      homework: result.homework,
      ok: true,
    });
  } catch (caught: unknown) {
    const message =
      caught instanceof Error ? caught.message : "Gmail scan failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
