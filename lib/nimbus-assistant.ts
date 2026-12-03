import { z } from "zod";

import type { CalendarEventTone } from "@/lib/calendar-schedule";
import type { ProjectStage } from "@/lib/nimbus-projects";
import type { NimbusNoteTone } from "@/lib/nimbus-notes";

/** Nimbus assistant is available to every signed-in user. Focus stays for everyone too. */
export const NIMBUS_ASSISTANT_ADMIN_ONLY = false;

export const nimbusRailModes = ["focus", "nimbus", "closed"] as const;
export type NimbusRailMode = (typeof nimbusRailModes)[number];

export const nimbusRailModeStorageKey = "mission-control.rail-mode.v1";

export function isNimbusRailMode(value: string): value is NimbusRailMode {
  return (nimbusRailModes as readonly string[]).includes(value);
}

export type NimbusOsContextPack = Readonly<{
  calendar: readonly Readonly<{
    dateKey: string | null;
    endTime: string;
    happensToday: boolean;
    id: string;
    location: string | null;
    recurrence: "once" | "weekly";
    startTime: string;
    title: string;
    tone: CalendarEventTone;
    weekday: number | null;
  }>[];
  clock: Readonly<{
    localTime: string;
    nowIso: string;
    todayDateKey: string;
    todayWeekday: number;
  }>;
  currentSection: string;
  enabledModules: readonly string[];
  notes: readonly Readonly<{
    body: string;
    id: string;
    tone: NimbusNoteTone;
  }>[];
  projects: readonly Readonly<{
    description: string;
    dueDateKey: string | null;
    id: string;
    label: string;
    stage: ProjectStage;
    title: string;
    urgent: boolean;
  }>[];
  todayCalendar: readonly Readonly<{
    dateKey: string | null;
    endTime: string;
    happensToday: boolean;
    id: string;
    location: string | null;
    recurrence: "once" | "weekly";
    startTime: string;
    title: string;
    tone: CalendarEventTone;
    weekday: number | null;
  }>[];
  undo: Readonly<{
    available: boolean;
    label: string | null;
  }>;
  /** Recent Gmail brief items (readonly). Never silent-write University from these. */
  emailBrief?: readonly Readonly<{
    from: string;
    id: string;
    snippet: string;
    subject: string;
  }>[];
  /** Known university course ids/names for homework proposals. */
  universityCourses?: readonly Readonly<{
    id: string;
    name: string;
  }>[];
}>;

const calendarToneSchema = z.enum([
  "french",
  "jiujitsu",
  "neutral",
  "reading",
  "strength",
  "university",
]);

const projectStageSchema = z.enum([
  "todo",
  "in-progress",
  "in-review",
  "done",
]);

const noteToneSchema = z.enum([
  "butter",
  "mint",
  "blush",
  "sky",
  "peach",
  "lilac",
]);

const optionalIdSchema = z.preprocess(
  (value) => (value === undefined || value === "" ? null : value),
  z.string().min(1).max(80).nullable(),
);

const optionalTextSchema = (max: number) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? "" : value),
    z.string().max(max),
  );

const calendarEventFieldsSchema = z.object({
  action: z.enum(["create", "update"]),
  dateKey: z.preprocess(
    (value) => (value === null || value === undefined ? "" : value),
    z.string().max(32),
  ),
  endTime: z.string().min(1).max(16),
  id: optionalIdSchema,
  location: optionalTextSchema(160),
  recurrence: z.enum(["once", "weekly"]),
  startTime: z.string().min(1).max(16),
  title: z.string().min(1).max(160),
  tone: calendarToneSchema.default("neutral"),
  // Never default to 0 (Sunday) — that silently parked classes on the wrong day.
  weekday: z.preprocess((value) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "string" && value.trim() === "") return null;
    return value;
  }, z.number().int().min(0).max(6).nullable()),
});

