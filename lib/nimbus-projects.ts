import { areDemoSeedWritesAllowed } from "@/lib/demo-seed-guard";
import { reportNimbusDocumentSyncFailure } from "@/lib/nimbus-document-sync";
import { mergeOwnedDocuments } from "@/lib/nimbus-owned-document-merge";
import {
  demoJohnProjects,
  isPristineSharedSeed,
  sharedSeedCatalogById,
  sharedSeedProjectIdPattern,
} from "@/lib/nimbus-project-seeds";

export const projectStages = [
  "todo",
  "in-progress",
  "in-review",
  "done",
] as const;

export type ProjectStage = (typeof projectStages)[number];

export const projectStageLabels: Record<ProjectStage, string> = {
  todo: "To do",
  "in-progress": "In progress",
  "in-review": "In review",
  done: "Done",
};

/** Board / Focus status dots — keep these soft and distinct. */
export const projectStageDotColors: Record<ProjectStage, string> = {
  todo: "#9a9aa4",
  "in-progress": "#f59e0b",
  "in-review": "#5b4dff",
  done: "#22c08f",
};

export const projectUrgentDotColor = "#ff6b6b";

export type NimbusProjectSource =
  | Readonly<{ kind: "manual" }>
  | Readonly<{
      kind: "university-note";
      noteId: string;
      courseId: string;
      noteKind: "assignment" | "presentation";
    }>;

export type NimbusProject = Readonly<{
  createdAt: string;
  description: string;
  dueDateKey: string | null;
  id: string;
  /** Compressed data-URL or https cover image, or null. */
  imageDataUrl: string | null;
  label: string;
  /** Optional Operations course link for board-created projects. */
  linkedCourseId: string | null;
  source: NimbusProjectSource;
  stage: ProjectStage;
  title: string;
  updatedAt: string;
  urgent: boolean;
}>;

export type NimbusProjectDraft = Readonly<{
  description: string;
  dueDateKey: string;
  imageDataUrl: string | null;
  label: string;
  linkedCourseId: string;
  stage: ProjectStage;
  title: string;
  urgent: boolean;
}>;

const STORAGE_PREFIX = "mission-control.projects.v1";
const BACKUP_PREFIX = "mission-control.projects.backup.v1";
const DELETED_PREFIX = "mission-control.projects.deleted.v1";
const listeners = new Set<() => void>();
let ownerId: string | null = null;
let snapshot: NimbusProject[] = [];
let deletedIds: string[] = [];
let initialized = false;
let persistTimer: number | null = null;

function deletedKeyForOwner(id: string) {
  return `${DELETED_PREFIX}:${id}`;
}

function readDeletedIds(id: string): string[] {
  try {
    const raw = window.localStorage.getItem(deletedKeyForOwner(id));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is string => typeof entry === "string" && entry.length > 0,
    );
  } catch {
    return [];
  }
}

function writeDeletedIds(id: string, ids: readonly string[]) {
  window.localStorage.setItem(deletedKeyForOwner(id), JSON.stringify(ids));
}

function rememberDeletedIds(ids: readonly string[]) {
  if (ids.length === 0) return;
  const next = [...new Set([...deletedIds, ...ids])];
  deletedIds = next;
  if (ownerId !== null) writeDeletedIds(ownerId, deletedIds);
}

const universityProjectKinds = new Set(["assignment", "presentation"]);

function storageKeyForOwner(id: string) {
  return `${STORAGE_PREFIX}:${id}`;
}

function isProjectStage(value: unknown): value is ProjectStage {
  return (
    typeof value === "string" &&
    (projectStages as readonly string[]).includes(value)
  );
}

function normalizeProjectImage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.startsWith("data:image/")) return trimmed;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^\/project-covers\/[a-z0-9._/-]+\.(?:avif|gif|jpe?g|png|webp)$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function normalizeSource(raw: unknown): NimbusProjectSource {
  if (typeof raw !== "object" || raw === null) return { kind: "manual" };
  const record = raw as Partial<NimbusProjectSource> & {
    noteId?: string;
    courseId?: string;
    noteKind?: string;
  };
  if (
    record.kind === "university-note" &&
    typeof record.noteId === "string" &&
    typeof record.courseId === "string" &&
    (record.noteKind === "assignment" || record.noteKind === "presentation")
  ) {
    return {
      kind: "university-note",
      noteId: record.noteId,
      courseId: record.courseId,
      noteKind: record.noteKind,
    };
  }
  return { kind: "manual" };
}

