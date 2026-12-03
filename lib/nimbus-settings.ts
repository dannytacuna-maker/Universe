export type MissionInterfaceDensity = "comfortable" | "compact";
export type MissionThemeMode = "dark" | "light";
export type EventCardStyle = "dot" | "soft";

export type NimbusSettings = Readonly<{
  confirmEventDelete: boolean;
  density: MissionInterfaceDensity;
  eventCardStyle: EventCardStyle;
  showEventLocations: boolean;
  theme: MissionThemeMode;
}>;

export const defaultNimbusSettings: NimbusSettings = {
  confirmEventDelete: false,
  density: "comfortable",
  eventCardStyle: "dot",
  showEventLocations: true,
  theme: "dark",
};

/** Legacy shared key — migrated into per-owner keys so accounts don’t share theme. */
const legacyStorageKey = "mission-control.settings.v1";

const listeners = new Set<() => void>();
let snapshot: NimbusSettings = defaultNimbusSettings;
let initialized = false;
let settingsOwnerId: string | null = null;

function storageKeyForOwner(ownerId: string) {
  return `mission-control.settings.v2:${ownerId}`;
}

function isTheme(value: unknown): value is MissionThemeMode {
  return value === "dark" || value === "light";
}

function isEventCardStyle(value: unknown): value is EventCardStyle {
  return value === "dot" || value === "soft";
}

function normalize(raw: Partial<NimbusSettings> | null): NimbusSettings {
  if (raw === null) return defaultNimbusSettings;
  return {
    confirmEventDelete:
      typeof raw.confirmEventDelete === "boolean"
        ? raw.confirmEventDelete
        : defaultNimbusSettings.confirmEventDelete,
    density: "comfortable",
    eventCardStyle: isEventCardStyle(raw.eventCardStyle)
      ? raw.eventCardStyle
      : defaultNimbusSettings.eventCardStyle,
    showEventLocations:
      typeof raw.showEventLocations === "boolean"
        ? raw.showEventLocations
        : defaultNimbusSettings.showEventLocations,
    theme: isTheme(raw.theme) ? raw.theme : defaultNimbusSettings.theme,
  };
}

/** Soft theme swap — color tokens ease; layout/transform stay snappy. */
export function applyMissionTheme(theme: MissionThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

function readRaw(key: string): Partial<NimbusSettings> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<NimbusSettings>;
  } catch {
    return null;
  }
}

function writeOwner(ownerId: string, next: NimbusSettings) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKeyForOwner(ownerId), JSON.stringify(next));
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  // Pre-bind fallback: legacy shared key so theme still loads before owner binds.
  snapshot = normalize(readRaw(legacyStorageKey));
}

function emit() {
  for (const listener of listeners) listener();
}

/**
 * Bind settings to the signed-in owner. Copies legacy shared settings once
 * into the owner bucket so switching accounts no longer shares theme/prefs.
 */
export function bindNimbusSettingsOwner(ownerId: string) {
  if (typeof window === "undefined") return;
  if (settingsOwnerId === ownerId && initialized) return;
  settingsOwnerId = ownerId;
  initialized = true;

  const scoped = readRaw(storageKeyForOwner(ownerId));
  if (scoped !== null) {
    snapshot = normalize(scoped);
  } else {
    const legacy = readRaw(legacyStorageKey);
    snapshot = normalize(legacy);
    writeOwner(ownerId, snapshot);
  }
  applyMissionTheme(snapshot.theme);
  emit();
}

export function getNimbusSettings(): NimbusSettings {
  ensureInitialized();
  return snapshot;
}

export function subscribeNimbusSettings(listener: () => void) {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateNimbusSettings(
  patch: Partial<NimbusSettings>,
): NimbusSettings {
  ensureInitialized();
  snapshot = normalize({ ...snapshot, ...patch });
  if (typeof window !== "undefined") {
    if (settingsOwnerId !== null) {
      writeOwner(settingsOwnerId, snapshot);
    } else {
      window.localStorage.setItem(legacyStorageKey, JSON.stringify(snapshot));
    }
  }
  applyMissionTheme(snapshot.theme);
  emit();
  return snapshot;
}
