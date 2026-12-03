import { convertToModelMessages, type UIMessage } from "ai";
import { z } from "zod";

import {
  emptyNimbusOsContextPack,
  NIMBUS_ASSISTANT_ADMIN_ONLY,
  nimbusOsContextPackSchema,
} from "@/lib/nimbus-assistant";
import { pruneOlderChatImages } from "@/lib/nimbus-assistant-images";
import { createNimbusAssistantStream } from "@/lib/server/nimbus-assistant-chat";
import {
  getMissionAuthorization,
  isSameOriginRequest,
} from "@/lib/server/mission-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 90;

const privateHeaders = {
  "Cache-Control": "private, no-store",
} as const;

const chatRequestSchema = z.object({
  context: nimbusOsContextPackSchema.optional(),
  id: z.string().optional(),
  messages: z.array(z.unknown()).min(1),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json(
      { error: "Invalid origin." },
      { headers: privateHeaders, status: 403 },
    );
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json(
      { error: "Sign in required." },
      { headers: privateHeaders, status: 401 },
    );
  }

  if (
    NIMBUS_ASSISTANT_ADMIN_ONLY &&
    authorization.owner.role !== "admin"
  ) {
    return Response.json(
      { error: "Nimbus assistant is not enabled for this account." },
      { headers: privateHeaders, status: 403 },
    );
  }

  const role = authorization.owner.role;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON body." },
      { headers: privateHeaders, status: 400 },
    );
  }

  const parsed = chatRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid chat payload." },
      { headers: privateHeaders, status: 400 },
    );
  }

  const contextParsed = nimbusOsContextPackSchema.safeParse(
    parsed.data.context ?? emptyNimbusOsContextPack(),
  );
  if (!contextParsed.success) {
    console.warn(
      "Nimbus assistant received invalid context pack; using empty pack.",
      contextParsed.error.flatten(),
    );
  }
  const context = contextParsed.success
    ? contextParsed.data
    : emptyNimbusOsContextPack();

  try {
    const uiMessages = pruneOlderChatImages(
      parsed.data.messages as UIMessage[],
    );
    const modelMessages = await convertToModelMessages(uiMessages);
    const result = createNimbusAssistantStream({
      context,
      messages: modelMessages,
      role,
    });

    return result.toUIMessageStreamResponse({
      headers: privateHeaders,
    });
  } catch (error: unknown) {
    console.error("Nimbus assistant chat failed.", error);
    const detail =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : "Nimbus could not answer right now.";
    return Response.json(
      { error: detail },
      { headers: privateHeaders, status: 500 },
    );
  }
}
