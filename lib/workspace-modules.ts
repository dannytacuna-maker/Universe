import type { CalendarEventTone } from "@/lib/calendar-schedule";
import {
  dashboardNavGroups,
  sectionTitle,
  type DashboardNavGroup,
  type DashboardSectionId,
} from "@/lib/dashboard-sections";

/** Optional life domains a user can turn on/off. Core shell is always on. */
export const workspaceModuleIds = [
  "work",
  "university",
  "jiu-jitsu",
  "strength-physique",
  "reading",
] as const;

export type WorkspaceModuleId = (typeof workspaceModuleIds)[number];

export type StrengthTemplateId = "default-split" | "full-body" | "custom";

export type NimbusWorkspacePreferences = Readonly<{
  enabledModules: readonly WorkspaceModuleId[];
  labels: Partial<Record<WorkspaceModuleId, string>>;
  strengthTemplate: StrengthTemplateId;
  firstRunCompleted: boolean;
  /** Set after Work/University split migration so Work stays off when the user disables it. */
  lanesSplit: boolean;
}>;

export const defaultWorkspaceModuleLabels: Record<WorkspaceModuleId, string> =
  {
    work: "Work",
    university: "University",
    "jiu-jitsu": "Jiu-Jitsu",
    "strength-physique": "Gym",
    reading: "Reading",
  };

/** Full kit for admin / demo. New members pick modules on first run. */
export const defaultNimbusWorkspacePreferences: NimbusWorkspacePreferences = {
  enabledModules: [...workspaceModuleIds],
  labels: {},
  strengthTemplate: "default-split",
  firstRunCompleted: false,
  lanesSplit: true,
};

/** Modules on before first-run for new members (JJ + Work + University off). */
const newMemberDefaultModules: readonly WorkspaceModuleId[] = [
  "strength-physique",
  "reading",
];

const moduleIdSet = new Set<string>(workspaceModuleIds);

export function isWorkspaceModuleId(value: string): value is WorkspaceModuleId {
  return moduleIdSet.has(value);
}

export function isModuleSection(
  section: DashboardSectionId,
): section is WorkspaceModuleId {
  return isWorkspaceModuleId(section);
}

export function moduleLabel(
  moduleId: WorkspaceModuleId,
  preferences: NimbusWorkspacePreferences,
): string {
  const custom = preferences.labels[moduleId]?.trim();
  if (custom && custom.length > 0) return custom.slice(0, 40);
  return defaultWorkspaceModuleLabels[moduleId] ?? sectionTitle(moduleId);
}

export function isModuleEnabled(
  moduleId: WorkspaceModuleId,
  preferences: NimbusWorkspacePreferences,
): boolean {
  return preferences.enabledModules.includes(moduleId);
}

export function isSectionAllowed(
  section: DashboardSectionId,
  preferences: NimbusWorkspacePreferences,
): boolean {
  if (!isModuleSection(section)) return true;
  return isModuleEnabled(section, preferences);
}

export function filterNavGroupsByModules(
  groups: readonly DashboardNavGroup[],
  preferences: NimbusWorkspacePreferences,
): DashboardNavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => isSectionAllowed(item.id, preferences))
        .map((item) =>
          isWorkspaceModuleId(item.id)
            ? { ...item, label: moduleLabel(item.id, preferences) }
            : item,
        ),
    }))
    .filter((group) => group.items.length > 0);
}

export function filterSearchDestinationsByModules<
  T extends { id: DashboardSectionId },
>(destinations: readonly T[], preferences: NimbusWorkspacePreferences): T[] {
  return destinations.filter((destination) =>
    isSectionAllowed(destination.id, preferences),
  );
}

/** Default catalog groups with live labels from preferences. */
export function navGroupsForWorkspace(
  preferences: NimbusWorkspacePreferences,
): DashboardNavGroup[] {
  return filterNavGroupsByModules(dashboardNavGroups, preferences);
}

export function toneToSection(
  tone: CalendarEventTone,
): Exclude<
  DashboardSectionId,
  | "home"
  | "accounts"
  | "inbox"
  | "peak-shorts"
  | "observatory"
  | "projects"
  | "internships"
  | "work"
> {
  switch (tone) {
    case "university":
      return "university";
    case "jiujitsu":
      return "jiu-jitsu";
    case "strength":
      return "strength-physique";
    case "reading":
      return "reading";
    case "french":
      return "schedule";
    case "neutral":
      return "schedule";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}

export function toneToModuleId(
  tone: CalendarEventTone,
): WorkspaceModuleId | null {
  const section = toneToSection(tone);
  return isWorkspaceModuleId(section) ? section : null;
}

export function normalizeWorkspacePreferences(
  raw: Partial<NimbusWorkspacePreferences> | null,
  options: Readonly<{ completeFirstRun?: boolean }> = {},
): NimbusWorkspacePreferences {
  const rawModules = Array.isArray(raw?.enabledModules)
    ? raw.enabledModules
    : null;

  let enabled: WorkspaceModuleId[];
  if (rawModules === null) {
    enabled =
      options.completeFirstRun === true
        ? [...workspaceModuleIds]
        : [...newMemberDefaultModules];
  } else {
    // Keep unknown legacy strings out of the typed list, then migrate.
    const filtered = rawModules.filter(isWorkspaceModuleId);
    const hasUniversity = filtered.includes("university");
    const hasWork = filtered.includes("work");
    const alreadySplit =
      raw?.lanesSplit === true || rawModules.includes("work");
    // Legacy “Operations” was a single university module — unlock both lanes once.
    if (hasUniversity && !hasWork && !alreadySplit) {
      filtered.push("work");
    }
    enabled =
      filtered.length > 0
        ? filtered
        : options.completeFirstRun === true
          ? [...workspaceModuleIds]
          : [...newMemberDefaultModules];
  }

  const labels: Partial<Record<WorkspaceModuleId, string>> = {};
  if (raw?.labels && typeof raw.labels === "object") {
    for (const id of workspaceModuleIds) {
      const value = raw.labels[id];
      if (typeof value === "string" && value.trim().length > 0) {
        labels[id] = value.trim().slice(0, 40);
      }
    }
    // If Operations was renamed "Work", prefer that label on the work module.
    const legacyUniversityLabel = (
      raw.labels as Partial<Record<string, string>>
    ).university?.trim();
    if (
      legacyUniversityLabel &&
      legacyUniversityLabel.toLowerCase() === "work" &&
      !labels.work
    ) {
      labels.work = "Work";
      delete labels.university;
    }
  }

  const strengthTemplate =
    raw?.strengthTemplate === "full-body" ||
    raw?.strengthTemplate === "custom" ||
    raw?.strengthTemplate === "default-split"
      ? raw.strengthTemplate
      : "default-split";

  return {
    enabledModules: [...new Set(enabled)],
    labels,
    strengthTemplate,
    firstRunCompleted:
      options.completeFirstRun === true
        ? true
        : Boolean(raw?.firstRunCompleted),
    lanesSplit: true,
  };
}
