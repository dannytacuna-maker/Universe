import type {
  CourseMeeting,
  CourseSystemDefinition,
  CourseWeekday,
} from "./course-system-definition";
import { listActiveUniversityCourses } from "./university-course-catalog";
import type { UniversityCourseId } from "./university-record";

export const campusActivityKinds = [
  "class-session",
  "evaluation",
  "module",
  "prep",
] as const;

export type CampusActivityKind = (typeof campusActivityKinds)[number];

export type CampusActivity = Readonly<{
  courseId: UniversityCourseId;
  details: string;
  happensAt: string;
  id: string;
  kind: CampusActivityKind;
  source: "announcement" | "module" | "schedule";
  title: string;
}>;

export type CampusNewsItem = Readonly<{
  courseId: UniversityCourseId;
  id: string;
  postedAt: string;
  summary: string;
  title: string;
}>;

const weekdayIndex: Record<CourseWeekday, number> = {
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
};

const madridPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Madrid",
  year: "numeric",
});

/**
 * Important Canvas announcements / module callouts captured 2026-10-31.
 * Prefer these over assignment “missing” flags for what actually matters.
 */
export const campusNewsSeed = [
  {
    id: "news-idioma-evaluation-dates",
    courseId: "language-a-iii",
    title: "Procedimiento y fechas para la evaluación de IDIOMA AIII/CII",
    summary:
      "Module / announcement pack covering how Idioma AIII/CII will be evaluated and the key windows. Open the Canvas announcement and modules before the next language session.",
    postedAt: "2026-10-30T10:30:00.000Z",
  },
  {
    id: "news-idioma-tuesday-prep",
    courseId: "language-a-iii",
    title: "Para la clase del martes",
    summary:
      "Prep note for the Tuesday Idioma C II session. Check the Canvas announcement before class.",
    postedAt: "2026-10-30T10:00:00.000Z",
  },
  {
    id: "news-idioma-clase-de-hoy",
    courseId: "language-a-iii",
    title: "Clase de hoy",
    summary:
      "Same-day Idioma C II class note posted on Canvas. Review before the next meeting.",
    postedAt: "2026-10-28T08:00:00.000Z",
  },
  {
    id: "news-hr-nyt-article",
    courseId: "human-resources-management",
    title: "New York Times article for class discussion",
    summary:
      "HR announcement pointing to an NYT piece for discussion. Read before the next Human Resources session.",
    postedAt: "2026-10-29T12:00:00.000Z",
  },
] as const satisfies readonly CampusNewsItem[];

/**
 * Module-driven milestones that are not the same as Canvas “due / missing”
 * assignment rows (which are often wrong — e.g. ungraded Kahoot).
 */
export const campusModuleActivitiesSeed = [
  {
    id: "module-idioma-evaluation-window",
    courseId: "language-a-iii",
    title: "Idioma evaluation windows",
    details:
      "From the Idioma C II modules / “Procedimiento y fechas para la evaluación” announcement. Confirm exact oral/written dates in Canvas modules before each language class.",
    happensAt: "2026-11-04T09:00:00.000Z",
    kind: "evaluation",
    source: "module",
  },
  {
    id: "module-idioma-tuesday-prep",
    courseId: "language-a-iii",
    title: "Tuesday Idioma prep",
    details:
      "Canvas “Para la clase del martes” — complete announced prep before the Tuesday Idioma C II meeting.",
    happensAt: "2026-11-04T13:30:00.000Z",
    kind: "prep",
    source: "announcement",
  },
  {
    id: "module-hr-nyt-discussion",
    courseId: "human-resources-management",
    title: "NYT article discussion",
    details:
      "Human Resources announcement: bring the New York Times article ready for class discussion.",
    happensAt: "2026-11-06T13:30:00.000Z",
    kind: "prep",
    source: "announcement",
  },
] as const satisfies readonly CampusActivity[];

