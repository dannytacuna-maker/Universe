import { areDemoSeedWritesAllowed } from "@/lib/demo-seed-guard";
import { reportNimbusDocumentSyncFailure } from "@/lib/nimbus-document-sync";

export const nimbusNoteTones = [
  "butter",
  "mint",
  "blush",
  "sky",
  "peach",
  "lilac",
] as const;

export type NimbusNoteTone = (typeof nimbusNoteTones)[number];

export type NimbusNote = Readonly<{
  body: string;
  createdAt: string;
  id: string;
  order: number;
  tone: NimbusNoteTone;
  updatedAt: string;
}>;

export type NimbusNotePatch = Readonly<{
  body?: string;
  tone?: NimbusNoteTone;
}>;

const legacyStorageKey = "mission-control.notes.v2";
const legacyV1StorageKey = "mission-control.notes.v1";
const listeners = new Set<() => void>();
let snapshot: readonly NimbusNote[] = [];
let initialized = false;
let ownerId: string | null = null;
let persistTimer: number | null = null;

function storageKeyForOwner(id: string) {
  return `mission-control.notes.v3:${id}`;
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `note-${crypto.randomUUID()}`;
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isTone(value: unknown): value is NimbusNoteTone {
  return (
    typeof value === "string" &&
    (nimbusNoteTones as readonly string[]).includes(value)
  );
}

function toneFromId(id: string): NimbusNoteTone {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash + id.charCodeAt(index) * (index + 1)) % nimbusNoteTones.length;
  }
  return nimbusNoteTones[hash] ?? "butter";
}

function sortByOrder(notes: readonly NimbusNote[]) {
  return [...notes].sort((left, right) => {
    if (left.order !== right.order) return left.order - right.order;
    return right.updatedAt.localeCompare(left.updatedAt);
  });
}

function normalizeNote(
  entry: unknown,
  index: number,
): NimbusNote | null {
  if (typeof entry !== "object" || entry === null) return null;
  const note = entry as Partial<NimbusNote>;
  if (
    typeof note.id !== "string" ||
    typeof note.body !== "string" ||
    typeof note.createdAt !== "string" ||
    typeof note.updatedAt !== "string"
  ) {
    return null;
  }

  return {
    body: note.body,
    createdAt: note.createdAt,
    id: note.id,
    order: typeof note.order === "number" ? note.order : index,
    tone: isTone(note.tone) ? note.tone : toneFromId(note.id),
    updatedAt: note.updatedAt,
  };
}

function readRaw(key: string): unknown[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parseNotes(source: unknown[]): NimbusNote[] {
  return sortByOrder(
    source
      .map((entry, index) => normalizeNote(entry, index))
      .filter((note): note is NimbusNote => note !== null),
  );
}

function scheduleCloudPersist() {
  if (typeof window === "undefined" || ownerId === null) return;
  if (persistTimer !== null) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    void fetch("/api/notes", {
      body: JSON.stringify({ notes: snapshot }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    })
      .then((response) => {
        if (!response.ok) {
          reportNimbusDocumentSyncFailure("notes");
        }
      })
      .catch(() => {
        reportNimbusDocumentSyncFailure("notes");
      });
  }, 350);
}

function write(next: readonly NimbusNote[]) {
  snapshot = sortByOrder(next);
  if (typeof window !== "undefined" && ownerId !== null) {
    window.localStorage.setItem(
      storageKeyForOwner(ownerId),
      JSON.stringify(snapshot),
    );
  }
  for (const listener of listeners) listener();
  scheduleCloudPersist();
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (ownerId === null) {
    snapshot = [];
    return;
  }

  const scoped = readRaw(storageKeyForOwner(ownerId));
  snapshot = parseNotes(scoped ?? []);
}

export function bindNimbusNotesOwner(
  nextOwnerId: string,
  options: Readonly<{ inheritLegacy?: boolean }> = {},
) {
  if (typeof window === "undefined") return;
  if (ownerId === nextOwnerId && initialized) return;

  ownerId = nextOwnerId;
  initialized = true;

  const scoped = readRaw(storageKeyForOwner(nextOwnerId));
  const legacy =
    options.inheritLegacy === true
      ? (readRaw(legacyStorageKey) ?? readRaw(legacyV1StorageKey))
      : null;
  const seed =
    scoped && scoped.length > 0
      ? scoped
      : legacy && legacy.length > 0
        ? legacy
        : [];
  snapshot = parseNotes(seed);

  if (
    options.inheritLegacy === true &&
    snapshot.length > 0 &&
    (!scoped || scoped.length === 0)
  ) {
    window.localStorage.setItem(
      storageKeyForOwner(nextOwnerId),
      JSON.stringify(snapshot),
    );
  }

  for (const listener of listeners) listener();

  void fetch("/api/notes", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return;
      const payload: unknown = await response.json().catch(() => null);
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("notes" in payload) ||
        !Array.isArray((payload as { notes?: unknown }).notes)
      ) {
        return;
      }
      const remote = parseNotes((payload as { notes: unknown[] }).notes);
      if (ownerId !== nextOwnerId) return;

      if (remote.length === 0 && snapshot.length > 0) {
        scheduleCloudPersist();
        return;
      }

      if (remote.length === 0 && snapshot.length === 0) {
        return;
      }

      snapshot = remote;
      window.localStorage.setItem(
        storageKeyForOwner(nextOwnerId),
        JSON.stringify(snapshot),
      );
      for (const listener of listeners) listener();
    })
    .catch(() => {
      // Local cache remains available offline.
    });
}