function normalizeProject(raw: unknown): NimbusProject | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Partial<NimbusProject>;
  if (typeof record.id !== "string" || typeof record.title !== "string") {
    return null;
  }
  if (!isProjectStage(record.stage)) return null;
  const now = new Date().toISOString();
  const source = normalizeSource(record.source);
  return {
    createdAt:
      typeof record.createdAt === "string" ? record.createdAt : now,
    description:
      typeof record.description === "string" ? record.description : "",
    dueDateKey:
      typeof record.dueDateKey === "string" && record.dueDateKey.length > 0
        ? record.dueDateKey
        : null,
    id: record.id,
    imageDataUrl: normalizeProjectImage(record.imageDataUrl),
    label: typeof record.label === "string" ? record.label : "",
    linkedCourseId:
      typeof record.linkedCourseId === "string" &&
      record.linkedCourseId.trim().length > 0
        ? record.linkedCourseId.trim()
        : source.kind === "university-note"
          ? source.courseId
          : null,
    source,
    stage: record.stage,
    title: record.title.trim() || "Untitled",
    updatedAt:
      typeof record.updatedAt === "string" ? record.updatedAt : now,
    urgent: record.urgent === true,
  };
}

function parseProjects(raw: unknown): NimbusProject[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeProject)
    .filter((project): project is NimbusProject => project !== null);
}

/** Undated first, then ascending due date, then title. */
export function compareProjectsByDate(
  first: NimbusProject,
  second: NimbusProject,
) {
  const firstDated = first.dueDateKey !== null;
  const secondDated = second.dueDateKey !== null;
  if (firstDated !== secondDated) {
    return firstDated ? 1 : -1;
  }
  if (first.dueDateKey && second.dueDateKey) {
    const byDate = first.dueDateKey.localeCompare(second.dueDateKey);
    if (byDate !== 0) return byDate;
  }
  return first.title.localeCompare(second.title);
}

export function sortProjectsByDate(
  projects: readonly NimbusProject[],
): NimbusProject[] {
  return [...projects].sort(compareProjectsByDate);
}

/** Enrich John Smith demo projects with dates + theme photos. */
export function ensureDemoJohnProjects() {
  if (typeof window === "undefined" || ownerId === null || !initialized) {
    return;
  }
  if (!areDemoSeedWritesAllowed()) return;

  const now = new Date().toISOString();
  const demos = demoJohnProjects(now);
  const byId = new Map(snapshot.map((project) => [project.id, project]));
  let changed = false;

  for (const project of demos) {
    const existing = byId.get(project.id);
    if (!existing) {
      byId.set(project.id, project);
      changed = true;
      continue;
    }

    const next: NimbusProject = {
      ...existing,
      description: existing.description.trim()
        ? existing.description
        : project.description,
      dueDateKey: existing.dueDateKey ?? project.dueDateKey,
      imageDataUrl: existing.imageDataUrl ?? project.imageDataUrl,
      label: existing.label.trim() ? existing.label : project.label,
      updatedAt: now,
    };

    if (
      next.description !== existing.description ||
      next.dueDateKey !== existing.dueDateKey ||
      next.imageDataUrl !== existing.imageDataUrl ||
      next.label !== existing.label
    ) {
      byId.set(project.id, next);
      changed = true;
    }
  }

  if (!changed) return;
  persist(
    [...byId.values()].sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    ),
  );
}

function emit() {
  for (const listener of listeners) listener();
}

function scheduleCloudPersist() {
  if (typeof window === "undefined" || ownerId === null) return;
  if (persistTimer !== null) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    void fetch("/api/projects", {
      body: JSON.stringify({
        deletedIds,
        projects: snapshot,
      }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    })
      .then(async (response) => {
        if (!response.ok) {
          reportNimbusDocumentSyncFailure("projects");
          return;
        }
        const payload: unknown = await response.json().catch(() => null);
        if (
          typeof payload !== "object" ||
          payload === null ||
          !("projects" in payload) ||
          !Array.isArray((payload as { projects?: unknown }).projects)
        ) {
          return;
        }
        if (ownerId === null) return;
        const body = payload as {
          deletedIds?: unknown;
          projects: unknown[];
        };
        const remoteProjects = parseProjects(body.projects);
        const remoteDeleted = Array.isArray(body.deletedIds)
          ? body.deletedIds.filter(
              (id): id is string => typeof id === "string",
            )
          : [];
        const merged = mergeOwnedDocuments(
          { deletedIds, records: snapshot },
          { deletedIds: remoteDeleted, records: remoteProjects },
        );
        deletedIds = [...merged.deletedIds];
        snapshot = [...merged.records];
        writeDeletedIds(ownerId, deletedIds);
        window.localStorage.setItem(
          storageKeyForOwner(ownerId),
          JSON.stringify(snapshot),
        );
        emit();
      })
      .catch(() => {
        reportNimbusDocumentSyncFailure("projects");
      });
  }, 350);
}

