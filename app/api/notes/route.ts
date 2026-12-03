import { getMissionAuthorization, isSameOriginRequest } from "@/lib/server/mission-auth";
import {
  getUserNotes,
  saveUserNotes,
} from "@/lib/server/nimbus-auth-database";
import {
  type NimbusNote,
  nimbusNoteTones,
} from "@/lib/nimbus-notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isNimbusNote(value: unknown): value is NimbusNote {
  if (typeof value !== "object" || value === null) return false;
  const note = value as Partial<NimbusNote>;
  return (
    typeof note.id === "string" &&
    typeof note.body === "string" &&
    typeof note.createdAt === "string" &&
    typeof note.updatedAt === "string" &&
    typeof note.order === "number" &&
    typeof note.tone === "string" &&
    (nimbusNoteTones as readonly string[]).includes(note.tone)
  );
}

export async function GET() {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const notes = await getUserNotes(authorization.owner.id);
  return Response.json({ notes });
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const notes =
    typeof body === "object" &&
    body !== null &&
    "notes" in body &&
    Array.isArray((body as { notes?: unknown }).notes)
      ? (body as { notes: unknown[] }).notes
      : null;

  if (notes === null || !notes.every(isNimbusNote)) {
    return Response.json({ error: "Invalid notes payload." }, { status: 400 });
  }

  await saveUserNotes(authorization.owner.id, notes);
  return Response.json({ ok: true });
}