function madridCalendarDate(date: Date) {
  const parts = madridPartsFormatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "01";

  return `${value("year")}-${value("month")}-${value("day")}`;
}

function madridWeekday(date: Date): number {
  // 0 = Sunday … 6 = Saturday in Europe/Madrid
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Madrid",
    weekday: "short",
  }).format(date);
  switch (label) {
    case "Sun":
      return 0;
    case "Mon":
      return 1;
    case "Tue":
      return 2;
    case "Wed":
      return 3;
    case "Thu":
      return 4;
    case "Fri":
      return 5;
    case "Sat":
      return 6;
    default:
      return date.getUTCDay();
  }
}

function meetingHappensAtIso(dayIso: string, meeting: CourseMeeting) {
  // Interpret local Madrid civil time, emit UTC ISO.
  const [year, month, day] = dayIso.split("-").map(Number);
  const [hour, minute] = meeting.startTime.split(":").map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    return `${dayIso}T12:00:00.000Z`;
  }

  // Approximate CET/CEST for Spain: CEST (UTC+2) late Mar–late Oct, else CET (UTC+1).
  // Good enough for upcoming-class awareness; exact TZ is not the grading system.
  const probe = new Date(Date.UTC(year, month - 1, day, 12));
  const monthNum = month;
  const isCest = monthNum > 3 && monthNum < 11;
  const offsetHours = isCest ? 2 : 1;
  return new Date(
    Date.UTC(year, month - 1, day, hour - offsetHours, minute),
  ).toISOString();
}

function upcomingMeetingsForCourse(
  course: CourseSystemDefinition,
  from: Date,
  dayHorizon: number,
): CampusActivity[] {
  const activities: CampusActivity[] = [];
  const startDay = madridCalendarDate(from);

  for (let offset = 0; offset < dayHorizon; offset += 1) {
    const probe = new Date(from.getTime() + offset * 86_400_000);
    const dayIso = madridCalendarDate(probe);
    if (dayIso < startDay && offset === 0) {
      continue;
    }
    const weekday = madridWeekday(probe);
    for (const meeting of course.schedule) {
      if (weekdayIndex[meeting.day] !== weekday) continue;
      const happensAt = meetingHappensAtIso(dayIso, meeting);
      if (new Date(happensAt).getTime() < from.getTime() - 30 * 60_000) {
        continue;
      }
      activities.push({
        id: `session-${course.id}-${dayIso}-${meeting.startTime}`,
        courseId: course.id as UniversityCourseId,
        title: `${course.displayName} · class`,
        details: `${meeting.startTime}–${meeting.endTime} · room ${meeting.room} · group ${meeting.group}`,
        happensAt,
        kind: "class-session",
        source: "schedule",
      });
    }
  }

  return activities;
}

export function listUpcomingCampusActivities(
  now = new Date(),
  dayHorizon = 21,
): CampusActivity[] {
  const fromSchedule = listActiveUniversityCourses().flatMap((course) =>
    upcomingMeetingsForCourse(course, now, dayHorizon),
  );
  const fromModules = campusModuleActivitiesSeed.filter(
    (activity) => new Date(activity.happensAt).getTime() >= now.getTime() - 86_400_000,
  );

  return [...fromModules, ...fromSchedule].toSorted((first, second) =>
    first.happensAt.localeCompare(second.happensAt),
  );
}

export function listCampusNews() {
  return [...campusNewsSeed].toSorted((first, second) =>
    second.postedAt.localeCompare(first.postedAt),
  );
}

export function nextActivityForCourse(
  courseId: UniversityCourseId,
  now = new Date(),
) {
  return (
    listUpcomingCampusActivities(now).find(
      (activity) => activity.courseId === courseId,
    ) ?? null
  );
}

/** Classroom quizzes / live polls whose Canvas “missing” state is unreliable. */
export function isUnreliableCanvasAssignmentTitle(title: string) {
  return /\bkahoot\b/iu.test(title);
}