function refineCalendarEventFields(
  value: z.infer<typeof calendarEventFieldsSchema>,
  ctx: z.RefinementCtx,
  pathPrefix: (string | number)[] = [],
) {
  if (value.recurrence === "weekly" && value.weekday === null) {
    ctx.addIssue({
      code: "custom",
      message:
        "Weekly events need weekday 0–6 (Sun=0 … Sat=6). Never guess Sunday.",
      path: [...pathPrefix, "weekday"],
    });
  }
  if (
    value.recurrence === "once" &&
    !/^\d{4}-\d{2}-\d{2}$/.test(value.dateKey.trim())
  ) {
    ctx.addIssue({
      code: "custom",
      message: "One-off events need dateKey YYYY-MM-DD.",
      path: [...pathPrefix, "dateKey"],
    });
  }
}

export const proposeCalendarChangeSchema = calendarEventFieldsSchema
  .extend({
    summary: z.string().min(1).max(280),
  })
  .superRefine((value, ctx) => refineCalendarEventFields(value, ctx));

/** Import many calendar events in one Approve — preferred for schedules. */
export const proposeCalendarBatchSchema = z
  .object({
    events: z.array(calendarEventFieldsSchema).min(1).max(24),
    summary: z.string().min(1).max(280),
  })
  .superRefine((value, ctx) => {
    value.events.forEach((event, index) => {
      refineCalendarEventFields(event, ctx, ["events", index]);
    });
  });

/** Display-only day agenda in chat (no Approve). */
export const presentAgendaSchema = z.object({
  heading: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        endTime: z.string().min(1).max(16),
        location: optionalTextSchema(160),
        startTime: z.string().min(1).max(16),
        title: z.string().min(1).max(160),
      }),
    )
    .max(24),
  note: z.preprocess(
    (value) => (value === null || value === undefined ? "" : value),
    z.string().max(200),
  ),
});

export const proposeProjectChangeSchema = z
  .object({
    action: z.enum(["create", "update", "move", "delete"]),
    description: optionalTextSchema(2_000),
    dueDateKey: optionalTextSchema(32),
    id: optionalIdSchema,
    label: optionalTextSchema(80),
    stage: projectStageSchema.default("todo"),
    summary: z.string().min(1).max(280),
    title: z.string().min(1).max(160),
    urgent: z.preprocess(
      (value) => (value === null || value === undefined ? false : value),
      z.boolean(),
    ),
  })
  .superRefine((value, ctx) => {
    if (
      (value.action === "update" ||
        value.action === "move" ||
        value.action === "delete") &&
      !value.id
    ) {
      ctx.addIssue({
        code: "custom",
        message: `${value.action} needs a project id from context.`,
        path: ["id"],
      });
    }
  });

export const proposeNoteChangeSchema = z
  .object({
    action: z.enum(["create", "update", "recolor-all", "delete"]),
    body: z.preprocess(
      (value) => (value === null || value === undefined ? "" : value),
      z.string().max(4_000),
    ),
    id: optionalIdSchema,
    summary: z.string().min(1).max(280),
    tone: noteToneSchema.default("sky"),
  })
  .superRefine((value, ctx) => {
    if (value.action === "create" && value.body.trim().length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "New notes need a body.",
        path: ["body"],
      });
    }
    if (
      (value.action === "update" || value.action === "delete") &&
      !value.id
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Note update/delete needs an id from context.",
        path: ["id"],
      });
    }
  });

/** Delete one or more OS records (calendar, note, or project). Needs Approve. */
export const proposeDeleteSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        label: z.string().min(1).max(160),
        target: z.enum(["calendar", "note", "project"]),
      }),
    )
    .min(1)
    .max(48),
  summary: z.string().min(1).max(280),
});

/**
 * Clear the entire calendar in one Approve.
 * Use when the user asks to delete/wipe everything — do NOT list every event id.
 */
export const proposeClearCalendarSchema = z.object({
  confirm: z.literal(true),
  summary: z.string().min(1).max(280),
});

/** Request a new personalized OS section — lands in the admin Focus inbox. */
export const proposeSectionRequestSchema = z.object({
  details: z.string().min(1).max(4_000),
  sectionName: z.string().min(1).max(120),
  summary: z.string().min(1).max(280),
  why: optionalTextSchema(1_200),
});

/** Undo the last approved Nimbus OS change for this owner. */
export const proposeRevertLastChangeSchema = z.object({
  summary: z.string().min(1).max(280),
});

