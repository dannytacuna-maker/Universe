import {
  defaultNimbusWorkspacePreferences,
  normalizeWorkspacePreferences,
  type NimbusWorkspacePreferences,
} from "@/lib/workspace-modules";

const listeners = new Set<() => void>();
let snapshot: NimbusWorkspacePreferences = defaultNimbusWorkspacePreferences;
let initialized = false;
let workspaceOwnerId: string | null = null;
let completeFirstRunByDefault = false;

function storageKeyForOwner(ownerId: string) {
  return `mission-control.workspace.v1:${ownerId}`;
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (workspaceOwnerId === null) {
    snapshot = normalizeWorkspacePreferences(null, {
      completeFirstRun: completeFirstRunByDefault,
    });
    return;
  }
  try {
    const scoped = window.localStorage.getItem(
      storageKeyForOwner(workspaceOwnerId),
    );
    snapshot = normalizeWorkspacePreferences(
      scoped
        ? (JSON.parse(scoped) as Partial<NimbusWorkspacePreferences>)
        : null,
      { completeFirstRun: completeFirstRunByDefault && !scoped },
    );
  } catch {
    snapshot = normalizeWorkspacePreferences(null, {
      completeFirstRun: completeFirstRunByDefault,
    });
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function persist(next: NimbusWorkspacePreferences) {
  if (typeof window === "undefined" || workspaceOwnerId === null) return;
  window.localStorage.setItem(
    storageKeyForOwner(workspaceOwnerId),
    JSON.stringify(next),
  );
}

const demoEnabledModules = [
  "work",
  "university",
  "jiu-jitsu",
  "reading",
  "strength-physique",
] as const;

/**
 * Bind workspace prefs to the signed-in owner.
 * Admins inherit a completed first-run with all modules on (Daniel kit).
 * New members get firstRunCompleted: false until they pick modules.
 */
export function bindNimbusWorkspaceOwner(
  ownerId: string,
  options: Readonly<{
    /** Admin / legacy operator — skip onboarding, keep full kit. */
    inheritFullKit?: boolean;
    /** Demo account — enable Work + University (+ training/reading). */
    demoWorkLabel?: boolean;
  }> = {},
) {
  if (typeof window === "undefined") return;

  const inheritFullKit = options.inheritFullKit === true;
  const demoWorkLabel = options.demoWorkLabel === true;
  const sameOwner = workspaceOwnerId === ownerId && initialized;
  workspaceOwnerId = ownerId;
  completeFirstRunByDefault = inheritFullKit;
  initialized = true;

  let nextSnapshot = snapshot;
  try {
    const scoped = window.localStorage.getItem(storageKeyForOwner(ownerId));
    if (scoped) {
      nextSnapshot = normalizeWorkspacePreferences(
        JSON.parse(scoped) as Partial<NimbusWorkspacePreferences>,
      );
      if (demoWorkLabel) {
        const modulesMatch =
          nextSnapshot.enabledModules.length === demoEnabledModules.length &&
          demoEnabledModules.every((id) =>
            nextSnapshot.enabledModules.includes(id),
          );
        if (!modulesMatch) {
          nextSnapshot = normalizeWorkspacePreferences({
            ...nextSnapshot,
            enabledModules: [...demoEnabledModules],
            labels: { ...nextSnapshot.labels },
          });
          persist(nextSnapshot);
        }
      }
    } else if (inheritFullKit) {
      nextSnapshot = normalizeWorkspacePreferences(
        demoWorkLabel
          ? {
              enabledModules: [...demoEnabledModules],
            }
          : null,
        {
          completeFirstRun: true,
        },
      );
      persist(nextSnapshot);
    } else {
      nextSnapshot = normalizeWorkspacePreferences(null, {
        completeFirstRun: false,
      });
      persist(nextSnapshot);
    }
  } catch {
    nextSnapshot = normalizeWorkspacePreferences(null, {
      completeFirstRun: inheritFullKit,
    });
  }

  const unchanged =
    sameOwner &&
    JSON.stringify(nextSnapshot) === JSON.stringify(snapshot);
  snapshot = nextSnapshot;
  if (!unchanged) emit();
}

export function getNimbusWorkspace() {
  ensureInitialized();
  return snapshot;
}

export function subscribeNimbusWorkspace(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateNimbusWorkspace(
  patch: Partial<NimbusWorkspacePreferences>,
) {
  ensureInitialized();
  const next = normalizeWorkspacePreferences({ ...snapshot, ...patch });
  snapshot = next;
  persist(next);
  emit();
}
