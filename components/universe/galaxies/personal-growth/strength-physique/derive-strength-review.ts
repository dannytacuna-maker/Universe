import type {
  StrengthTrainingFocus,
  StrengthTrainingSession,
} from "./strength-physique-record";

export type StrengthCalendarDay = Readonly<{
  dateKey: string;
  day: number;
  focus: StrengthTrainingFocus | null;
  session: StrengthTrainingSession | null;
}>;

export type StrengthReview = Readonly<{
  calendarDays: readonly StrengthCalendarDay[];
  calendarLeadingDays: number;
  focusCounts: Readonly<Record<string, number>>;
  lastFocus: StrengthTrainingFocus | null;
  monthLabel: string;
  monthlySessions: number;
  photoSessions: number;
  recentNotes: readonly StrengthTrainingSession[];
  recentSessions: readonly StrengthTrainingSession[];
  weeklySessions: number;
}>;

export const strengthFocusLabels = {
  custom: "Custom",
  legs: "Legs",
  pull: "Pull",
  push: "Push",
} as const satisfies Record<string, string>;

export function resolveStrengthFocusLabel(
  focus: string,
  labels: Readonly<Record<string, string>> = strengthFocusLabels,
) {
  return labels[focus] ?? focus;
}

function startOfWeek(now: Date) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = date.getDay();
  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));
  return date.getTime();
}

function toDateKey(year: number, monthIndex: number, day: number) {
  const month = String(monthIndex + 1).padStart(2, "0");
  const dayPart = String(day).padStart(2, "0");
  return `${year}-${month}-${dayPart}`;
}

export function deriveStrengthReview(
  sessions: readonly StrengthTrainingSession[],
  monthAnchor = new Date(),
  now = new Date(),
): StrengthReview {
  const weekStart = startOfWeek(now);
  const year = monthAnchor.getFullYear();
  const monthIndex = monthAnchor.getMonth();
  const monthStart = new Date(year, monthIndex, 1);
  const nextMonth = new Date(year, monthIndex + 1, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const sessionByDay = new Map<number, StrengthTrainingSession>();
  const focusCounts: Record<string, number> = {};
  let weeklySessions = 0;
  let monthlySessions = 0;
  let photoSessions = 0;

  for (const session of sessions) {
    const occurredOn = new Date(`${session.occurredOn}T12:00:00`);
    const occurredAt = occurredOn.getTime();
    focusCounts[session.focus] = (focusCounts[session.focus] ?? 0) + 1;

    if (session.photoDataUrl !== null) {
      photoSessions += 1;
    }

    if (occurredAt >= weekStart) {
      weeklySessions += 1;
    }

    if (
      occurredAt >= monthStart.getTime() &&
      occurredAt < nextMonth.getTime()
    ) {
      monthlySessions += 1;
      const day = occurredOn.getDate();
      const existing = sessionByDay.get(day);
      if (
        existing === undefined ||
        session.updatedAt > existing.updatedAt
      ) {
        sessionByDay.set(day, session);
      }
    }
  }

  return {
    calendarDays: Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      const session = sessionByDay.get(day) ?? null;
      return {
        dateKey: toDateKey(year, monthIndex, day),
        day,
        focus: session?.focus ?? null,
        session,
      };
    }),
    calendarLeadingDays: (monthStart.getDay() + 6) % 7,
    focusCounts,
    lastFocus: sessions[0]?.focus ?? null,
    monthLabel: new Intl.DateTimeFormat("en", {
      month: "long",
      year: "numeric",
    }).format(monthStart),
    monthlySessions,
    photoSessions,
    recentNotes: sessions
      .filter((session) => session.notes.trim().length > 0)
      .slice(0, 5),
    recentSessions: sessions.slice(0, 5),
    weeklySessions,
  };
}