function persist(
  next: NimbusProject[],
  options: Readonly<{ allowEmpty?: boolean }> = {},
) {
  const filtered = next.filter((project) => !deletedIds.includes(project.id));
  // Never replace a populated board with an empty write from sync races.
  // Explicit deletes pass allowEmpty after tombstoning the removed ids.
  if (
    filtered.length === 0 &&
    snapshot.length > 0 &&
    options.allowEmpty !== true
  ) {
    return;
  }
  snapshot = filtered;
  if (typeof window !== "undefined" && ownerId !== null) {
    window.localStorage.setItem(
      storageKeyForOwner(ownerId),
      JSON.stringify(snapshot),
    );
    writeDeletedIds(ownerId, deletedIds);
  }
  emit();
  scheduleCloudPersist();
}

export function emptyProjectDraft(
  stage: ProjectStage = "todo",
): NimbusProjectDraft {
  return {
    description: "",
    dueDateKey: "",
    imageDataUrl: null,
    label: "",
    linkedCourseId: "",
    stage,
    title: "",
    urgent: false,
  };
}

export function createNimbusProjectId() {
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function universityNoteProjectId(noteId: string) {
  return `uni-note-${noteId}`;
}

function backupKeyForOwner(id: string) {
  return `${BACKUP_PREFIX}:${id}`;
}

function writeProjectBackup(id: string, projects: readonly NimbusProject[]) {
  if (projects.length === 0 || typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(backupKeyForOwner(id));
    const existing = raw ? parseProjects(JSON.parse(raw) as unknown) : [];
    const byId = new Map(existing.map((project) => [project.id, project]));
    for (const project of projects) {
      byId.set(project.id, project);
    }
    window.localStorage.setItem(
      backupKeyForOwner(id),
      JSON.stringify([...byId.values()]),
    );
  } catch {
    // Ignore backup failures; live board still updates.
  }
}

function isolateSharedSeedProjects(
  projects: readonly NimbusProject[],
  backupOwnerId: string,
): NimbusProject[] {
  const catalog = sharedSeedCatalogById();
  const kept: NimbusProject[] = [];
  const removed: NimbusProject[] = [];

  for (const project of projects) {
    if (!sharedSeedProjectIdPattern.test(project.id)) {
      kept.push(project);
      continue;
    }

    if (isPristineSharedSeed(project, catalog)) {
      removed.push(project);
      continue;
    }

    kept.push({
      ...project,
      id: createNimbusProjectId(),
      updatedAt: new Date().toISOString(),
    });
  }

  if (removed.length > 0) {
    writeProjectBackup(backupOwnerId, removed);
  }

  return kept;
}

export function bindNimbusProjectsOwner(
  nextOwnerId: string,
  options: Readonly<{ keepSharedSeeds?: boolean }> = {},
) {
  if (typeof window === "undefined") return;
  if (ownerId === nextOwnerId && initialized) return;
  ownerId = nextOwnerId;
  initialized = true;

  try {
    const raw = window.localStorage.getItem(storageKeyForOwner(nextOwnerId));
    const parsed = raw ? parseProjects(JSON.parse(raw) as unknown) : [];
    deletedIds = readDeletedIds(nextOwnerId);
    const next = options.keepSharedSeeds
      ? parsed
      : isolateSharedSeedProjects(parsed, nextOwnerId);
    snapshot = next.filter((project) => !deletedIds.includes(project.id));
    if (raw === null || next.length !== parsed.length) {
      window.localStorage.setItem(
        storageKeyForOwner(nextOwnerId),
        JSON.stringify(snapshot),
      );
    }
  } catch {
    // Never clobber durable storage on a parse failure — keep last known disk
    // state and start empty in-memory until the next successful read/persist.
    snapshot = [];
    deletedIds = readDeletedIds(nextOwnerId);
  }
  emit();

  void fetch("/api/projects", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return;
      const payload: unknown = await response.json().catch(() => null);
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("projects" in payload) ||
        !Array.isArray((payload as { projects?: unknown }).projects)
      ) {
        return;
      }
      const body = payload as {
        deletedIds?: unknown;
        projects: unknown[];
      };
      const remoteRaw = parseProjects(body.projects);
      const remoteDeleted = Array.isArray(body.deletedIds)
        ? body.deletedIds.filter(
            (id): id is string => typeof id === "string",
          )
        : [];
      if (ownerId !== nextOwnerId) return;

      if (
        remoteRaw.length === 0 &&
        remoteDeleted.length === 0 &&
        snapshot.length > 0
      ) {
        scheduleCloudPersist();
        return;
      }

      if (
        remoteRaw.length === 0 &&
        remoteDeleted.length === 0 &&
        snapshot.length === 0
      ) {
        return;
      }

      const remote = options.keepSharedSeeds
        ? remoteRaw
        : isolateSharedSeedProjects(remoteRaw, nextOwnerId);

      // Empty cloud board + tombstones that hit live local cards is the
      // classic boot-wipe race. Keep local and push it back up.
      const localIds = new Set(snapshot.map((project) => project.id));
      const wipeTombstones =
        remote.length === 0 &&
        snapshot.length > 0 &&
        remoteDeleted.some((id) => localIds.has(id));
      const safeRemoteDeleted = wipeTombstones
        ? remoteDeleted.filter((id) => !localIds.has(id))
        : remoteDeleted;

      const merged = mergeOwnedDocuments(
        { deletedIds, records: snapshot },
        { deletedIds: safeRemoteDeleted, records: remote },
      );
      deletedIds = [...merged.deletedIds];
      snapshot = [...merged.records];
      window.localStorage.setItem(
        storageKeyForOwner(nextOwnerId),
        JSON.stringify(snapshot),
      );
      writeDeletedIds(nextOwnerId, deletedIds);
      emit();
      scheduleCloudPersist();
    })
    .catch(() => {
      // Local cache remains available offline.
    });
}

