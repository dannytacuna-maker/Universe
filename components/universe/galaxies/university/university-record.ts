export type UniversityCourseId = string;

export type UniversityAssignmentStatus =
  "complete" | "in-progress" | "planned" | "submitted";

export type UniversityAssignment = Readonly<{
  courseId: UniversityCourseId;
  createdAt: string;
  details: string;
  dueAt: string;
  id: string;
  status: UniversityAssignmentStatus;
  title: string;
  updatedAt: string;
}>;

export type NewUniversityAssignment = Omit<
  UniversityAssignment,
  "createdAt" | "id" | "updatedAt"
>;

export type UniversityAssignmentUpdate = NewUniversityAssignment &
  Readonly<{ id: string }>;

export type UniversityGrade = Readonly<{
  courseId: UniversityCourseId;
  createdAt: string;
  id: string;
  label: string;
  maximumScore: number;
  occurredOn: string;
  score: number;
  updatedAt: string;
  weightPercent: number | null;
}>;

export type NewUniversityGrade = Omit<
  UniversityGrade,
  "createdAt" | "id" | "updatedAt"
>;

export type UniversityNoteKind =
  | "assignment"
  | "final"
  | "midterm"
  | "note"
  | "presentation";

export const universityNoteKindLabels = {
  assignment: "Assignment",
  final: "Final",
  midterm: "Midterm",
  note: "Note",
  presentation: "Presentation",
} as const satisfies Record<UniversityNoteKind, string>;

/** Career / ops deliverables (Work section). */
export const workLaneNoteKinds = [
  "assignment",
  "presentation",
  "note",
] as const satisfies readonly UniversityNoteKind[];

/** Studies — courses own exams and deliverables. */
export const universityLaneNoteKinds = [
  "midterm",
  "final",
  "assignment",
  "presentation",
  "note",
] as const satisfies readonly UniversityNoteKind[];

export type OpsLane = "work" | "university";

export function noteKindsForLane(
  lane: OpsLane,
): readonly UniversityNoteKind[] {
  return lane === "work" ? workLaneNoteKinds : universityLaneNoteKinds;
}

export function normalizeUniversityNoteKind(
  value: string | null | undefined,
): UniversityNoteKind {
  switch (value) {
    case "assignment":
    case "final":
    case "midterm":
    case "note":
    case "presentation":
      return value;
    case "reflection":
      return "note";
    default:
      return "note";
  }
}

export type UniversityNote = Readonly<{
  content: string;
  courseId: UniversityCourseId;
  createdAt: string;
  id: string;
  kind: UniversityNoteKind;
  /** Optional calendar date for class announcements (YYYY-MM-DD). */
  notedOn: string | null;
  updatedAt: string;
}>;

export type NewUniversityNote = Omit<
  UniversityNote,
  "createdAt" | "id" | "updatedAt"
>;

export type UniversityNoteUpdate = NewUniversityNote &
  Readonly<{
    id: string;
  }>;

export type UniversityData = Readonly<{
  assignments: readonly UniversityAssignment[];
  grades: readonly UniversityGrade[];
  notes: readonly UniversityNote[];
}>;
