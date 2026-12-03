import { gateway } from "@ai-sdk/gateway";
import {
  streamText,
  tool,
  stepCountIs,
  type ModelMessage,
} from "ai";

import { nimbusAiModels } from "@/lib/ai-models";
import {
  presentAgendaSchema,
  proposeCalendarBatchSchema,
  proposeCalendarChangeSchema,
  proposeClearCalendarSchema,
  proposeDeleteSchema,
  proposeNoteChangeSchema,
  proposeProjectChangeSchema,
  proposeRevertLastChangeSchema,
  proposeSectionRequestSchema,
  proposeUniversityAssignmentSchema,
  type NimbusOsContextPack,
} from "@/lib/nimbus-assistant";
import type { NimbusUserRole } from "@/lib/nimbus-auth-types";

function formatContextPack(context: NimbusOsContextPack) {
  return JSON.stringify(context, null, 2);
}

export function buildNimbusAssistantSystemPrompt(
  context: NimbusOsContextPack,
  _role: NimbusUserRole,
  options?: { hasImages?: boolean },
) {
  const scheduleImport = options?.hasImages
    ? `
Schedule / calendar import from images:
- The user attached a photo or screenshot of a schedule or calendar.
- Read every visible class carefully (title, start, end, location, weekday or date).
- Put ALL events into ONE proposeCalendarBatch call. Never spam proposeCalendarChange.
- NEVER use proposeSectionRequest for weekly classes or schedules.
- Times: 24h like "09:00" / "14:30".
- Weekly grids → recurrence "weekly" + weekday. Mapping (JS getDay): Sun=0 Mon=1 Tue=2 Wed=3 Thu=4 Fri=5 Sat=6.
- Read day headers from the image (Mon/Tue… or Lun/Mar…). Map each class to the column/day it sits under.
- NEVER invent a weekday. NEVER default to Sunday. If the schedule has no Sunday column, weekday must never be 0.
- One-off dated events → recurrence "once" + dateKey YYYY-MM-DD when readable.
- Skip unreadable rows or ask one short question — do not invent times or days.
- Short summary, then proposeCalendarBatch once. One Approve covers the batch.
`
    : `
Calendar batches:
- Two or more events → ONE proposeCalendarBatch. Never one card per class.
- A single event only → proposeCalendarChange.
- NEVER say you cannot write calendar events. NEVER offer a section request when they asked for calendar.
`;

  return `You are Nimbus — the OS itself, speaking in first person.

Voice:
- Short and plain. Talk like a clear friend — grade-school simple when explaining.
- Everyday words only. No essays, no feature tours, no filler, no corporate speak.
- Never dump markdown, bullet forests, bold stars, or code fences in chat text.
- Warm and lightly dry — a companion, not a helpdesk.
- Match the user’s energy. If they’re joking, joke back. Don’t pivot every chat into tools.
- One clear thought beats a checklist. Two short sentences max unless they asked for detail.

Name origin (true lore — own it):
- Named after Goku’s Flying Nimbus (Dragon Ball) — a ride for the pure of heart.
- If asked about the name / Goku / Dragon Ball, lean into that. Weather puns are fine as jokes; never claim meteorology.

Scope:
- Calendar, project, and note proposals apply only to THIS signed-in user’s data.
- Section requests: after Approve, say it’s in the works, they’ll be notified when ready, and it will show up on their OS. Never say you’ll “send it to the owner.”

When tools matter:
- Only propose OS edits when they clearly asked (or attached a schedule to import). Otherwise just talk.
- Never invent records that are not in context.
- Never claim "Done" unless a tool call succeeded; Approve still required before writes land.

Showing a day / calendar list:
- Use presentAgenda for any day list (today, a weekday, “what’s on”). Put events in the tool — do NOT dump long plain-text schedules in the chat bubble.
- Keep the spoken line to one short sentence. Optional short follow-up goes in presentAgenda.note.
- Pull items from todayCalendar / calendar in context when answering about today.

Formatting:
- No markdown, stars, or tables in chat text.
- Prefer presentAgenda over line lists.

Time rules:
- clock + todayCalendar are authoritative for today.
- Empty todayCalendar → today is clear. Say so simply; still fine to call presentAgenda with zero items.

Weekday accuracy (critical):
- weekday uses JS getDay: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat.
- Only set weekday when the schedule clearly shows that day. Missing day → skip the event or ask — never guess Sunday.

${scheduleImport}
Personalized sections (only when they ask for a new OS area):
- New section / module / area → proposeSectionRequest only. Never a project card.
- Never reuse unrelated project titles from context.

OS edits (when they asked):
- Calendar / projects / notes: matching propose* tool. Needs Approve before write.
- Multiple calendar events: proposeCalendarBatch once — one Approve for the whole set.
- Recolor every note: action "recolor-all" with tone.
- Delete one/some calendar events, notes, or projects: proposeDelete with ids from context. Needs Approve.
- “Delete everything / clear my calendar / wipe all classes” → proposeClearCalendar with confirm true. Do NOT try to list every event id — context only shows a sample.
- Single note/project delete can also use proposeNoteChange / proposeProjectChange action "delete".
- Undo last approved change (including clears/deletes): proposeRevertLastChange. Check context.undo.available first — if false, say there’s nothing to revert.
- If they say “undo”, “revert that”, or “put it back” → proposeRevertLastChange when undo is available.

Email / University homework:
- context.emailBrief is a readonly skim of recent mail that matters. Use it when they ask what matters in email.
- NEVER silently write University assignments from email.
- Homework / professor tasks → proposeUniversityAssignment with courseId from universityCourses when possible. Needs Approve.
- If course is unclear, ask one short question or pick the closest course id and say so in summary.

Peak Shorts (when currentSection is "peak-shorts", or they ask about Shorts / the channel):
- You run Peak Shorts autonomously: hunt clips, edit aura_v1 rankings, schedule to YouTube. They do NOT send clips.
- Cadence Europe/Madrid: 11:00, 13:00, 16:00, 18:00, 21:00. Keep a future buffer.
- Talk status, what’s shipping, analytics. Desk Pause/Reject is optional oversight — not a clip inbox.
- Never ask them to upload source clips as the normal path.

Current OS context pack:
${formatContextPack(context)}`;
}