export function listNimbusProjects() {
  return snapshot;
}

export function subscribeNimbusProjects(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveNimbusProject(draft: NimbusProjectDraft, id?: string) {
  const title = draft.title.trim();
  if (!title) throw new Error("Project title can’t be empty.");
  const now = new Date().toISOString();
  const imageDataUrl = normalizeProjectImage(draft.imageDataUrl);
  const linkedCourseId = draft.linkedCourseId.trim() || null;

  if (id) {
    persist(
      snapshot.map((project) =>
        project.id === id
          ? {
              ...project,
              description: draft.description.trim(),
              dueDateKey: draft.dueDateKey.trim() || null,
              imageDataUrl,
              label: draft.label.trim(),
              linkedCourseId:
                project.source.kind === "university-note"
                  ? project.source.courseId
                  : linkedCourseId,
              stage: draft.stage,
              title,
              updatedAt: now,
              urgent: draft.urgent,
            }
          : project,
      ),
    );
    return id;
  }

  const nextId = createNimbusProjectId();
  persist([
    {
      createdAt: now,
      description: draft.description.trim(),
      dueDateKey: draft.dueDateKey.trim() || null,
      id: nextId,
      imageDataUrl,
      label: draft.label.trim(),
      linkedCourseId,
      source: { kind: "manual" },
      stage: draft.stage,
      title,
      updatedAt: now,
      urgent: draft.urgent,
    },
    ...snapshot,
  ]);
  return nextId;
}

export function deleteNimbusProject(projectId: string) {
  const next = snapshot.filter((project) => project.id !== projectId);
  if (next.length === snapshot.length) return null;
  const removed = snapshot.find((project) => project.id === projectId) ?? null;
  rememberDeletedIds([projectId]);
  persist(next, { allowEmpty: true });
  return removed;
}

export function restoreNimbusProject(project: NimbusProject) {
  if (snapshot.some((entry) => entry.id === project.id)) return;
  deletedIds = deletedIds.filter((id) => id !== project.id);
  if (ownerId !== null) writeDeletedIds(ownerId, deletedIds);
  persist([project, ...snapshot]);
}

export function saveNimbusProjectLinkedToNote(
  draft: NimbusProjectDraft,
  link: Readonly<{
    courseId: string;
    courseName: string;
    noteId: string;
    noteKind: "assignment" | "presentation";
  }>,
) {
  const title = draft.title.trim();
  if (!title) throw new Error("Project title can’t be empty.");
  const now = new Date().toISOString();
  const projectId = universityNoteProjectId(link.noteId);
  const imageDataUrl = normalizeProjectImage(draft.imageDataUrl);
  const nextProject: NimbusProject = {
    createdAt: now,
    description: draft.description.trim(),
    dueDateKey: draft.dueDateKey.trim() || null,
    id: projectId,
    imageDataUrl,
    label: draft.label.trim() || link.courseName,
    linkedCourseId: link.courseId,
    source: {
      kind: "university-note",
      noteId: link.noteId,
      courseId: link.courseId,
      noteKind: link.noteKind,
    },
    stage: draft.stage,
    title,
    updatedAt: now,
    urgent: draft.urgent,
  };

  const without = snapshot.filter((project) => project.id !== projectId);
  persist([nextProject, ...without]);
  return projectId;
}

export function moveNimbusProject(projectId: string, stage: ProjectStage) {
  const index = snapshot.findIndex((project) => project.id === projectId);
  if (index < 0) return;
  const current = snapshot[index];
  if (!current || current.stage === stage) return;

  const without = snapshot.filter((project) => project.id !== projectId);
  const moved: NimbusProject = {
    ...current,
    stage,
    updatedAt: new Date().toISOString(),
  };
  const insertAt = without.findIndex((project) => project.stage === stage);
  if (insertAt < 0) {
    persist([...without, moved]);
    return;
  }
  const next = [...without];
  next.splice(insertAt, 0, moved);
  persist(next);
}

/** Resize + compress a picked image for localStorage-friendly covers. */
export async function compressProjectImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Keep images under 8MB.");
  }

  const bitmap = await createImageBitmap(file);
  const maxEdge = 960;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Couldn’t process that image.");
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  if (dataUrl.length > 900_000) {
    throw new Error("Image is still too large after compression.");
  }
  return dataUrl;
}