/** Propose a University assignment from email / chat. Needs Approve before write. */
export const proposeUniversityAssignmentSchema = z.object({
  courseId: z.string().min(1).max(80),
  details: optionalTextSchema(4_000),
  dueAt: z.string().min(1).max(64),
  status: z
    .enum(["planned", "in-progress", "submitted", "complete"])
    .default("planned"),
  summary: z.string().min(1).max(280),
  title: z.string().min(1).max(160),
});

export type ProposeCalendarChange = z.infer<typeof proposeCalendarChangeSchema>;
export type ProposeCalendarBatch = z.infer<typeof proposeCalendarBatchSchema>;
export type PresentAgenda = z.infer<typeof presentAgendaSchema>;
export type ProposeProjectChange = z.infer<typeof proposeProjectChangeSchema>;
export type ProposeNoteChange = z.infer<typeof proposeNoteChangeSchema>;
export type ProposeDelete = z.infer<typeof proposeDeleteSchema>;
export type ProposeClearCalendar = z.infer<typeof proposeClearCalendarSchema>;
export type ProposeSectionRequest = z.infer<typeof proposeSectionRequestSchema>;
export type ProposeRevertLastChange = z.infer<
  typeof proposeRevertLastChangeSchema
>;
export type ProposeUniversityAssignment = z.infer<
  typeof proposeUniversityAssignmentSchema
>;

export type NimbusProposal =
  | Readonly<{ kind: "calendar"; proposal: ProposeCalendarChange }>
  | Readonly<{ kind: "project"; proposal: ProposeProjectChange }>
  | Readonly<{ kind: "note"; proposal: ProposeNoteChange }>
  | Readonly<{ kind: "delete"; proposal: ProposeDelete }>
  | Readonly<{ kind: "clear-calendar"; proposal: ProposeClearCalendar }>
  | Readonly<{ kind: "section"; proposal: ProposeSectionRequest }>
  | Readonly<{ kind: "revert"; proposal: ProposeRevertLastChange }>
  | Readonly<{ kind: "university"; proposal: ProposeUniversityAssignment }>;

const contextCalendarSchema = z.object({
  dateKey: z.string().nullable(),
  endTime: z.string(),
  happensToday: z.boolean(),
  id: z.string(),
  location: z.string().nullable(),
  recurrence: z.enum(["once", "weekly"]),
  startTime: z.string(),
  title: z.string(),
  tone: calendarToneSchema,
  weekday: z.number().nullable(),
});

const contextClockSchema = z.object({
  localTime: z.string().max(16),
  nowIso: z.string().max(64),
  todayDateKey: z.string().max(32),
  todayWeekday: z.number().int().min(0).max(6),
});

const contextProjectSchema = z.object({
  description: z.string(),
  dueDateKey: z.string().nullable(),
  id: z.string(),
  label: z.string(),
  stage: projectStageSchema,
  title: z.string(),
  urgent: z.boolean(),
});

const contextNoteSchema = z.object({
  body: z.string(),
  id: z.string(),
  tone: noteToneSchema,
});

export const nimbusOsContextPackSchema = z.object({
  calendar: z.array(contextCalendarSchema).max(48),
  clock: contextClockSchema,
  currentSection: z.string().max(64),
  enabledModules: z.array(z.string().max(64)).max(16),
  notes: z.array(contextNoteSchema).max(12),
  projects: z.array(contextProjectSchema).max(24),
  todayCalendar: z.array(contextCalendarSchema).max(24),
  undo: z.object({
    available: z.boolean(),
    label: z.string().max(200).nullable(),
  }),
  emailBrief: z
    .array(
      z.object({
        from: z.string().max(200),
        id: z.string().max(120),
        snippet: z.string().max(320),
        subject: z.string().max(220),
      }),
    )
    .max(12)
    .optional(),
  universityCourses: z
    .array(
      z.object({
        id: z.string().max(80),
        name: z.string().max(160),
      }),
    )
    .max(24)
    .optional(),
});

export function emptyNimbusOsContextPack(): NimbusOsContextPack {
  const now = new Date();
  const todayDateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return {
    calendar: [],
    clock: {
      localTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      nowIso: now.toISOString(),
      todayDateKey,
      todayWeekday: now.getDay(),
    },
    currentSection: "home",
    enabledModules: [],
    notes: [],
    projects: [],
    todayCalendar: [],
    undo: { available: false, label: null },
  };
}