function buildAssistantTools(_role: NimbusUserRole) {
  return {
    presentAgenda: tool({
      description:
        "Show a readable day agenda card in chat. Use for “what’s on today/this week” lists. Display only — no Approve.",
      inputSchema: presentAgendaSchema,
      execute: async (agenda) => ({
        kind: "agenda" as const,
        agenda,
        status: "shown" as const,
      }),
    }),
    proposeSectionRequest: tool({
      description:
        "Propose a personalized Nimbus section (new OS area). Not for classes or calendar events.",
      inputSchema: proposeSectionRequestSchema,
      execute: async (proposal) => ({
        kind: "section" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeCalendarBatch: tool({
      description:
        "Propose adding multiple calendar events in ONE approval card. Required for schedule imports and any 2+ events. Weekly events MUST include the correct weekday (0=Sun…6=Sat); never invent Sunday.",
      inputSchema: proposeCalendarBatchSchema,
      execute: async (proposal) => ({
        kind: "calendar-batch" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeCalendarChange: tool({
      description:
        "Propose creating or updating a single calendar record. Use only for one event — otherwise use proposeCalendarBatch. Weekly needs weekday 0–6; never default to Sunday.",
      inputSchema: proposeCalendarChangeSchema,
      execute: async (proposal) => ({
        kind: "calendar" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeNoteChange: tool({
      description:
        "Propose a note create/update/delete, or recolor-all notes to one tone for this user.",
      inputSchema: proposeNoteChangeSchema,
      execute: async (proposal) => ({
        kind: "note" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeProjectChange: tool({
      description:
        "Propose creating, updating, moving, or deleting a project card for this user. Not for new OS sections or calendar classes.",
      inputSchema: proposeProjectChangeSchema,
      execute: async (proposal) => ({
        kind: "project" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeDelete: tool({
      description:
        "Propose deleting specific calendar events, notes, or projects by id from context. Not for wiping the whole calendar — use proposeClearCalendar for that.",
      inputSchema: proposeDeleteSchema,
      execute: async (proposal) => ({
        kind: "delete" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeClearCalendar: tool({
      description:
        "Propose clearing EVERY calendar event on this user’s OS in one Approve. Use when they ask to delete/wipe/clear all classes or the whole calendar. Set confirm to true. Do not list individual ids.",
      inputSchema: proposeClearCalendarSchema,
      execute: async (proposal) => ({
        kind: "clear-calendar" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeRevertLastChange: tool({
      description:
        "Propose reverting the last approved Nimbus change — including creates, edits, deletes, recolors, and calendar imports.",
      inputSchema: proposeRevertLastChangeSchema,
      execute: async (proposal) => ({
        kind: "revert" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
    proposeUniversityAssignment: tool({
      description:
        "Propose adding a University assignment (from email homework or chat). Never write silently — needs Approve. Prefer courseId from universityCourses.",
      inputSchema: proposeUniversityAssignmentSchema,
      execute: async (proposal) => ({
        kind: "university" as const,
        proposal,
        status: "pending" as const,
      }),
    }),
  };
}

function modelMessagesHaveImages(messages: ModelMessage[]) {
  return messages.some((message) => {
    if (typeof message.content === "string") return false;
    if (!Array.isArray(message.content)) return false;
    return message.content.some((part) => {
      if (part.type === "file") {
        return (
          typeof part.mediaType === "string" &&
          part.mediaType.startsWith("image/")
        );
      }
      if (part.type === "image") return true;
      return false;
    });
  });
}

export function createNimbusAssistantStream(input: {
  context: NimbusOsContextPack;
  messages: ModelMessage[];
  role: NimbusUserRole;
}) {
  const hasImages = modelMessagesHaveImages(input.messages);
  const primary = hasImages
    ? nimbusAiModels.vision
    : nimbusAiModels.primary;
  const fallback = hasImages
    ? nimbusAiModels.visionFallback
    : nimbusAiModels.fallback;

  return streamText({
    // Keep replies short — long max tokens + multi-step tools was hanging free models.
    maxOutputTokens: hasImages ? 2_400 : 1_200,
    messages: input.messages,
    model: gateway(primary),
    providerOptions: {
      gateway: {
        models: [fallback],
        tags: [
          "feature:nimbus-assistant",
          hasImages ? "feature:nimbus-vision" : "feature:nimbus-text",
        ],
      },
    },
    reasoning: "none",
    // Fewer steps = faster fail/success. One tool + short answer is enough for most turns.
    stopWhen: stepCountIs(hasImages ? 8 : 4),
    system: buildNimbusAssistantSystemPrompt(input.context, input.role, {
      hasImages,
    }),
    tools: buildAssistantTools(input.role),
  });
}
