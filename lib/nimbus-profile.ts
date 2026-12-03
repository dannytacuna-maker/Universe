export type NimbusProfile = Readonly<{
  displayName: string;
}>;

export const defaultNimbusProfile: NimbusProfile = {
  displayName: "Operator",
};

const legacyStorageKey = "mission-control.profile.v1";
const listeners = new Set<() => void>();
let snapshot: NimbusProfile = defaultNimbusProfile;
let initialized = false;
let profileOwnerId: string | null = null;
let profileDefaultName = defaultNimbusProfile.displayName;

function storageKeyForOwner(ownerId: string) {
  return `mission-control.profile.v2:${ownerId}`;
}

function normalize(raw: Partial<NimbusProfile> | null): NimbusProfile {
  const displayName = raw?.displayName?.trim();
  return {
    displayName:
      displayName && displayName.length > 0
        ? displayName.slice(0, 80)
        : profileDefaultName,
  };
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (profileOwnerId === null) {
    snapshot = normalize(null);
    return;
  }
  try {
    const scoped = window.localStorage.getItem(
      storageKeyForOwner(profileOwnerId),
    );
    if (scoped) {
      snapshot = normalize(JSON.parse(scoped) as Partial<NimbusProfile>);
      return;
    }
    const legacy = window.localStorage.getItem(legacyStorageKey);
    // Only inherit the old shared profile when this is the admin account.
    if (legacy && profileDefaultName !== defaultNimbusProfile.displayName) {
      snapshot = normalize(JSON.parse(legacy) as Partial<NimbusProfile>);
      window.localStorage.setItem(
        storageKeyForOwner(profileOwnerId),
        JSON.stringify(snapshot),
      );
      return;
    }
    snapshot = normalize(null);
  } catch {
    snapshot = normalize(null);
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function shouldReplaceDisplayName(
  current: string,
  replaceNames: readonly string[] | undefined,
) {
  if (!replaceNames || replaceNames.length === 0) return false;
  const normalized = current.trim().toLowerCase();
  if (!normalized) return true;
  return replaceNames.some(
    (name) => name.trim().toLowerCase() === normalized,
  );
}

export function bindNimbusProfileOwner(
  ownerId: string,
  options: Readonly<{
    defaultDisplayName: string;
    inheritLegacy?: boolean;
    /** If the stored name matches any of these (e.g. username), replace it. */
    replaceNames?: readonly string[];
  }>,
) {
  if (typeof window === "undefined") return;

  const nextDefault = options.defaultDisplayName.trim() || "Member";
  const sameOwner = profileOwnerId === ownerId && initialized;
  profileOwnerId = ownerId;
  profileDefaultName = nextDefault;
  initialized = true;

  let nextSnapshot = snapshot;
  let shouldPersist = false;
  try {
    const scoped = window.localStorage.getItem(storageKeyForOwner(ownerId));
    if (scoped) {
      nextSnapshot = normalize(JSON.parse(scoped) as Partial<NimbusProfile>);
    } else if (options.inheritLegacy) {
      const legacy = window.localStorage.getItem(legacyStorageKey);
      nextSnapshot = normalize(
        legacy ? (JSON.parse(legacy) as Partial<NimbusProfile>) : null,
      );
      shouldPersist = true;
    } else {
      nextSnapshot = normalize(null);
      shouldPersist = true;
    }
  } catch {
    nextSnapshot = normalize(null);
    shouldPersist = true;
  }

  if (shouldReplaceDisplayName(nextSnapshot.displayName, options.replaceNames)) {
    nextSnapshot = { displayName: nextDefault };
    shouldPersist = true;
  }

  if (shouldPersist) {
    window.localStorage.setItem(
      storageKeyForOwner(ownerId),
      JSON.stringify(nextSnapshot),
    );
  }

  const unchanged =
    sameOwner && nextSnapshot.displayName === snapshot.displayName;
  snapshot = nextSnapshot;
  if (!unchanged) emit();
}

export function getNimbusProfile(): NimbusProfile {
  ensureInitialized();
  return snapshot;
}

export function subscribeNimbusProfile(listener: () => void) {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateNimbusProfile(
  patch: Partial<NimbusProfile>,
): NimbusProfile {
  ensureInitialized();
  snapshot = normalize({ ...snapshot, ...patch });
  if (typeof window !== "undefined" && profileOwnerId !== null) {
    window.localStorage.setItem(
      storageKeyForOwner(profileOwnerId),
      JSON.stringify(snapshot),
    );
  }
  emit();
  return snapshot;
}
