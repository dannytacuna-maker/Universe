import { toDateKey } from "@/lib/calendar-schedule";
import type { DashboardSectionId } from "@/lib/dashboard-sections";
import type { NimbusCalendarRecord } from "@/lib/nimbus-calendar";
import type { NimbusNote } from "@/lib/nimbus-notes";
import type { NimbusProject } from "@/lib/nimbus-projects";
import type { NimbusOsContextPack } from "@/lib/nimbus-assistant";
import {
  hasNimbusUndo,
  peekNimbusUndoLabel,
} from "@/lib/nimbus-assistant-undo";
import type { NimbusWorkspacePreferences } from "@/lib/workspace-modules";

const MAX_CALENDAR = 40;
const MAX_TODAY = 16;
const MAX_PROJECTS = 20;
const MAX_NOTES = 8;
const NOTE_BODY_CHARS = 280;
const PROJECT_DESCRIPTION_CHARS = 320;

function recordHappensToday(
  record: NimbusCalendarRecord,
  todayDateKey: string,
  todayWeekday: number,
) {
  if (record.recurrence === "once") {
    return record.dateKey === todayDateKey;
  }
  return record.weekday === todayWeekday;
}

function mapCalendarEntry(
  record: NimbusCalendarRecord,
  happensToday: boolean,
) {
  return {
    dateKey: record.dateKey,
    endTime: record.endTime,
    happensToday,
    id: record.id,
    location: record.location,
    recurrence: record.recurrence,
    startTime: record.startTime,
    title: record.title,
    tone: record.tone,
    weekday: record.weekday,
  };
}

export function buildNimbusOsContextPack(input: {
  calendar: readonly NimbusCalendarRecord[];
  currentSection: DashboardSectionId;
  emailBrief?: readonly Readonly<{
    from: string;
    id: string;
    snippet: string;
    subject: string;
  }>[];
  notes: readonly NimbusNote[];
  now?: Date;
  projects: readonly NimbusProject[];
  universityCourses?: readonly Readonly<{ id: string; name: string }>[];
  workspace: NimbusWorkspacePreferences;
}): NimbusOsContextPack {
  const now = input.now ?? new Date();
  const todayDateKey = toDateKey(now);
  const todayWeekday = now.getDay();
  const localTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const openProjects = input.projects
    .filter((project) => project.stage !== "done")
    .slice(0, MAX_PROJECTS)
    .map((project) => ({
      description: project.description.slice(0, PROJECT_DESCRIPTION_CHARS),
      dueDateKey: project.dueDateKey,
      id: project.id,
      label: project.label,
      stage: project.stage,
      title: project.title,
      urgent: project.urgent,
    }));

  const tagged = input.calendar.map((record) => ({
    happensToday: recordHappensToday(record, todayDateKey, todayWeekday),
    record,
  }));

  const todayCalendar = tagged
    .filter((entry) => entry.happensToday)
    .sort((left, right) =>
      left.record.startTime.localeCompare(right.record.startTime),
    )
    .slice(0, MAX_TODAY)
    .map((entry) => mapCalendarEntry(entry.record, true));

  const calendar = [...tagged]
    .sort((left, right) => {
      if (left.happensToday !== right.happensToday) {
        return left.happensToday ? -1 : 1;
      }
      const leftKey = left.record.dateKey ?? "";
      const rightKey = right.record.dateKey ?? "";
      if (leftKey !== rightKey) return leftKey.localeCompare(rightKey);
      const leftWeek = left.record.weekday ?? 9;
      const rightWeek = right.record.weekday ?? 9;
      if (leftWeek !== rightWeek) return leftWeek - rightWeek;
      return left.record.startTime.localeCompare(right.record.startTime);
    })
    .slice(0, MAX_CALENDAR)
    .map((entry) => mapCalendarEntry(entry.record, entry.happensToday));

  const notes = [...input.notes]
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, MAX_NOTES)
    .map((note) => ({
      body: note.body.slice(0, NOTE_BODY_CHARS),
      id: note.id,
      tone: note.tone,
    }));

  return {
    calendar,
    clock: {
      localTime,
      nowIso: now.toISOString(),
      todayDateKey,
      todayWeekday,
    },
    currentSection: input.currentSection,
    emailBrief: (input.emailBrief ?? []).slice(0, 12),
    enabledModules: [...input.workspace.enabledModules],
    notes,
    projects: openProjects,
    todayCalendar,
    undo: {
      available: hasNimbusUndo(),
      label: peekNimbusUndoLabel(),
    },
    universityCourses: (input.universityCourses ?? []).slice(0, 24),
  };
}
