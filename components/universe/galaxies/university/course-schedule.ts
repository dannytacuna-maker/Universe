import type { CourseMeeting, CourseWeekday } from "./course-system-definition";

const shortDayLabels: Record<CourseWeekday, string> = {
  friday: "Fri",
  monday: "Mon",
  thursday: "Thu",
  tuesday: "Tue",
  wednesday: "Wed",
};

const fullDayLabels: Record<CourseWeekday, string> = {
  friday: "Friday",
  monday: "Monday",
  thursday: "Thursday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
};

export function formatCourseScheduleSummary(
  schedule: readonly CourseMeeting[],
) {
  if (schedule.length === 0) {
    return "Independent project";
  }

  // One format for every course: "Mon 16:30–18:30 · Thu 16:30–18:30"
  return schedule
    .map(
      (meeting) =>
        `${shortDayLabels[meeting.day]} ${meeting.startTime}–${meeting.endTime}`,
    )
    .join(" · ");
}

export function formatCourseScheduleDetails(
  schedule: readonly CourseMeeting[],
) {
  if (schedule.length === 0) {
    return "No scheduled class meetings";
  }

  return schedule
    .map(
      (meeting) =>
        `${fullDayLabels[meeting.day]} ${meeting.startTime}–${meeting.endTime}, room ${meeting.room}, group ${meeting.group}`,
    )
    .join("; ");
}
