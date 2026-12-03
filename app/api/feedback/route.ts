import { getMissionAuthorization, isSameOriginRequest } from "@/lib/server/mission-auth";
import {
  archiveFeedback,
  createFeedback,
  listFeedbackInbox,
  markFeedbackRead,
  type FeedbackKind,
} from "@/lib/server/nimbus-auth-database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isFeedbackKind(value: unknown): value is FeedbackKind {
  return (
    value === "message" ||
    value === "suggestion" ||
    value === "issue" ||
    value === "section-request"
  );
}

export async function GET() {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  if (authorization.owner.role !== "admin") {
    return Response.json({ error: "Admin only." }, { status: 403 });
  }

  const items = await listFeedbackInbox();
  return Response.json({ items });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const kind =
    typeof body === "object" && body !== null && "kind" in body
      ? (body as { kind?: unknown }).kind
      : "message";
  const message =
    typeof body === "object" &&
    body !== null &&
    "body" in body &&
    typeof (body as { body?: unknown }).body === "string"
      ? (body as { body: string }).body
      : "";
  const subject =
    typeof body === "object" &&
    body !== null &&
    "subject" in body &&
    typeof (body as { subject?: unknown }).subject === "string"
      ? (body as { subject: string }).subject
      : null;

  if (!isFeedbackKind(kind)) {
    return Response.json({ error: "Invalid feedback kind." }, { status: 400 });
  }

  try {
    const id = await createFeedback({
      body: message,
      fromUserId: authorization.owner.id,
      kind,
      subject,
    });
    return Response.json({ id }, { status: 201 });
  } catch (error: unknown) {
    const detail =
      error instanceof Error ? error.message : "Could not send feedback.";
    return Response.json({ error: detail }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  if (authorization.owner.role !== "admin") {
    return Response.json({ error: "Admin only." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const id =
    typeof body === "object" &&
    body !== null &&
    "id" in body &&
    typeof (body as { id?: unknown }).id === "string"
      ? (body as { id: string }).id
      : "";
  const action =
    typeof body === "object" &&
    body !== null &&
    "action" in body &&
    typeof (body as { action?: unknown }).action === "string"
      ? (body as { action: string }).action
      : "";

  if (!id) {
    return Response.json({ error: "id is required." }, { status: 400 });
  }

  if (action === "read") {
    await markFeedbackRead(id);
    return Response.json({ ok: true });
  }
  if (action === "archive") {
    await archiveFeedback(id);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
