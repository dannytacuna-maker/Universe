import { cookies } from "next/headers";

import {
  ensureAdminBootstrap,
  getUserForSessionToken,
  isNimbusAuthDatabaseConfigured,
  type NimbusUser,
  type NimbusUserRole,
} from "@/lib/server/nimbus-auth-database";

export const legacyMissionOwnerId = "daniel";
export const nimbusSessionCookieName = "nimbus_session";

export type MissionOwner = Readonly<{
  dataResetAt: string | null;
  displayName: string | null;
  email: string;
  id: string;
  role: NimbusUserRole;
  userId: string;
  username: string;
}>;

export type MissionAuthorization = Readonly<{
  authenticated: boolean;
  owner: MissionOwner | null;
}>;

function toOwner(user: NimbusUser): MissionOwner {
  return {
    dataResetAt: user.dataResetAt,
    displayName: user.displayName,
    email: user.email,
    id: user.id,
    role: user.role,
    userId: user.id,
    username: user.username,
  };
}

export function isMissionAuthConfigured() {
  return isNimbusAuthDatabaseConfigured();
}

export async function requireMissionUserApi(): Promise<
  | { ok: true; owner: NonNullable<MissionAuthorization["owner"]> }
  | { ok: false; response: Response }
> {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return {
      ok: false,
      response: Response.json({ error: "Sign in required." }, { status: 401 }),
    };
  }
  return { ok: true, owner: authorization.owner };
}

export async function requireMissionAdminApi(): Promise<
  | { ok: true; owner: NonNullable<MissionAuthorization["owner"]> }
  | { ok: false; response: Response }
> {
  const gate = await requireMissionUserApi();
  if (!gate.ok) return gate;
  if (gate.owner.role !== "admin") {
    return {
      ok: false,
      response: Response.json({ error: "Admin only." }, { status: 403 }),
    };
  }
  return { ok: true, owner: gate.owner };
}

export async function getMissionAuthorization(): Promise<MissionAuthorization> {
  if (!isMissionAuthConfigured()) {
    return { authenticated: false, owner: null };
  }

  try {
    await ensureAdminBootstrap();
  } catch (error: unknown) {
    console.error("Nimbus auth bootstrap failed.", error);
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(nimbusSessionCookieName)?.value;
    if (token === undefined || token.length === 0) {
      return { authenticated: false, owner: null };
    }

    const user = await getUserForSessionToken(token);
    if (user === null) {
      return { authenticated: false, owner: null };
    }

    return {
      authenticated: true,
      owner: toOwner(user),
    };
  } catch (error: unknown) {
    console.error("Nimbus session lookup failed.", error);
    return { authenticated: false, owner: null };
  }
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  return origin === null || origin === new URL(request.url).origin;
}

export function buildSessionCookieOptions(expiresAt: string) {
  return {
    expires: new Date(expiresAt),
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
}