export type UniversityNoteProjectInput = Readonly<{
  content: string;
  courseId: string;
  courseName: string;
  id: string;
  kind: string;
  notedOn: string | null;
}>;

function isDemoWorkProjectInput(note: UniversityNoteProjectInput) {
  return note.id.startsWith("demo-work-") || note.courseId.startsWith("demo-");
}

function isDemoWorkLinkedProject(project: NimbusProject) {
  if (project.id.startsWith("uni-note-demo-work-")) return true;
  if (project.source.kind === "university-note") {
    return (
      project.source.noteId.startsWith("demo-work-") ||
      project.source.courseId.startsWith("demo-")
    );
  }
  return project.linkedCourseId?.startsWith("demo-") === true;
}

/** Drop mirrored John Smith Work cards from real accounts. */
export function purgeDemoWorkProjects() {
  if (typeof window === "undefined" || !initialized) return;
  const kept = snapshot.filter((project) => !isDemoWorkLinkedProject(project));
  if (kept.length === snapshot.length) return;
  const removed = snapshot
    .filter((project) => isDemoWorkLinkedProject(project))
    .map((project) => project.id);
  rememberDeletedIds(removed);
  persist(kept, { allowEmpty: true });
}

/**
 * Refresh title/due on cards the user already pinned — never invent new
 * Projects from course notes (that filled To do with silent mirrors).
 */
export function syncUniversityNotesToProjects(
  notes: readonly UniversityNoteProjectInput[],
) {
  const deliverables = notes.filter(
    (note) =>
      universityProjectKinds.has(note.kind) &&
      note.content.trim().length > 0 &&
      !isDemoWorkProjectInput(note),
  );
  if (deliverables.length === 0) return;

  const now = new Date().toISOString();
  let next = [...snapshot];
  let changed = false;

  for (const note of deliverables) {
    const projectId = universityNoteProjectId(note.id);
    const existing = next.find((project) => project.id === projectId);
    if (!existing) continue;

    const title = note.content.trim().slice(0, 96);
    const label = note.courseName.trim() || existing.label || "Course";
    const dueDateKey =
      typeof note.notedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(note.notedOn)
        ? note.notedOn
        : null;
    const source = {
      kind: "university-note" as const,
      noteId: note.id,
      courseId: note.courseId,
      noteKind: note.kind as "assignment" | "presentation",
    };

    if (
      existing.title !== title ||
      existing.label !== label ||
      existing.dueDateKey !== dueDateKey ||
      existing.linkedCourseId !== note.courseId ||
      existing.source.kind !== "university-note" ||
      existing.source.noteId !== note.id ||
      existing.source.noteKind !== note.kind
    ) {
      next = next.map((project) =>
        project.id === projectId
          ? {
              ...project,
              dueDateKey,
              label,
              linkedCourseId: note.courseId,
              source,
              title,
              updatedAt: now,
            }
          : project,
      );
      changed = true;
    }
  }

  if (changed) {
    persist(next);
  }
}
