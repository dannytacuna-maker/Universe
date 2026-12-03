export type StrengthFocusOption = Readonly<{
  id: string;
  label: string;
}>;

export type TrainingPreferences = Readonly<{
  jiuJitsuWeeklyTarget: number;
  strengthFocusOptions: readonly StrengthFocusOption[];
  strengthWeeklyTarget: number;
}>;

export const defaultStrengthFocusOptions: readonly StrengthFocusOption[] = [
  { id: "push", label: "Push" },
  { id: "pull", label: "Pull" },
  { id: "legs", label: "Legs" },
  { id: "custom", label: "Custom" },
];

export const defaultTrainingPreferences: TrainingPreferences = {
  jiuJitsuWeeklyTarget: 3,
  strengthFocusOptions: defaultStrengthFocusOptions,
  strengthWeeklyTarget: 3,
};

const listeners = new Set<() => void>();
let snapshot: TrainingPreferences = defaultTrainingPreferences;
let initialized = false;
let ownerId: string | null = null;

function storageKeyForOwner(id: string) {
  return `mission-control.training-preferences.v1:${id}`;
}

function clampTarget(value: number, fallback: number) {
  if (!Number.isInteger(value) || value < 1 || value > 7) return fallback;
  return value;
}

function slugifyFocusId(label: string) {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return base.length > 0 ? base : `focus-${Date.now().toString(36)}`;
}

function normalizeFocusOptions(
  raw: unknown,
): readonly StrengthFocusOption[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return defaultStrengthFocusOptions;
  }

  const seen = new Set<string>();
  const next: StrengthFocusOption[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const label =
      "label" in entry && typeof entry.label === "string"
        ? entry.label.trim().slice(0, 24)
        : "";
    if (!label) continue;
    const requestedId =
      "id" in entry && typeof entry.id === "string"
        ? entry.id.trim().toLowerCase().slice(0, 32)
        : slugifyFocusId(label);
    let id = requestedId || slugifyFocusId(label);
    if (seen.has(id)) {
      id = `${id}-${next.length + 1}`;
    }
    seen.add(id);
    next.push({ id, label });
  }

  return next.length > 0 ? next : defaultStrengthFocusOptions;
}

function normalize(
  raw: Partial<TrainingPreferences> | null,
): TrainingPreferences {
  return {
    jiuJitsuWeeklyTarget: clampTarget(
      Number(raw?.jiuJitsuWeeklyTarget),
      defaultTrainingPreferences.jiuJitsuWeeklyTarget,
    ),
    strengthFocusOptions: normalizeFocusOptions(raw?.strengthFocusOptions),
    strengthWeeklyTarget: clampTarget(
      Number(raw?.strengthWeeklyTarget),
      defaultTrainingPreferences.strengthWeeklyTarget,
    ),
  };
}

function emit() {
  for (const listener of listeners) listener();
}

function persist(next: TrainingPreferences) {
  snapshot = next;
  if (typeof window !== "undefined" && ownerId !== null) {
    window.localStorage.setItem(
      storageKeyForOwner(ownerId),
      JSON.stringify(next),
    );
  }
  emit();
}

export function bindTrainingPreferencesOwner(nextOwnerId: string) {
  if (typeof window === "undefined") return;
  if (ownerId === nextOwnerId && initialized) return;

  ownerId = nextOwnerId;
  initialized = true;

  try {
    const raw = window.localStorage.getItem(storageKeyForOwner(nextOwnerId));
    snapshot = normalize(
      raw ? (JSON.parse(raw) as Partial<TrainingPreferences>) : null,
    );
    if (!raw) {
      window.localStorage.setItem(
        storageKeyForOwner(nextOwnerId),
        JSON.stringify(snapshot),
      );
    }
  } catch {
    snapshot = defaultTrainingPreferences;
  }
  emit();
}

export function getTrainingPreferences(): TrainingPreferences {
  return snapshot;
}

export function subscribeTrainingPreferences(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateTrainingPreferences(
  patch: Partial<TrainingPreferences>,
): TrainingPreferences {
  const next = normalize({
    ...snapshot,
    ...patch,
    strengthFocusOptions:
      patch.strengthFocusOptions ?? snapshot.strengthFocusOptions,
  });
  persist(next);
  return next;
}

export function createStrengthFocusOption(label: string): StrengthFocusOption {
  const trimmed = label.trim().slice(0, 24);
  if (!trimmed) {
    throw new Error("Focus name can’t be empty.");
  }
  let id = slugifyFocusId(trimmed);
  const existing = new Set(snapshot.strengthFocusOptions.map((item) => item.id));
  if (existing.has(id)) {
    id = `${id}-${Date.now().toString(36).slice(-4)}`;
  }
  return { id, label: trimmed };
}
