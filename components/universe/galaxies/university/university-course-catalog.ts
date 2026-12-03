import type { CourseSystemDefinition } from "./course-system-definition";
import { formatCourseScheduleSummary } from "./course-schedule";
import { universityCourseSystems } from "./university-course-systems";

export type UniversityCourseId = string;

type CourseCatalogStore = Readonly<{
  custom: readonly CourseSystemDefinition[];
  renames: Readonly<Record<string, string>>;
  scheduleLabels: Readonly<Record<string, string>>;
  version: 1;
}>;

const emptyStore = (): CourseCatalogStore => ({
  custom: [],
  renames: {},
  scheduleLabels: {},
  version: 1,
});

const listeners = new Set<() => void>();
let ownerId: string | null = null;
let store: CourseCatalogStore = emptyStore();
let catalogVersion = 0;
/** Owner-only built-in course list (Danny). Members start empty and add their own. */
let includeBuiltinCourses = false;

function storageKey(id: string) {
  return `mission-control.university-courses.v1:${id}`;
}

function emit() {
  catalogVersion += 1;
  for (const listener of listeners) listener();
}

function readStore(): CourseCatalogStore {
  if (typeof window === "undefined" || ownerId === null) {
    return emptyStore();
  }
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<CourseCatalogStore>;
    return {
      custom: Array.isArray(parsed.custom)
        ? (parsed.custom as CourseSystemDefinition[])
        : [],
      renames:
        parsed.renames && typeof parsed.renames === "object"
          ? (parsed.renames as Record<string, string>)
          : {},
      scheduleLabels:
        parsed.scheduleLabels && typeof parsed.scheduleLabels === "object"
          ? (parsed.scheduleLabels as Record<string, string>)
          : {},
      version: 1,
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(next: CourseCatalogStore) {
  store = next;
  if (typeof window !== "undefined" && ownerId !== null) {
    window.localStorage.setItem(storageKey(ownerId), JSON.stringify(next));
  }
  emit();
}

const demoWorkCourses: readonly CourseSystemDefinition[] = [
  {
    displayName: "Product Launch",
    id: "demo-product-launch",
    name: "Product Launch",
    palette: {
      core: "#f3fbff",
      halo: "#78c8ff",
      orbit: "#79aeea",
    },
    schedule: [],
    sourceName: "Product Launch",
    status: "active",
  },
  {
    displayName: "Client Success",
    id: "demo-client-success",
    name: "Client Success",
    palette: {
      core: "#edf6ff",
      halo: "#9895d8",
      orbit: "#7778aa",
    },
    schedule: [],
    sourceName: "Client Success",
    status: "active",
  },
  {
    displayName: "Hiring Pipeline",
    id: "demo-hiring",
    name: "Hiring Pipeline",
    palette: {
      core: "#fff6ef",
      halo: "#e09a6c",
      orbit: "#b87558",
    },
    schedule: [],
    sourceName: "Hiring Pipeline",
    status: "active",
  },
  {
    displayName: "Ops Rituals",
    id: "demo-ops-rituals",
    name: "Ops Rituals",
    palette: {
      core: "#f0fff6",
      halo: "#6dcaa0",
      orbit: "#4e9a78",
    },
    schedule: [],
    sourceName: "Ops Rituals",
    status: "active",
  },
] as const;

export function bindUniversityCourseCatalog(
  nextOwnerId: string,
  options: Readonly<{
    demoWorkCourses?: boolean;
    includeBuiltinCourses?: boolean;
  }> = {},
) {
  if (typeof window === "undefined") return;
  ownerId = nextOwnerId;
  includeBuiltinCourses = options.includeBuiltinCourses === true;
  store = readStore();
  if (options.demoWorkCourses) {
    const hasDemo = store.custom.some((course) =>
      course.id.startsWith("demo-"),
    );
    if (!hasDemo) {
      writeStore({
        ...store,
        custom: [...demoWorkCourses, ...store.custom],
      });
      return;
    }
  }
  emit();
}

export function listUniversityCourses(
  options: Readonly<{ activeOnly?: boolean }> = {},
): readonly CourseSystemDefinition[] {
  const base = includeBuiltinCourses
    ? universityCourseSystems.map((course) => {
        const rename = store.renames[course.id]?.trim();
        if (!rename) return course;
        return { ...course, displayName: rename, name: rename };
      })
    : [];
  const merged = [...base, ...store.custom];
  if (options.activeOnly) {
    return merged.filter(
      (course) => course.status === "active",
    );
  }
  return merged;
}

export function listActiveUniversityCourses(
  options: Readonly<{ demoMode?: boolean }> = {},
) {
  const all = listUniversityCourses({ activeOnly: true });
  if (options.demoMode) {
    return all.filter(
      (course) =>
        course.id.startsWith("demo-") || course.id.startsWith("custom-"),
    );
  }
  return all.filter(
    (course) =>
      (course.schedule.length > 0 || course.id.startsWith("custom-")) &&
      !course.id.startsWith("demo-"),
  );
}

export function renameUniversityCourse(courseId: string, displayName: string) {
  updateUniversityCourseMeta(courseId, { displayName });
}

export function resolveUniversityCourseScheduleLabel(
  course: CourseSystemDefinition,
) {
  const override = store.scheduleLabels[course.id]?.trim();
  if (override) return override;
  return formatCourseScheduleSummary(course.schedule);
}

export function updateUniversityCourseMeta(
  courseId: string,
  patch: Readonly<{
    displayName?: string;
    scheduleLabel?: string;
  }>,
) {
  const nextName =
    patch.displayName === undefined
      ? undefined
      : patch.displayName.trim().slice(0, 60);
  if (nextName !== undefined && !nextName) {
    throw new Error("Course name can’t be empty.");
  }

  const nextScheduleLabel =
    patch.scheduleLabel === undefined
      ? undefined
      : patch.scheduleLabel.trim().slice(0, 80);

  let nextCustom = store.custom;
  const customIndex = store.custom.findIndex((course) => course.id === courseId);
  if (customIndex >= 0 && nextName !== undefined) {
    nextCustom = store.custom.map((course, index) =>
      index === customIndex
        ? {
            ...course,
            displayName: nextName,
            name: nextName,
            sourceName: nextName,
          }
        : course,
    );
  }

  const nextRenames =
    nextName === undefined || customIndex >= 0
      ? store.renames
      : { ...store.renames, [courseId]: nextName };

  const nextScheduleLabels =
    nextScheduleLabel === undefined
      ? store.scheduleLabels
      : nextScheduleLabel.length === 0
        ? Object.fromEntries(
            Object.entries(store.scheduleLabels).filter(
              ([id]) => id !== courseId,
            ),
          )
        : { ...store.scheduleLabels, [courseId]: nextScheduleLabel };

  writeStore({
    ...store,
    custom: nextCustom,
    renames: nextRenames,
    scheduleLabels: nextScheduleLabels,
  });
}

export function addUniversityCourse(displayName: string) {
  const nextName = displayName.trim().slice(0, 60);
  if (!nextName) throw new Error("Course name can’t be empty.");
  const id = `custom-${Date.now().toString(36)}`;
  const palettes = [
    { core: "#f3fbff", halo: "#78c8ff", orbit: "#79aeea" },
    { core: "#edf6ff", halo: "#9895d8", orbit: "#7778aa" },
    { core: "#fff6ef", halo: "#e09a6c", orbit: "#b87558" },
    { core: "#f0fff6", halo: "#6dcaa0", orbit: "#4e9a78" },
  ] as const;
  const palette = palettes[store.custom.length % palettes.length] ?? palettes[0];
  const course: CourseSystemDefinition = {
    displayName: nextName,
    id,
    name: nextName,
    palette,
    schedule: [],
    sourceName: nextName,
    status: "active",
  };
  writeStore({
    ...store,
    custom: [...store.custom, course],
  });
  return course;
}

export function subscribeUniversityCourseCatalog(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUniversityCourseSnapshot() {
  return catalogVersion;
}
