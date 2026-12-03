import {
  resolveCalendarEventTone,
  toDateKey,
  type CalendarScheduleEvent,
} from "@/lib/calendar-schedule";
import type { DashboardNavigateInput } from "@/store/dashboard-navigation-store";
import {
  isModuleEnabled,
  toneToModuleId,
  type NimbusWorkspacePreferences,
  type WorkspaceModuleId,
} from "@/lib/workspace-modules";

/**
 * Connected Day contract: open the module that owns this event's tone,
 * focused on the event's local date. Falls back to Schedule when the
 * module is off or the tone is neutral.
 */
export function navigateInputForCalendarEvent(
  event: CalendarScheduleEvent,
  preferences: NimbusWorkspacePreferences,
): DashboardNavigateInput {
  const dateKey = toDateKey(new Date(event.startsAt));
  const tone = resolveCalendarEventTone(event);
  const moduleId = toneToModuleId(tone);

  if (moduleId !== null && isModuleEnabled(moduleId, preferences)) {
    return {
      section: moduleId,
      domainFocusDateKey: dateKey,
    };
  }

  return {
    section: "schedule",
    scheduleFocusDateKey: dateKey,
  };
}

export function moduleIdsForHomeStrip(
  preferences: NimbusWorkspacePreferences,
): WorkspaceModuleId[] {
  return preferences.enabledModules.slice();
}
