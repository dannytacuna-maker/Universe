import { NextResponse } from "next/server";

import {
  buildSessionCookieOptions,
  isSameOriginRequest,
  nimbusSessionCookieName,
} from "@/lib/server/mission-auth";
import {
  createSession,
  ensureAdminBootstrap,
  findUserByLogin,
  isNimbusAuthDatabaseConfigured,
  verifyPassword,
} from "@/lib/server/nimbus-auth-database";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  if (!isNimbusAuthDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Nimbus auth is not configured yet." },
      { status: 503 },
    );
  }

  await ensureAdminBootstrap();

  const body = (await request.json().catch(() => null)) as unknown;
  const login =
    typeof body === "object" &&
    body !== null &&
    "login" in body &&
    typeof (body as { login?: unknown }).login === "string"
      ? (body as { login: string }).login.trim()
      : "";
  const password =
    typeof body === "object" &&
    body !== null &&
    "password" in body &&
    typeof (body as { password?: unknown }).password === "string"
      ? (body as { password: string }).password
      : "";

  if (!login || !password) {
    return NextResponse.json(
      { error: "Enter your username or email and password." },
      { status: 400 },
    );
  }

  const user = await findUserByLogin(login);
  if (user === null || user.disabledAt !== null) {
    return NextResponse.json(
      { error: "Those credentials do not match a Nimbus account." },
      { status: 401 },
    );
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return NextResponse.json(
      { error: "Those credentials do not match a Nimbus account." },
      { status: 401 },
    );
  }

  const session = await createSession(user.id);
  const response = NextResponse.json({
    user: {
      displayName: user.displayName,
      email: user.email,
      id: user.id,
      role: user.role,
      username: user.username,
    },
  });
  response.cookies.set(
    nimbusSessionCookieName,
    session.token,
    buildSessionCookieOptions(session.expiresAt),
  );
  return response;
}
