import { getMissionAuthorization, isSameOriginRequest } from "@/lib/server/mission-auth";
import {
  createUser,
  deleteUser,
  getUserSessionStats,
  listUsers,
  resetMemberAccountData,
  updateUser,
  type NimbusUserRole,
  type NimbusUserWithActivity,
} from "@/lib/server/nimbus-auth-database";
import {
  clearAllMissionRecordsForOwner,
  isMissionDatabaseConfigured,
  summarizeOwnerRecordActivity,
} from "@/lib/server/mission-record-database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return { error: Response.json({ error: "Sign in required." }, { status: 401 }) };
  }
  if (authorization.owner.role !== "admin") {
    return { error: Response.json({ error: "Admin only." }, { status: 403 }) };
  }
  return { owner: authorization.owner };
}

function isRole(value: unknown): value is NimbusUserRole {
  return value === "admin" || value === "member";
}

async function usersWithActivity(): Promise<NimbusUserWithActivity[]> {
  const users = await listUsers();
  const missionReady = isMissionDatabaseConfigured();

  return Promise.all(
    users.map(async (user) => {
      const sessions = await getUserSessionStats(user.id);
      const records = missionReady
        ? await summarizeOwnerRecordActivity(user.id)
        : { collections: [], lastUpdatedAt: null, recordCount: 0 };

      return {
        ...user,
        activity: {
          collections: records.collections,
          lastSeenAt: sessions.lastSeenAt ?? records.lastUpdatedAt,
          recordCount: records.recordCount,
          sessionCount: sessions.sessionCount,
        },
      };
    }),
  );
}

export async function GET() {
  const access = await requireAdmin();
  if ("error" in access && access.error) return access.error;
  const users = await usersWithActivity();
  return Response.json({ users });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const access = await requireAdmin();
  if ("error" in access && access.error) return access.error;

  const body = (await request.json().catch(() => null)) as unknown;
  const username =
    typeof body === "object" &&
    body !== null &&
    "username" in body &&
    typeof (body as { username?: unknown }).username === "string"
      ? (body as { username: string }).username
      : "";
  const email =
    typeof body === "object" &&
    body !== null &&
    "email" in body &&
    typeof (body as { email?: unknown }).email === "string"
      ? (body as { email: string }).email
      : "";
  const password =
    typeof body === "object" &&
    body !== null &&
    "password" in body &&
    typeof (body as { password?: unknown }).password === "string"
      ? (body as { password: string }).password
      : "";
  const displayName =
    typeof body === "object" &&
    body !== null &&
    "displayName" in body &&
    typeof (body as { displayName?: unknown }).displayName === "string"
      ? (body as { displayName: string }).displayName
      : null;
  const role =
    typeof body === "object" &&
    body !== null &&
    "role" in body &&
    isRole((body as { role?: unknown }).role)
      ? (body as { role: NimbusUserRole }).role
      : "member";

  try {
    const user = await createUser({
      displayName,
      email,
      password,
      role,
      username,
    });
    return Response.json({ user }, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Could not create account.";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const access = await requireAdmin();
  if ("error" in access && access.error) return access.error;

  const body = (await request.json().catch(() => null)) as unknown;
  const userId =
    typeof body === "object" &&
    body !== null &&
    "userId" in body &&
    typeof (body as { userId?: unknown }).userId === "string"
      ? (body as { userId: string }).userId
      : "";

  if (!userId) {
    return Response.json({ error: "userId is required." }, { status: 400 });
  }

  const action =
    typeof body === "object" &&
    body !== null &&
    "action" in body &&
    typeof (body as { action?: unknown }).action === "string"
      ? (body as { action: string }).action
      : null;

  if (action === "reset") {
    if (access.owner && userId === access.owner.id) {
      return Response.json(
        { error: "You cannot reset your own admin account." },
        { status: 400 },
      );
    }
    try {
      if (isMissionDatabaseConfigured()) {
        await clearAllMissionRecordsForOwner(userId);
      }
      const user = await resetMemberAccountData(userId);
      return Response.json({ ok: true, user });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Could not reset account.";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  const patch: {
    disabled?: boolean;
    displayName?: string | null;
    email?: string;
    password?: string;
    role?: NimbusUserRole;
    username?: string;
  } = {};

  if (
    typeof body === "object" &&
    body !== null &&
    "disabled" in body &&
    typeof (body as { disabled?: unknown }).disabled === "boolean"
  ) {
    patch.disabled = (body as { disabled: boolean }).disabled;
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "displayName" in body &&
    (typeof (body as { displayName?: unknown }).displayName === "string" ||
      (body as { displayName?: unknown }).displayName === null)
  ) {
    patch.displayName = (body as { displayName: string | null }).displayName;
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "email" in body &&
    typeof (body as { email?: unknown }).email === "string"
  ) {
    patch.email = (body as { email: string }).email;
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "password" in body &&
    typeof (body as { password?: unknown }).password === "string"
  ) {
    patch.password = (body as { password: string }).password;
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "role" in body &&
    isRole((body as { role?: unknown }).role)
  ) {
    patch.role = (body as { role: NimbusUserRole }).role;
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "username" in body &&
    typeof (body as { username?: unknown }).username === "string"
  ) {
    patch.username = (body as { username: string }).username;
  }

  try {
    const user = await updateUser(userId, patch);
    return Response.json({ user });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Could not update account.";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const access = await requireAdmin();
  if ("error" in access && access.error) return access.error;

  const url = new URL(request.url);
  const userId = url.searchParams.get("userId") ?? "";
  if (!userId) {
    return Response.json({ error: "userId is required." }, { status: 400 });
  }

  if (access.owner && userId === access.owner.id) {
    return Response.json(
      { error: "You cannot delete your own admin account." },
      { status: 400 },
    );
  }

  await deleteUser(userId);
  return Response.json({ ok: true });
}
