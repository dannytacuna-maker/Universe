import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  isSameOriginRequest,
  nimbusSessionCookieName,
} from "@/lib/server/mission-auth";
import { deleteSessionByToken } from "@/lib/server/nimbus-auth-database";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(nimbusSessionCookieName)?.value;
  if (token !== undefined) {
    await deleteSessionByToken(token);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(nimbusSessionCookieName, "", {
    expires: new Date(0),
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}
