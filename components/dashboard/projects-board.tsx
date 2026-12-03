"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { NimbusDatePopover } from "@/components/ui/nimbus-date-popover";
import { NimbusDrawer } from "@/components/ui/nimbus-drawer";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import { PillSelect } from "@/components/ui/pill-select";
import { listActiveUniversityCourses } from "@/components/universe/galaxies/university/university-course-catalog";
import { useUniversityRecords } from "@/components/universe/galaxies/university/use-university-records";
import {
  motionDistance,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";
import {
  compressProjectImage,
  emptyProjectDraft,
  projectStageDotColors,
  projectStageLabels,
  projectStages,
  projectUrgentDotColor,
  sortProjectsByDate,
  type NimbusProject,
  type NimbusProjectDraft,
  type ProjectStage,
} from "@/lib/nimbus-projects";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import {
  ProjectsAlertIcon,
  ProjectsCalendarIcon,
  ProjectsCheckCircleIcon,
  ProjectsCircleDotIcon,
  ProjectsCircleHalfIcon,
  ProjectsCircleIcon,
  ProjectsColumnsIcon,
  ProjectsListIcon,
  ProjectsPlusIcon,
} from "./projects-icons";
import styles from "./projects-board.module.css";
import { useNimbusProjects } from "./use-nimbus-projects";

function StageIcon({ stage }: Readonly<{ stage: ProjectStage }>) {
  switch (stage) {
    case "todo":
      return <ProjectsCircleIcon size={14} />;
    case "in-progress":
      return <ProjectsCircleHalfIcon size={14} />;
    case "in-review":
      return <ProjectsCircleDotIcon size={14} />;
    case "done":
      return <ProjectsCheckCircleIcon size={14} />;
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

const DRAG_ACTIVATE_PX = 6;

type ColumnRect = Readonly<{
  bottom: number;
  left: number;
  right: number;
  stage: ProjectStage;
  top: number;
}>;

type DragSession = {
  activated: boolean;
  grabOffsetX: number;
  grabOffsetY: number;
  height: number;
  id: string;
  originStage: ProjectStage;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  width: number;
};

type DragGhost = Readonly<{
  height: number;
  id: string;
  label: string;
  title: string;
  width: number;
  x: number;
  y: number;
}>;

const stageOptions = projectStages.map((stage) => ({
  label: projectStageLabels[stage],
  value: stage,
}));

const opsKindOptions = [
  { label: "Assignment", value: "assignment" },
  { label: "Presentation", value: "presentation" },
] as const;

function formatDue(dateKey: string | null) {
  if (!dateKey) return null;
  const date = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function isProjectStageAttr(
  value: string | null | undefined,
): value is ProjectStage {
  return (
    value === "todo" ||
    value === "in-progress" ||
    value === "in-review" ||
    value === "done"
  );
}

function readColumnRects(): ColumnRect[] {
  if (typeof document === "undefined") return [];
  const nodes = document.querySelectorAll<HTMLElement>(
    "[data-projects-column][data-stage]",
  );
  const rects: ColumnRect[] = [];
  for (const node of nodes) {
    const stage = node.getAttribute("data-stage");
    if (!isProjectStageAttr(stage)) continue;
    const rect = node.getBoundingClientRect();
    rects.push({
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      stage,
      top: rect.top,
    });
  }
  return rects;
}

/** Hit-test with X-first fallback so short columns still accept drops. */
function stageFromRects(
  clientX: number,
  clientY: number,
  rects: readonly ColumnRect[],
): ProjectStage | null {
  for (const rect of rects) {
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      return rect.stage;
    }
  }

  let best: { stage: ProjectStage; dist: number } | null = null;
  for (const rect of rects) {
    if (clientX < rect.left - 32 || clientX > rect.right + 32) continue;
    const cx = (rect.left + rect.right) / 2;
    const cy = (rect.top + rect.bottom) / 2;
    const dist = Math.hypot(clientX - cx, clientY - cy);
    if (!best || dist < best.dist) best = { dist, stage: rect.stage };
  }
  if (best) return best.stage;

  for (const rect of rects) {
    if (clientX >= rect.left && clientX <= rect.right) return rect.stage;
  }
  return null;
}

function ProjectMetaChips({
  project,
  courseName,
}: Readonly<{ project: NimbusProject; courseName?: string | null }>) {
  const due = formatDue(project.dueDateKey);
  const opsLabel =
    project.source.kind === "university-note"
      ? project.source.noteKind === "presentation"
        ? "Presentation"
        : "Assignment"
      : courseName
        ? "Course"
        : null;

  return (
    <div className={styles.cardFooter}>
      <span className={styles.statusDots} aria-hidden="true">
        <i
          className={styles.statusDot}
          style={{ background: projectStageDotColors[project.stage] }}
          title={projectStageLabels[project.stage]}
        />
        {project.urgent ? (
          <i
            className={styles.statusDot}
            style={{ background: projectUrgentDotColor }}
            title="Urgent"
          />
        ) : null}
      </span>
      <span className={styles.metaText}>
        {opsLabel ? `${opsLabel}` : null}
        {opsLabel && courseName ? " · " : null}
        {courseName ? courseName : null}
        {(opsLabel || courseName) && " · "}
        {due ?? "No date"}
        {project.urgent ? " · urgent" : ""}
      </span>
    </div>
  );
}

function ProjectImageDrop({
  busy,
  imageDataUrl,
  onClear,
  onFile,
}: Readonly<{
  busy: boolean;
  imageDataUrl: string | null;
  onClear: () => void;
  onFile: (file: File) => void;
}>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState(false);

  const take = (file: File | undefined) => {
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) return;
    onFile(file);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setHover(true);
  };

  const onDragLeave = () => setHover(false);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setHover(false);
    take(event.dataTransfer.files?.[0]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div className={styles.imageField}>
      <span className={styles.fieldLabel}>Cover image</span>
      {imageDataUrl ? (
        <div className={styles.imagePreview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" src={imageDataUrl} />
          <button
            className={styles.ghostButton}
            onClick={onClear}
            type="button"
          >
            Remove image
          </button>
        </div>
      ) : (
        <div
          aria-label="Upload a cover image. Drop it here, or press Enter to choose one."
          className={styles.dropZone}
          data-busy={busy ? "true" : undefined}
          data-hover={hover ? "true" : undefined}
          onClick={() => inputRef.current?.click()}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onKeyDown={onKeyDown}
          role="button"
          tabIndex={0}
        >
          <span className={styles.dropCore} aria-hidden="true">
            <svg
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
            </svg>
          </span>
          <strong className={styles.dropTitle}>
            {busy ? "Compressing…" : "Drop your image here"}
          </strong>
          <span className={styles.dropHint}>PNG or JPG, up to ~1 MB</span>
          <input
            accept="image/*"
            aria-hidden="true"
            disabled={busy}
            onChange={(event) => {
              take(event.target.files?.[0]);
              event.target.value = "";
            }}
            ref={inputRef}
            tabIndex={-1}
            type="file"
          />
        </div>
      )}
    </div>
  );
}

type ProjectsView = "board" | "list";

type ProjectsBoardProps = Readonly<{
  /** Calmer board + list view (Gr8r-inspired). */
  craftPreview?: boolean;
  /** Admin-only Gr8r depth: search, complete-from-card, due-today. */
  enhancedCraft?: boolean;
}>;

export function ProjectsBoard({
  craftPreview = false,
  enhancedCraft = false,
}: ProjectsBoardProps) {
  const { move, projects, remove, restore, save, saveLinked, syncUniversityNotes } =
    useNimbusProjects();
  const university = useUniversityRecords();
  const toast = useNimbusToast();
  const shouldReduceMotion = useReducedMotion() === true;
  const cardDragEnabled = !shouldReduceMotion;
  const [draft, setDraft] = useState<NimbusProjectDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [opsKind, setOpsKind] = useState<"assignment" | "presentation">(
    "assignment",
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhost | null>(null);
  const [dropStage, setDropStage] = useState<ProjectStage | null>(null);
  const dropStageRef = useRef<ProjectStage | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const columnRectsRef = useRef<ColumnRect[]>([]);
  const ghostElRef = useRef<HTMLDivElement | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ x: number; y: number } | null>(null);
  const dragListenersRef = useRef<{
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
  } | null>(null);
  const [listFilter, setListFilter] = useState<
    "all" | "open" | "overdue" | "dueSoon" | "done"
  >("all");
  const [boardQuery, setBoardQuery] = useState("");
  const [suppressClick, setSuppressClick] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<ProjectsView>("board");
  const [landedId, setLandedId] = useState<string | null>(null);
  const projectsView = craftPreview ? view : "board";

  const courses = useMemo(() => listActiveUniversityCourses(), [university.notes]);

  const courseNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const course of courses) {
      map.set(course.id, course.displayName);
    }
    return map;
  }, [courses]);

  const courseOptions = useMemo(
    () => [
      { label: "None", value: "" },
      ...courses.map((course) => ({
        label: course.displayName,
        value: course.id,
      })),
    ],
    [courses],
  );

  useEffect(() => {
    syncUniversityNotes(
      university.notes.map((note) => ({
        content: note.content,
        courseId: note.courseId,
        courseName: courseNameById.get(note.courseId) ?? "Course",
        id: note.id,
        kind: note.kind,
        notedOn: note.notedOn,
      })),
    );
  }, [courseNameById, syncUniversityNotes, university.notes]);

  useEffect(() => {
    if (dragId) {
      document.documentElement.dataset.projectsDragging = "true";
      document.body.style.cursor = "grabbing";
      document.body.style.userSelect = "none";
    } else {
      delete document.documentElement.dataset.projectsDragging;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
    return () => {
      delete document.documentElement.dataset.projectsDragging;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [dragId]);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
      }
      const listeners = dragListenersRef.current;
      if (listeners) {
        window.removeEventListener("pointermove", listeners.move);
        window.removeEventListener("pointerup", listeners.up);
        window.removeEventListener("pointercancel", listeners.up);
      }
    };
  }, []);

  const clearDrag = () => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    pendingPointerRef.current = null;
    dragSessionRef.current = null;
    dropStageRef.current = null;
    setDragId(null);
    setDragGhost(null);
    setDropStage(null);
  };

  const openCreate = (stage: ProjectStage = "todo") => {
    clearDrag();
    setEditingId(null);
    setOpsKind("assignment");
    setDraft(emptyProjectDraft(stage));
  };

  const quickCreateIntent = useDashboardNavigationStore(
    (state) => state.quickCreateIntent,
  );
  const clearQuickCreate = useDashboardNavigationStore(
    (state) => state.clearQuickCreate,
  );

  useEffect(() => {
    if (quickCreateIntent !== "project") return;
    openCreate("todo");
    clearQuickCreate();
  }, [clearQuickCreate, quickCreateIntent]);

  const openEdit = (project: NimbusProject) => {
    clearDrag();
    setEditingId(project.id);
    setOpsKind(
      project.source.kind === "university-note"
        ? project.source.noteKind
        : "assignment",
    );
    setDraft({
      description: project.description,
      dueDateKey: project.dueDateKey ?? "",
      imageDataUrl: project.imageDataUrl,
      label: project.label,
      linkedCourseId: project.linkedCourseId ?? "",
      stage: project.stage,
      title: project.title,
      urgent: project.urgent,
    });
  };

  const closeDrawer = () => {
    setDraft(null);
    setEditingId(null);
    setSaving(false);
  };

  const saveDraft = async (event: FormEvent) => {
    event.preventDefault();
    if (draft === null || saving) return;
    setSaving(true);
    try {
      const linkedCourseId = draft.linkedCourseId.trim();
      if (!editingId && linkedCourseId) {
        const courseName =
          courseNameById.get(linkedCourseId) ?? "Course";
        const note = await university.addNote({
          content: draft.title.trim(),
          courseId: linkedCourseId,
          kind: opsKind,
          notedOn: draft.dueDateKey.trim() || null,
        });
        saveLinked(draft, {
          courseId: linkedCourseId,
          courseName,
          noteId: note.id,
          noteKind: opsKind,
        });
      } else {
        save(draft, editingId ?? undefined);
      }
      closeDrawer();
    } catch (error) {
      toast.push({
        title: "Couldn’t save",
        detail: error instanceof Error ? error.message : "Try again.",
        tone: "danger",
      });
      setSaving(false);
    }
  };

  const deleteCurrent = () => {
    if (!editingId) return;
    const snapshot = projects.find((project) => project.id === editingId);
    if (!snapshot) return;
    remove(editingId);
    closeDrawer();
    toast.push({
      title: "Project deleted",
      detail: snapshot.title,
      tone: "danger",
      onUndo: () => {
        restore(snapshot);
        toast.push({
          title: "Project restored",
          detail: snapshot.title,
          tone: "success",
        });
      },
    });
  };

  const onPickImage = async (file: File) => {
    if (draft === null) return;
    setImageBusy(true);
    try {
      const imageDataUrl = await compressProjectImage(file);
      setDraft({ ...draft, imageDataUrl });
    } catch (error) {
      toast.push({
        title: "Couldn’t attach image",
        detail: error instanceof Error ? error.message : "Try another file.",
        tone: "danger",
      });
    } finally {
      setImageBusy(false);
    }
  };

  const finishPointerDrag = (clientX: number, clientY: number) => {
    const session = dragSessionRef.current;
    const listeners = dragListenersRef.current;
    if (listeners) {
      window.removeEventListener("pointermove", listeners.move);
      window.removeEventListener("pointerup", listeners.up);
      window.removeEventListener("pointercancel", listeners.up);
      dragListenersRef.current = null;
    }

    if (!session?.activated) {
      clearDrag();
      return;
    }

    columnRectsRef.current = readColumnRects();
    const stage =
      dropStageRef.current ??
      stageFromRects(clientX, clientY, columnRectsRef.current);

    if (stage && stage !== session.originStage) {
      move(session.id, stage);
      setSuppressClick(true);
      setLandedId(session.id);
      window.setTimeout(() => {
        setLandedId((current) => (current === session.id ? null : current));
      }, 420);
    }
    clearDrag();
  };

  const onCardPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    project: NimbusProject,
  ) => {
    if (!cardDragEnabled || event.button !== 0) return;
    if (dragSessionRef.current) return;

    const rect = event.currentTarget.getBoundingClientRect();
    dragSessionRef.current = {
      activated: false,
      grabOffsetX: event.clientX - rect.left,
      grabOffsetY: event.clientY - rect.top,
      height: rect.height,
      id: project.id,
      originStage: project.stage,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      width: rect.width,
    };
    setSuppressClick(false);

    const onMove = (moveEvent: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || moveEvent.pointerId !== session.pointerId) return;

      const dx = moveEvent.clientX - session.startClientX;
      const dy = moveEvent.clientY - session.startClientY;

      if (!session.activated) {
        if (Math.hypot(dx, dy) < DRAG_ACTIVATE_PX) return;
        session.activated = true;
        setSuppressClick(true);
        columnRectsRef.current = readColumnRects();
        dropStageRef.current = session.originStage;
        setDropStage(session.originStage);
        setDragId(session.id);
        setDragGhost({
          height: session.height,
          id: session.id,
          label: project.label,
          title: project.title,
          width: session.width,
          x: moveEvent.clientX - session.grabOffsetX,
          y: moveEvent.clientY - session.grabOffsetY,
        });
      }

      moveEvent.preventDefault();
      pendingPointerRef.current = {
        x: moveEvent.clientX,
        y: moveEvent.clientY,
      };
      if (dragRafRef.current !== null) return;
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        const point = pendingPointerRef.current;
        const active = dragSessionRef.current;
        if (!point || !active?.activated) return;

        const ghost = ghostElRef.current;
        if (ghost) {
          const x = point.x - active.grabOffsetX;
          const y = point.y - active.grabOffsetY;
          ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }

        // Refresh every frame so board scroll during drag stays accurate.
        columnRectsRef.current = readColumnRects();
        const stage = stageFromRects(
          point.x,
          point.y,
          columnRectsRef.current,
        );
        if (stage !== dropStageRef.current) {
          dropStageRef.current = stage;
          setDropStage(stage);
        }
      });
    };

    const onUp = (upEvent: PointerEvent) => {
      const session = dragSessionRef.current;
      if (session && upEvent.pointerId !== session.pointerId) return;
      finishPointerDrag(upEvent.clientX, upEvent.clientY);
    };

    dragListenersRef.current = { move: onMove, up: onUp };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const linkedLocked =
    editingId !== null &&
    projects.find((project) => project.id === editingId)?.source.kind ===
      "university-note";

  const overview = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const weekEnd = new Date();
    weekEnd.setDate(weekEnd.getDate() + 7);
    const weekKey = weekEnd.toISOString().slice(0, 10);
    let overdue = 0;
    let dueSoon = 0;
    let done = 0;
    let open = 0;
    for (const project of projects) {
      if (project.stage === "done") {
        done += 1;
        continue;
      }
      open += 1;
      if (!project.dueDateKey) continue;
      if (project.dueDateKey < todayKey) overdue += 1;
      else if (project.dueDateKey <= weekKey) dueSoon += 1;
    }
    return { done, dueSoon, open, overdue, total: projects.length };
  }, [projects]);

  const listProjects = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const weekEnd = new Date();
    weekEnd.setDate(weekEnd.getDate() + 7);
    const weekKey = weekEnd.toISOString().slice(0, 10);

    const matches = (project: NimbusProject) => {
      switch (listFilter) {
        case "all":
          return true;
        case "open":
          return project.stage !== "done";
        case "done":
          return project.stage === "done";
        case "overdue":
          return (
            project.stage !== "done" &&
            project.dueDateKey !== null &&
            project.dueDateKey < todayKey
          );
        case "dueSoon":
          return (
            project.stage !== "done" &&
            project.dueDateKey !== null &&
            project.dueDateKey >= todayKey &&
            project.dueDateKey <= weekKey
          );
        default: {
          const exhaustive: never = listFilter;
          return exhaustive;
        }
      }
    };

    return projectStages.flatMap((stage) =>
      sortProjectsByDate(
        projects.filter(
          (project) => project.stage === stage && matches(project),
        ),
      ),
    );
  }, [listFilter, projects]);

  const showOverviewFilter = (next: typeof listFilter) => {
    setListFilter(next);
    setView("list");
  };

  const queryNeedle = boardQuery.trim().toLowerCase();
  const projectMatchesQuery = (project: NimbusProject) => {
    if (!queryNeedle) return true;
    return (
      project.title.toLowerCase().includes(queryNeedle) ||
      project.label.toLowerCase().includes(queryNeedle) ||
      project.description.toLowerCase().includes(queryNeedle)
    );
  };

  const toggleComplete = (project: NimbusProject) => {
    const nextStage: ProjectStage =
      project.stage === "done" ? "todo" : "done";
    move(project.id, nextStage);
    setLandedId(project.id);
    window.setTimeout(() => {
      setLandedId((current) => (current === project.id ? null : current));
    }, 420);
  };

  return (
    <section
      aria-label="Projects"
      className={styles.page}
      data-craft={craftPreview ? "focus" : undefined}
      data-dragging={dragId ? "true" : undefined}
      data-view={projectsView}
    >
      <header className={styles.header}>
        <div className={styles.headerLead}>
          {craftPreview ? (
            <>
              <h2 className={styles.pageTitle}>Projects</h2>
              <p className={styles.summary}>
                {overview.total === 0
                  ? "Nothing yet — add a project to track."
                  : `${overview.open} open · ${overview.done} done`}
              </p>
            </>
          ) : (
            <p className={styles.summary}>
              {projects.length === 0
                ? "No projects yet"
                : `${projects.length} project${projects.length === 1 ? "" : "s"} · undated first, then by date`}
            </p>
          )}
        </div>
        <div className={styles.headerActions}>
          {craftPreview ? (
            <div className={styles.viewToggle} role="group" aria-label="View">
              <button
                data-active={projectsView === "board"}
                onClick={() => {
                  setListFilter("all");
                  setView("board");
                }}
                type="button"
              >
                <ProjectsColumnsIcon size={14} />
                Board
              </button>
              <button
                data-active={projectsView === "list"}
                onClick={() => {
                  setListFilter("all");
                  setView("list");
                }}
                type="button"
              >
                <ProjectsListIcon size={14} />
                List
              </button>
            </div>
          ) : null}
          <button
            className={styles.addButton}
            onClick={() => openCreate("todo")}
            type="button"
          >
            {craftPreview ? (
              <>
                <ProjectsPlusIcon size={14} />
                New project
              </>
            ) : (
              "New project"
            )}
          </button>
        </div>
      </header>

      {craftPreview && enhancedCraft ? (
        <div className={styles.boardToolbar}>
          <input
            aria-label="Search projects"
            className={styles.boardSearch}
            onChange={(event) => setBoardQuery(event.target.value)}
            placeholder="Search projects…"
            type="search"
            value={boardQuery}
          />
        </div>
      ) : null}

      {craftPreview && overview.total > 0 ? (
        <div className={styles.overviewStrip} aria-label="Project overview">
          <button
            className={styles.stat}
            data-active={
              projectsView === "list" && listFilter === "open"
                ? "true"
                : undefined
            }
            onClick={() => showOverviewFilter("open")}
            type="button"
          >
            <span className={styles.statValue}>{overview.open}</span>
            <span className={styles.statLabel}>Open</span>
          </button>
          <button
            className={styles.stat}
            data-active={
              projectsView === "list" && listFilter === "overdue"
                ? "true"
                : undefined
            }
            data-tone={overview.overdue > 0 ? "danger" : undefined}
            onClick={() => showOverviewFilter("overdue")}
            type="button"
          >
            <span className={styles.statValue}>{overview.overdue}</span>
            <span className={styles.statLabel}>Overdue</span>
          </button>
          <button
            className={styles.stat}
            data-active={
              projectsView === "list" && listFilter === "dueSoon"
                ? "true"
                : undefined
            }
            onClick={() => showOverviewFilter("dueSoon")}
            type="button"
          >
            <span className={styles.statValue}>{overview.dueSoon}</span>
            <span className={styles.statLabel}>Due soon</span>
          </button>
          <button
            className={styles.stat}
            data-active={
              projectsView === "list" && listFilter === "done"
                ? "true"
                : undefined
            }
            data-tone="ok"
            onClick={() => showOverviewFilter("done")}
            type="button"
          >
            <span className={styles.statValue}>{overview.done}</span>
            <span className={styles.statLabel}>Done</span>
          </button>
        </div>
      ) : null}

      {projectsView === "list" ? (
        <div className={styles.listView}>
          {listProjects.length === 0 ? (
            <p className={styles.emptyList}>
              {listFilter === "all"
                ? "No projects yet. Create one to see it here."
                : "Nothing in this filter."}
            </p>
          ) : (
            <ul className={styles.list}>
              {listProjects.map((project, index) => {
                const courseName = project.linkedCourseId
                  ? courseNameById.get(project.linkedCourseId)
                  : null;
                const due = formatDue(project.dueDateKey);
                return (
                  <motion.li
                    animate={
                      shouldReduceMotion ? undefined : { opacity: 1, y: 0 }
                    }
                    initial={
                      shouldReduceMotion
                        ? false
                        : { opacity: 0, y: motionDistance.enterY }
                    }
                    key={project.id}
                    transition={{
                      delay: shouldReduceMotion
                        ? 0
                        : Math.min(index * 0.03, 0.28),
                      duration: motionDurations.cardEnter,
                      ease: motionEase.out,
                    }}
                  >
                    <button
                      className={styles.listRow}
                      data-done={
                        project.stage === "done" ? "true" : undefined
                      }
                      onClick={() => openEdit(project)}
                      type="button"
                    >
                      <span
                        className={styles.listStageIcon}
                        data-stage={project.stage}
                      >
                        <StageIcon stage={project.stage} />
                      </span>
                      <span className={styles.listMain}>
                        <strong>{project.title}</strong>
                        <small>
                          {projectStageLabels[project.stage]}
                          {courseName ? ` · ${courseName}` : ""}
                          {project.urgent ? " · Urgent" : ""}
                        </small>
                      </span>
                      <span className={styles.listDue}>
                        {due ?? "No date"}
                      </span>
                    </button>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <>
        <div className={styles.board}>
            {projectStages.map((stage) => {
              const columnProjects = sortProjectsByDate(
                projects.filter(
                  (project) =>
                    project.stage === stage && projectMatchesQuery(project),
                ),
              );
              return (
                <section
                  aria-label={projectStageLabels[stage]}
                  className={styles.column}
                  data-drop={dropStage === stage ? "true" : undefined}
                  data-projects-column=""
                  data-stage={stage}
                  key={stage}
                >
                  <header className={styles.columnHead}>
                    <h3
                      className={styles.columnTitle}
                      data-stage={stage}
                    >
                      {craftPreview ? (
                        <span className={styles.columnIcon}>
                          <StageIcon stage={stage} />
                        </span>
                      ) : (
                        <i
                          aria-hidden="true"
                          className={styles.columnDot}
                          style={{ background: projectStageDotColors[stage] }}
                        />
                      )}
                      {projectStageLabels[stage]}
                    </h3>
                    <span className={styles.count}>
                      {columnProjects.length}
                    </span>
                    {craftPreview ? (
                      <button
                        aria-label={`Add to ${projectStageLabels[stage]}`}
                        className={styles.columnAdd}
                        onClick={() => openCreate(stage)}
                        type="button"
                      >
                        <ProjectsPlusIcon size={14} />
                      </button>
                    ) : null}
                  </header>
                  <div className={`scroll-line ${styles.columnBody}`}>
                    {columnProjects.length === 0 ? (
                      <p className={styles.emptyColumn}>
                        {dragId
                          ? "Drop here"
                          : craftPreview
                            ? "No cards"
                            : "Drop a card here"}
                      </p>
                    ) : (
                      columnProjects.map((project) => {
                        const isDragging = dragId === project.id;
                        const courseName = project.linkedCourseId
                          ? courseNameById.get(project.linkedCourseId)
                          : null;
                        const due = formatDue(project.dueDateKey);
                        const todayKey = new Date().toISOString().slice(0, 10);
                        const overdue =
                          project.stage !== "done" &&
                          project.dueDateKey !== null &&
                          project.dueDateKey < todayKey;
                        const dueToday =
                          project.stage !== "done" &&
                          project.dueDateKey === todayKey;
                        return (
                          <div className={styles.cardWrap} key={project.id}>
                            {enhancedCraft ? (
                              <button
                                aria-label={
                                  project.stage === "done"
                                    ? "Reopen project"
                                    : "Mark complete"
                                }
                                className={styles.cardCompleteBtn}
                                data-done={
                                  project.stage === "done" ? "true" : undefined
                                }
                                onClick={() => toggleComplete(project)}
                                type="button"
                              >
                                <ProjectsCheckCircleIcon size={14} />
                              </button>
                            ) : null}
                          <button
                            className={styles.card}
                            data-done={
                              project.stage === "done" ? "true" : undefined
                            }
                            data-dragging={isDragging ? "true" : undefined}
                            data-landed={
                              landedId === project.id ? "true" : undefined
                            }
                            onClick={() => {
                              if (suppressClick || isDragging) return;
                              openEdit(project);
                            }}
                            onPointerDown={(event) =>
                              onCardPointerDown(event, project)
                            }
                            type="button"
                          >
                            {project.imageDataUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                alt=""
                                className={styles.cardThumb}
                                draggable={false}
                                src={project.imageDataUrl}
                              />
                            ) : null}
                            {project.label ? (
                              <span className={styles.cardLabel}>
                                {project.label}
                              </span>
                            ) : null}
                            <strong className={styles.cardTitle}>
                              {project.title}
                            </strong>
                            {project.description && !craftPreview ? (
                              <p className={styles.cardDescription}>
                                {project.description}
                              </p>
                            ) : null}
                            {craftPreview ? (
                              <span className={styles.cardMeta}>
                                {due ? (
                                  <span
                                    className={styles.metaDue}
                                    data-overdue={
                                      overdue ? "true" : undefined
                                    }
                                    data-today={
                                      dueToday ? "true" : undefined
                                    }
                                  >
                                    {overdue ? (
                                      <ProjectsAlertIcon size={12} />
                                    ) : (
                                      <ProjectsCalendarIcon size={12} />
                                    )}
                                    {dueToday ? "Today" : due}
                                  </span>
                                ) : null}
                                {courseName ? (
                                  <span className={styles.metaChip}>
                                    {courseName}
                                  </span>
                                ) : null}
                                {project.urgent ? (
                                  <span
                                    className={styles.metaChip}
                                    data-urgent="true"
                                  >
                                    Urgent
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <ProjectMetaChips
                                courseName={courseName}
                                project={project}
                              />
                            )}
                          </button>
                          </div>
                        );
                      })
                    )}
                    {craftPreview ? (
                      <button
                        className={styles.addCard}
                        onClick={() => openCreate(stage)}
                        type="button"
                      >
                        <ProjectsPlusIcon size={14} />
                        Add project
                      </button>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        {dragGhost ? (
          <div
            aria-hidden="true"
            className={styles.dragGhost}
            ref={ghostElRef}
            style={{
              height: dragGhost.height,
              transform: `translate3d(${dragGhost.x}px, ${dragGhost.y}px, 0)`,
              width: dragGhost.width,
            }}
          >
            {dragGhost.label ? (
              <span className={styles.cardLabel}>{dragGhost.label}</span>
            ) : null}
            <strong className={styles.cardTitle}>{dragGhost.title}</strong>
          </div>
        ) : null}
        </>
      )}

      <NimbusDrawer
        footer={
          draft === null ? null : (
            <>
              {editingId ? (
                <button
                  className={styles.dangerButton}
                  onClick={deleteCurrent}
                  type="button"
                >
                  Delete
                </button>
              ) : null}
              <button
                className={styles.ghostButton}
                onClick={closeDrawer}
                type="button"
              >
                Cancel
              </button>
              <button
                className={styles.saveButton}
                disabled={saving}
                form="project-draft-form"
                type="submit"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </>
          )
        }
        isOpen={draft !== null}
        onClose={closeDrawer}
        title={editingId ? "Edit project" : "New project"}
      >
        {draft === null ? null : (
          <form
            className={styles.composer}
            id="project-draft-form"
            onSubmit={(event) => {
              void saveDraft(event);
            }}
          >
            <label className={styles.field}>
              <span>Title</span>
              <input
                autoFocus
                onChange={(event) =>
                  setDraft({ ...draft, title: event.target.value })
                }
                value={draft.title}
              />
            </label>
            <label className={styles.field}>
              <span>Label</span>
              <input
                onChange={(event) =>
                  setDraft({ ...draft, label: event.target.value })
                }
                placeholder="Product, Growth…"
                value={draft.label}
              />
            </label>
            <label className={styles.field}>
              <span>Description</span>
              <textarea
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
                value={draft.description}
              />
            </label>
            <div className={styles.fieldRow}>
              <PillSelect
                label="Stage"
                onChange={(value) =>
                  setDraft({ ...draft, stage: value as ProjectStage })
                }
                options={stageOptions}
                value={draft.stage}
              />
              <NimbusDatePopover
                label="Due date"
                onChange={(dateKey) =>
                  setDraft({ ...draft, dueDateKey: dateKey })
                }
                placeholder="No date"
                value={draft.dueDateKey}
              />
            </div>
            <div className={styles.fieldRow}>
              <PillSelect
                disabled={linkedLocked}
                label="Linked course"
                onChange={(value) =>
                  setDraft({ ...draft, linkedCourseId: value })
                }
                options={courseOptions}
                value={draft.linkedCourseId}
              />
              {draft.linkedCourseId || linkedLocked ? (
                <PillSelect
                  disabled={linkedLocked}
                  label="Deliverable"
                  onChange={(value) =>
                    setOpsKind(value as "assignment" | "presentation")
                  }
                  options={[...opsKindOptions]}
                  value={opsKind}
                />
              ) : (
                <div />
              )}
            </div>
            <ProjectImageDrop
              busy={imageBusy}
              imageDataUrl={draft.imageDataUrl}
              onClear={() => setDraft({ ...draft, imageDataUrl: null })}
              onFile={(file) => {
                void onPickImage(file);
              }}
            />
            <label className={styles.checkRow}>
              <input
                checked={draft.urgent}
                onChange={(event) =>
                  setDraft({ ...draft, urgent: event.target.checked })
                }
                type="checkbox"
              />
              Mark as urgent
            </label>
          </form>
        )}
      </NimbusDrawer>
    </section>
  );
}
