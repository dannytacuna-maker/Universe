import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { requireMissionUserApi, isSameOriginRequest } from "@/lib/server/mission-auth";
import {
  clearGmailTokens,
  getGmailBrief,
  updateGmailHomeworkStatus,
} from "@/lib/server/gmail-store";
import { isGmailConnected } from "@/lib/server/gmail";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;

  const connected = await isGmailConnected(gate.owner.id);
  const brief = await getGmailBrief(gate.owner.id);
  return NextResponse.json({
    connected,
    ...brief,
  });
}

export async function PATCH(request: NextRequest) {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    proposalId?: string;
    status?: "approved" | "rejected";
  } | null;

  if (
    !body?.proposalId ||
    (body.status !== "approved" && body.status !== "rejected")
  ) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const updated = await updateGmailHomeworkStatus(
    gate.owner.id,
    body.proposalId,
    body.status,
  );
  if (!updated) {
    return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
  }
  return NextResponse.json({ proposal: updated });
}

export async function DELETE(request: NextRequest) {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  }

  await clearGmailTokens(gate.owner.id);
  return NextResponse.json({ ok: true });
}
