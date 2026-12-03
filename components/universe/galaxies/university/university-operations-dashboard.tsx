"use client";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useNimbusWorkspace } from "@/components/dashboard/use-nimbus-workspace";
import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import { NimbusWorkspace } from "@/components/ui/nimbus-workspace";
import {
  motionDistance,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";
import { moduleLabel } from "@/lib/workspace-modules";

import {
  addUniversityCourse,
  getUniversityCourseSnapshot,
  listActiveUniversityCourses,
  resolveUniversityCourseScheduleLabel,
  subscribeUniversityCourseCatalog,
  updateUniversityCourseMeta,
} from "./university-course-catalog";
import { UniversityNotePanel } from "./university-note-panel";
import type {
  OpsLane,
  UniversityCourseId,
  UniversityNote,
} from "./university-record";
import { noteKindsForLane } from "./university-record";
import styles from "./university-operations-dashboard.module.css";
import { UniversityTwinMonthCalendar } from "./university-twin-month-calendar";
import type { UniversityRecordsController } from "./use-university-records";

type UniversityOperationsDashboardProps = Readonly<{
  courseId?: UniversityCourseId | null;
  /** Admin craft — needs-this-week focus, no twin month. */
  craftPreview?: boolean;
  defaultExpanded?: boolean;
  isVisible: boolean;
  lane?: OpsLane;
  onCourseChange?: (courseId: UniversityCourseId) => void;
  records: UniversityRecordsController;
}>;

function notesForCourse(
  notes: readonly UniversityNote[],
  courseId: UniversityCourseId,
) {
  return notes
    .filter((note) => note.courseId === courseId)
    .toSorted((first, second) => {
      const firstKey = first.notedOn ?? first.updatedAt;
      const secondKey = second.notedOn ?? second.updatedAt;
      return secondKey.localeCompare(firstKey);
    });
}

export function UniversityOperationsDashboard({
  courseId,
  craftPreview = false,
  defaultExpanded = false,
  isVisible,
  lane = "university",
  onCourseChange,
  records,
}: UniversityOperationsDashboardProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const toast = useNimbusToast();
  const { workspace } = useNimbusWorkspace();
  const domainLabel =
    lane === "work"
      ? moduleLabel("work", workspace)
      : moduleLabel("university", workspace);
  const catalogTick = useSyncExternalStore(
    subscribeUniversityCourseCatalog,
    getUniversityCourseSnapshot,
    getUniversityCourseSnapshot,
  );
  const isDemoWork = lane === "work";
  const laneKinds = noteKindsForLane(lane);
  const laneKindSet = useMemo(
    () => new Set<string>(laneKinds),
    [laneKinds],
  );

  const filteredCourses = useMemo(
    () => listActiveUniversityCourses({ demoMode: isDemoWork }),
    [catalogTick, isDemoWork],
  );

  const [internalCourseId, setInternalCourseId] = useState<UniversityCourseId>(
    filteredCourses[0]?.id ?? "logistics",
  );
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [logOpen, setLogOpen] = useState(false);
  const [courseEditor, setCourseEditor] = useState<
    | { mode: "add" }
    | {
        mode: "edit";
        courseId: string;
        displayName: string;
        scheduleLabel: string;
      }
    | null
  >(null);
  const [nameDraft, setNameDraft] = useState("");
  const [scheduleLabelDraft, setScheduleLabelDraft] = useState("");

  useEffect(() => {
    const firstCourse = filteredCourses[0];
    if (!firstCourse) return;
    if (!filteredCourses.some((course) => course.id === internalCourseId)) {
      setInternalCourseId(firstCourse.id);
    }
  }, [filteredCourses, internalCourseId]);

  const activeCourseId = courseId ?? internalCourseId;
  const activeCourse =
    filteredCourses.find((course) => course.id === activeCourseId) ??
    filteredCourses[0] ??
    null;

  const courseNotes = useMemo(() => {
    if (!activeCourse) return [];
    return notesForCourse(records.notes, activeCourse.id).filter((note) =>
      laneKindSet.has(note.kind),
    );
  }, [activeCourse, laneKindSet, records.notes]);

  const calendarNotes = useMemo(() => {
    const courseIds = new Set(filteredCourses.map((course) => course.id));
    return records.notes.filter(
      (note) => courseIds.has(note.courseId) && laneKindSet.has(note.kind),
    );
  }, [filteredCourses, laneKindSet, records.notes]);

  const courseNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const course of filteredCourses) {
      map.set(course.id, course.displayName);
    }
    return map;
  }, [filteredCourses]);

  const laneNoteTotal = useMemo(() => {
    const courseIds = new Set(filteredCourses.map((course) => course.id));
    return records.notes.filter(
      (note) => courseIds.has(note.courseId) && laneKindSet.has(note.kind),
    ).length;
  }, [filteredCourses, laneKindSet, records.notes]);

  const selectCourse = (selectedCourseId: UniversityCourseId) => {
    setInternalCourseId(selectedCourseId);
    setIsExpanded(true);
    setLogOpen(true);
    onCourseChange?.(selectedCourseId);
  };

  const closeLog = () => setLogOpen(false);

  const needsThisWeek = useMemo(() => {
    const now = Date.now();
    const weekEnd = now + 7 * 24 * 60 * 60 * 1000;
    const courseIds = new Set(filteredCourses.map((course) => course.id));
    return records.assignments
      .filter((assignment) => {
        if (!courseIds.has(assignment.courseId)) return false;
        if (assignment.status === "complete" || assignment.status === "submitted") {
          return false;
        }
        const due = Date.parse(assignment.dueAt);
        if (Number.isNaN(due)) return false;
        return due <= weekEnd;
      })
      .toSorted((first, second) => first.dueAt.localeCompare(second.dueAt))
      .slice(0, 8);
  }, [filteredCourses, records.assignments]);

  const statusLine = records.isLoading
    ? `Opening ${domainLabel.toLowerCase()}`
    : filteredCourses.length === 0
      ? isDemoWork
        ? "Add your first deliverable to get started."
        : "Add your first course to get started."
      : craftPreview
        ? needsThisWeek.length === 0
          ? "Nothing due this week. Pick a course to open its log."
          : `${needsThisWeek.length} due soon — open a course to act.`
        : `Select a ${isDemoWork ? "project" : "course"} to open its log.`;

  const logRevealTransition = shouldReduceMotion
    ? { duration: 0.01 }
    : { duration: 0.48, ease: motionEase.out };

  if (!isVisible) {
    return null;
  }

  const closeCourseEditor = () => {
    setCourseEditor(null);
    setNameDraft("");
    setScheduleLabelDraft("");
  };

  const openAddCourse = () => {
    setCourseEditor({ mode: "add" });
    setNameDraft("");
    setScheduleLabelDraft("");
  };

  const openEditCourse = (course: (typeof filteredCourses)[number]) => {
    setCourseEditor({
      mode: "edit",
      courseId: course.id,
      displayName: course.displayName,
      scheduleLabel: resolveUniversityCourseScheduleLabel(course),
    });
    setNameDraft(course.displayName);
    setScheduleLabelDraft(resolveUniversityCourseScheduleLabel(course));
  };

  const commitCourseEditor = () => {
    if (courseEditor === null) return;
    try {
      if (courseEditor.mode === "add") {
        const course = addUniversityCourse(nameDraft);
        if (scheduleLabelDraft.trim()) {
          updateUniversityCourseMeta(course.id, {
            scheduleLabel: scheduleLabelDraft,
          });
        }
        closeCourseEditor();
        selectCourse(course.id);
        toast.push({
          title: isDemoWork ? "Project added" : "Course added",
          detail: course.displayName,
          tone: "success",
        });
        return;
      }

      updateUniversityCourseMeta(courseEditor.courseId, {
        displayName: nameDraft,
        scheduleLabel: scheduleLabelDraft,
      });
      closeCourseEditor();
      toast.push({
        title: isDemoWork ? "Project updated" : "Course updated",
        detail: nameDraft.trim(),
        tone: "success",
      });
    } catch (error) {
      toast.push({
        title: courseEditor.mode === "add" ? "Couldn’t add" : "Couldn’t update",
        detail: error instanceof Error ? error.message : "Try again.",
        tone: "danger",
      });
    }
  };

  return (
    <NimbusWorkspace
      description={statusLine}
      eyebrow={`Workspace · ${domainLabel}`}
      isBusy={records.isLoading}
      isOpen={isExpanded}
      onOpenChange={setIsExpanded}
      status={statusLine}
      surfaceId="university-operations"
      title={domainLabel}
    >
      {records.storageError !== null ? (
        <div className={styles.errorState} role="alert">
          <strong>{domainLabel} records are unavailable</strong>
          <p>{records.storageError}</p>
        </div>
      ) : null}

      <div
        className={`${styles.overview} ${styles.overviewCompact}`}
        data-craft={craftPreview ? "focus" : undefined}
        data-log-open={logOpen ? "true" : undefined}
      >
        {craftPreview ? (
          <section className={styles.needsWeek} aria-label="Needs this week">
            <header className={styles.needsWeekHeader}>
              <div>
                <p className={styles.surfaceEyebrow}>This week</p>
                <h3>Needs you</h3>
              </div>
              <p className={styles.surfaceMeta}>
                {needsThisWeek.length === 0 ? "Clear" : needsThisWeek.length}
              </p>
            </header>
            {needsThisWeek.length === 0 ? (
              <p className={styles.needsWeekEmpty}>
                Nothing due in the next seven days.
              </p>
            ) : (
              <ul className={styles.needsWeekList}>
                {needsThisWeek.map((assignment) => {
                  const courseName =
                    courseNameById.get(assignment.courseId) ?? "Course";
                  const overdue =
                    Date.parse(assignment.dueAt) < Date.now();
                  return (
                    <li key={assignment.id}>
                      <button
                        className={styles.needsWeekItem}
                        data-overdue={overdue ? "true" : undefined}
                        onClick={() => selectCourse(assignment.courseId)}
                        type="button"
                      >
                        <span className={styles.needsWeekCopy}>
                          <strong>{assignment.title}</strong>
                          <small>{courseName}</small>
                        </span>
                        <time dateTime={assignment.dueAt}>
                          {new Intl.DateTimeFormat("en-GB", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          }).format(new Date(assignment.dueAt))}
                        </time>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        <div className={styles.overviewLayout}>
          <section className={`${styles.surface} ${styles.coursesSurface}`}>
            <header className={styles.surfaceHeader}>
              <div>
                <p className={styles.surfaceEyebrow}>
                  {isDemoWork ? "Projects" : "Courses"}
                </p>
                <h3>{isDemoWork ? "Active" : "Your courses"}</h3>
              </div>
              <div className={styles.courseHeaderActions}>
                <p
                  className={styles.surfaceMeta}
                  title={`${filteredCourses.length} ${isDemoWork ? "projects" : "courses"} · ${laneNoteTotal} notes`}
                >
                  {laneNoteTotal}
                </p>
                <button
                  className={styles.addCourseButton}
                  onClick={openAddCourse}
                  type="button"
                >
                  Add
                </button>
              </div>
            </header>

            <div className={`scroll-line ${styles.courseRailList}`}>
              {filteredCourses.length === 0 ? (
                <div className={styles.emptyState}>
                  <strong>
                    {isDemoWork ? "No projects yet" : "No courses yet"}
                  </strong>
                  <p>
                    {isDemoWork
                      ? "Add a deliverable stream for the work you’re shipping."
                      : "Add the courses for this term."}
                  </p>
                  <button
                    className={styles.addCourseButton}
                    onClick={openAddCourse}
                    type="button"
                  >
                    {isDemoWork ? "Add deliverable" : "Add course"}
                  </button>
                </div>
              ) : (
                filteredCourses.map((course, index) => {
                  const selected =
                    logOpen && activeCourse?.id === course.id;
                  const count = notesForCourse(records.notes, course.id).filter(
                    (note) => laneKindSet.has(note.kind),
                  ).length;
                  return (
                    <div
                      className={styles.courseRailRow}
                      data-active={selected}
                      key={course.id}
                    >
                      <motion.button
                        animate={
                          shouldReduceMotion
                            ? undefined
                            : { opacity: 1, y: 0 }
                        }
                        className={styles.courseRailCard}
                        data-active={selected}
                        initial={
                          shouldReduceMotion
                            ? false
                            : { opacity: 0, y: motionDistance.enterY }
                        }
                        onClick={() => selectCourse(course.id)}
                        transition={{
                          delay: shouldReduceMotion
                            ? 0
                            : Math.min(index * 0.04, 0.2),
                          duration: motionDurations.cardEnter,
                          ease: motionEase.out,
                        }}
                        type="button"
                      >
                        <span className={styles.courseCardCopy}>
                          <strong>{course.displayName}</strong>
                          <small>
                            {resolveUniversityCourseScheduleLabel(course) ||
                              (isDemoWork ? "Active project" : "No meetings")}
                          </small>
                        </span>
                        <span className={styles.courseRailCount}>{count}</span>
                      </motion.button>
                      <button
                        className={styles.renameButton}
                        onClick={() => openEditCourse(course)}
                        type="button"
                      >
                        Edit
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <div className={styles.courseLogSlot} aria-hidden={!logOpen}>
            <AnimatePresence initial={false}>
              {logOpen && activeCourse ? (
                <motion.div
                  animate={{ x: "0%" }}
                  className={styles.courseLogPanel}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : {
                          x: "-100%",
                          transition: {
                            duration: 0.36,
                            ease: motionEase.ui,
                          },
                        }
                  }
                  initial={
                    shouldReduceMotion ? { opacity: 0 } : { x: "-100%" }
                  }
                  key={`log-${activeCourse.id}`}
                  transition={logRevealTransition}
                >
                  <UniversityNotePanel
                    allowedKinds={laneKinds}
                    compact
                    courseId={activeCourse.id}
                    courseName={activeCourse.displayName}
                    notes={courseNotes}
                    onAdd={records.addNote}
                    onCollapse={closeLog}
                    onEdit={records.editNote}
                    onRemove={records.removeNote}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {craftPreview ? null : (
            <aside
              className={styles.overviewAside}
              data-minimized={logOpen ? "true" : undefined}
            >
              <UniversityTwinMonthCalendar
                activeCourseId={activeCourse?.id ?? ""}
                courseNameById={courseNameById}
                minimized={logOpen}
                notes={calendarNotes}
                onSelectCourse={selectCourse}
              />
            </aside>
          )}
        </div>
      </div>

      <NimbusDrawer
        footer={
          courseEditor === null ? null : (
            <>
              <button
                className={styles.drawerGhost}
                onClick={closeCourseEditor}
                type="button"
              >
                Cancel
              </button>
              <button
                className={styles.drawerSave}
                form="course-editor-form"
                type="submit"
              >
                Save
              </button>
            </>
          )
        }
        isOpen={courseEditor !== null}
        onClose={closeCourseEditor}
        title={
          courseEditor?.mode === "edit"
            ? isDemoWork
              ? "Edit project"
              : "Edit course"
            : isDemoWork
              ? "New project"
              : "New course"
        }
      >
        {courseEditor === null ? null : (
          <form
            className={styles.courseEditor}
            id="course-editor-form"
            onSubmit={(event) => {
              event.preventDefault();
              commitCourseEditor();
            }}
          >
            <label className={styles.courseEditorField}>
              <span>{isDemoWork ? "Project name" : "Course name"}</span>
              <input
                data-autofocus="true"
                onChange={(event) => setNameDraft(event.target.value)}
                placeholder={
                  isDemoWork ? "Client Success Launch" : "Course name"
                }
                value={nameDraft}
              />
            </label>
            <label className={styles.courseEditorField}>
              <span>{isDemoWork ? "Subtitle" : "Schedule"}</span>
              <input
                onChange={(event) => setScheduleLabelDraft(event.target.value)}
                placeholder={
                  isDemoWork
                    ? "Independent project"
                    : "Mon + Thu · 16:30–18:30"
                }
                value={scheduleLabelDraft}
              />
            </label>
          </form>
        )}
      </NimbusDrawer>
    </NimbusWorkspace>
  );
}