export function listNimbusNotes(): readonly NimbusNote[] {
  ensureInitialized();
  return snapshot;
}

export function subscribeNimbusNotes(listener: () => void) {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addNimbusNote(
  body: string,
  tone: NimbusNoteTone = "butter",
): NimbusNote {
  ensureInitialized();
  const trimmed = body.trim();
  if (!trimmed) throw new Error("Write something before saving.");
  const now = new Date().toISOString();
  const minOrder =
    snapshot.length === 0
      ? 0
      : Math.min(...snapshot.map((note) => note.order)) - 1;
  const note: NimbusNote = {
    body: trimmed.slice(0, 4000),
    createdAt: now,
    id: createId(),
    order: minOrder,
    tone: isTone(tone) ? tone : "butter",
    updatedAt: now,
  };
  write([note, ...snapshot]);
  return note;
}

export function updateNimbusNote(
  id: string,
  patch: NimbusNotePatch,
): NimbusNote {
  ensureInitialized();
  const existing = snapshot.find((note) => note.id === id);
  if (!existing) throw new Error("Note not found.");

  const nextBody =
    patch.body === undefined ? existing.body : patch.body.trim();
  if (nextBody.length === 0) throw new Error("Note cannot be empty.");

  const next: NimbusNote = {
    ...existing,
    body: nextBody.slice(0, 4000),
    tone: patch.tone === undefined ? existing.tone : patch.tone,
    updatedAt: new Date().toISOString(),
  };
  write(snapshot.map((note) => (note.id === id ? next : note)));
  return next;
}

/** Recolor every sticky for this owner. Local + cloud stay owner-scoped. */
export function updateAllNimbusNoteTones(tone: NimbusNoteTone): number {
  ensureInitialized();
  if (!isTone(tone)) throw new Error("Unknown note tone.");
  if (snapshot.length === 0) return 0;
  const now = new Date().toISOString();
  write(
    snapshot.map((note) =>
      note.tone === tone ? note : { ...note, tone, updatedAt: now },
    ),
  );
  return snapshot.length;
}

/** Restore per-note tones (used when Nimbus reverts a recolor). */
export function restoreNimbusNoteTones(
  tones: readonly Readonly<{ id: string; tone: NimbusNoteTone }>[],
): number {
  ensureInitialized();
  if (tones.length === 0) return 0;
  const byId = new Map(tones.map((entry) => [entry.id, entry.tone]));
  const now = new Date().toISOString();
  let changed = 0;
  write(
    snapshot.map((note) => {
      const tone = byId.get(note.id);
      if (tone === undefined || note.tone === tone) return note;
      changed += 1;
      return { ...note, tone, updatedAt: now };
    }),
  );
  return changed;
}

export function reorderNimbusNotes(orderedIds: readonly string[]) {
  ensureInitialized();
  const byId = new Map(snapshot.map((note) => [note.id, note]));
  const reordered: NimbusNote[] = [];

  orderedIds.forEach((id, index) => {
    const note = byId.get(id);
    if (!note) return;
    reordered.push({ ...note, order: index });
    byId.delete(id);
  });

  for (const leftover of byId.values()) {
    reordered.push({ ...leftover, order: reordered.length });
  }

  write(reordered);
}

export function deleteNimbusNote(id: string) {
  ensureInitialized();
  write(snapshot.filter((note) => note.id !== id));
}

export function restoreNimbusNote(note: NimbusNote): NimbusNote {
  ensureInitialized();
  const without = snapshot.filter((entry) => entry.id !== note.id);
  write([...without, note]);
  return note;
}

function demoJohnStickyNotes(now: string): NimbusNote[] {
  const bodies: ReadonlyArray<Readonly<{ body: string; tone: NimbusNoteTone }>> =
    [
      {
        body: "Ship payments empty states before Thursday critique with Maya.",
        tone: "sky",
      },
      {
        body: "Northwind soft launch — freeze invite list at 40 logos.",
        tone: "mint",
      },
      {
        body: "BJJ: drill knee cut → mount retention sequence this week.",
        tone: "lilac",
      },
      {
        body: "Reading: finish Atomic Habits ch. 8–10 on the train.",
        tone: "butter",
      },
      {
        body: "Hiring: rewrite solutions engineer take-home brief.",
        tone: "peach",
      },
      {
        body: "Help center: top 12 FAQs + 3 guided tours before support handoff.",
        tone: "blush",
      },
      {
        body: "Gym: add an extra warm-up set on squat day.",
        tone: "mint",
      },
      {
        body: "Friday reset — archive stale threads, update runway doc.",
        tone: "sky",
      },
    ];

  return bodies.map((entry, index) => ({
    body: entry.body,
    createdAt: now,
    id: `demo-note-${index + 1}`,
    order: index,
    tone: entry.tone,
    updatedAt: now,
  }));
}

/** Seed sticky notes for John Smith when the Notes board is empty of demo cards. */
export function ensureDemoJohnNotes() {
  if (typeof window === "undefined" || ownerId === null) return;
  if (!areDemoSeedWritesAllowed()) return;
  ensureInitialized();

  const existingIds = new Set(snapshot.map((note) => note.id));
  const now = new Date().toISOString();
  const missing = demoJohnStickyNotes(now).filter(
    (note) => !existingIds.has(note.id),
  );
  if (missing.length === 0) return;
  write([...missing, ...snapshot]);
}
