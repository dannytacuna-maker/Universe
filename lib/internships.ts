export const internshipStatuses = [
  "saved",
  "applied",
  "interview",
  "offer",
  "rejected",
] as const;

export type InternshipStatus = (typeof internshipStatuses)[number];

export const internshipStatusLabels: Record<InternshipStatus, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

export type InternshipApplication = Readonly<{
  company: string;
  createdAt: string;
  id: string;
  notes: string;
  role: string;
  status: InternshipStatus;
  updatedAt: string;
  url: string;
}>;

export type InternshipApplicationDraft = Readonly<{
  company: string;
  notes: string;
  role: string;
  status: InternshipStatus;
  url: string;
}>;

const STORAGE_PREFIX = "mission-control.internships.v1";
const listeners = new Set<() => void>();
let ownerId: string | null = null;
let snapshot: InternshipApplication[] = [];
let initialized = false;

function storageKeyForOwner(id: string) {
  return `${STORAGE_PREFIX}:${id}`;
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `internship-${crypto.randomUUID()}`;
  }
  return `internship-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isStatus(value: unknown): value is InternshipStatus {
  return (
    typeof value === "string" &&
    (internshipStatuses as readonly string[]).includes(value)
  );
}

function normalizeEntry(entry: unknown): InternshipApplication | null {
  if (typeof entry !== "object" || entry === null) return null;
  const row = entry as Partial<InternshipApplication>;
  if (
    typeof row.id !== "string" ||
    typeof row.company !== "string" ||
    typeof row.role !== "string" ||
    typeof row.createdAt !== "string" ||
    typeof row.updatedAt !== "string" ||
    !isStatus(row.status)
  ) {
    return null;
  }
  return {
    company: row.company.trim().slice(0, 160),
    createdAt: row.createdAt,
    id: row.id,
    notes: typeof row.notes === "string" ? row.notes.slice(0, 4_000) : "",
    role: row.role.trim().slice(0, 160),
    status: row.status,
    updatedAt: row.updatedAt,
    url: typeof row.url === "string" ? row.url.trim().slice(0, 2_000) : "",
  };
}

function parseList(raw: string | null): InternshipApplication[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeEntry)
      .filter((entry): entry is InternshipApplication => entry !== null)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  } catch {
    return [];
  }
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (ownerId === null) {
    snapshot = [];
    return;
  }
  snapshot = parseList(window.localStorage.getItem(storageKeyForOwner(ownerId)));
}

function write(next: InternshipApplication[]) {
  snapshot = next;
  if (typeof window !== "undefined" && ownerId !== null) {
    window.localStorage.setItem(
      storageKeyForOwner(ownerId),
      JSON.stringify(snapshot),
    );
  }
  for (const listener of listeners) listener();
}

export function bindInternshipsOwner(nextOwnerId: string) {
  if (ownerId === nextOwnerId && initialized) return;
  ownerId = nextOwnerId;
  initialized = true;
  if (typeof window === "undefined") {
    snapshot = [];
    return;
  }
  snapshot = parseList(window.localStorage.getItem(storageKeyForOwner(nextOwnerId)));
  for (const listener of listeners) listener();
}

export function listInternships(): readonly InternshipApplication[] {
  ensureInitialized();
  return snapshot;
}

export function subscribeInternships(listener: () => void) {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveInternship(
  draft: InternshipApplicationDraft,
  id?: string,
): InternshipApplication {
  ensureInitialized();
  const company = draft.company.trim();
  const role = draft.role.trim();
  if (!company || !role) {
    throw new Error("Company and role are required.");
  }
  const now = new Date().toISOString();
  if (id) {
    const existing = snapshot.find((entry) => entry.id === id);
    if (!existing) throw new Error("Application not found.");
    const next: InternshipApplication = {
      ...existing,
      company: company.slice(0, 160),
      notes: draft.notes.trim().slice(0, 4_000),
      role: role.slice(0, 160),
      status: draft.status,
      updatedAt: now,
      url: draft.url.trim().slice(0, 2_000),
    };
    write(
      snapshot
        .map((entry) => (entry.id === id ? next : entry))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    );
    return next;
  }

  const created: InternshipApplication = {
    company: company.slice(0, 160),
    createdAt: now,
    id: createId(),
    notes: draft.notes.trim().slice(0, 4_000),
    role: role.slice(0, 160),
    status: draft.status,
    updatedAt: now,
    url: draft.url.trim().slice(0, 2_000),
  };
  write([created, ...snapshot]);
  return created;
}

export function updateInternshipStatus(
  id: string,
  status: InternshipStatus,
): InternshipApplication {
  ensureInitialized();
  const existing = snapshot.find((entry) => entry.id === id);
  if (!existing) throw new Error("Application not found.");
  const next: InternshipApplication = {
    ...existing,
    status,
    updatedAt: new Date().toISOString(),
  };
  write(
    snapshot
      .map((entry) => (entry.id === id ? next : entry))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
  );
  return next;
}

export function deleteInternship(id: string) {
  ensureInitialized();
  write(snapshot.filter((entry) => entry.id !== id));
}
