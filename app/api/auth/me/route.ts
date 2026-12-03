import { getMissionAuthorization } from "@/lib/server/mission-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const authorization = await getMissionAuthorization();

  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ user: null }, { status: 401 });
  }

  return Response.json({
    user: {
      displayName: authorization.owner.displayName,
      email: authorization.owner.email,
      id: authorization.owner.id,
      role: authorization.owner.role,
      username: authorization.owner.username,
    },
  });
}
