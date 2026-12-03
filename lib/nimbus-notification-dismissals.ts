const STORAGE_PREFIX = "mission-control.dismissed-notifications.v1";

export type SyntheticNotificationId =
  | "sync-status"
  | "university-open"
  | "work-open";

export type UniversityOpenDismissal = Readonly<{
  kind: "university-open";
  countAtDismiss: number;
}>;

export type WorkOpenDismissal = Readonly<{
  kind: "work-open";
  countAtDismiss: number;
}>;

export type SyncStatusDismissal = Readonly<{
  kind: "sync-status";
  /** Cleared once sync leaves error/offline so a later failure can resurface. */
  awaitingHealthy: true;
}>;

export type SyntheticDismissal =
  | SyncStatusDismissal
  | UniversityOpenDismissal
  | WorkOpenDismissal;

export type NotificationDismissals = Readonly<{
  synthetics: Readonly<Partial<Record<SyntheticNotificationId, SyntheticDismissal>>>;
}>;

const emptyDismissals: NotificationDismissals = {
  synthetics: {},
};

function storageKey(ownerId: string) {
  return `${STORAGE_PREFIX}:${ownerId}`;
}

function isUniversityDismissal(value: unknown): value is UniversityOpenDismissal {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "university-open" &&
    typeof (value as { countAtDismiss?: unknown }).countAtDismiss === "number"
  );
}

function isWorkDismissal(value: unknown): value is WorkOpenDismissal {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "work-open" &&
    typeof (value as { countAtDismiss?: unknown }).countAtDismiss === "number"
  );
}

function isSyncDismissal(value: unknown): value is SyncStatusDismissal {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "sync-status" &&
    (value as { awaitingHealthy?: unknown }).awaitingHealthy === true
  );
}

function normalize(raw: unknown): NotificationDismissals {
  if (typeof raw !== "object" || raw === null || !("synthetics" in raw)) {
    return emptyDismissals;
  }
  const syntheticsRaw = (raw as { synthetics?: unknown }).synthetics;
  if (typeof syntheticsRaw !== "object" || syntheticsRaw === null) {
    return emptyDismissals;
  }
  const synthetics: Partial<Record<SyntheticNotificationId, SyntheticDismissal>> =
    {};
  const university = (syntheticsRaw as Record<string, unknown>)["university-open"];
  if (isUniversityDismissal(university)) {
    synthetics["university-open"] = university;
  }
  const work = (syntheticsRaw as Record<string, unknown>)["work-open"];
  if (isWorkDismissal(work)) {
    synthetics["work-open"] = work;
  }
  const sync = (syntheticsRaw as Record<string, unknown>)["sync-status"];
  if (isSyncDismissal(sync)) {
    synthetics["sync-status"] = sync;
  }
  return { synthetics };
}

export function loadNotificationDismissals(
  ownerId: string,
): NotificationDismissals {
  if (typeof window === "undefined" || ownerId.length === 0) {
    return emptyDismissals;
  }
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    if (!raw) return emptyDismissals;
    return normalize(JSON.parse(raw) as unknown);
  } catch {
    return emptyDismissals;
  }
}

function saveNotificationDismissals(
  ownerId: string,
  dismissals: NotificationDismissals,
) {
  if (typeof window === "undefined" || ownerId.length === 0) return;
  window.localStorage.setItem(storageKey(ownerId), JSON.stringify(dismissals));
}

export function dismissUniversityOpenNotification(
  ownerId: string,
  countAtDismiss: number,
): NotificationDismissals {
  const current = loadNotificationDismissals(ownerId);
  const next: NotificationDismissals = {
    synthetics: {
      ...current.synthetics,
      "university-open": {
        kind: "university-open",
        countAtDismiss,
      },
    },
  };
  saveNotificationDismissals(ownerId, next);
  return next;
}

export function dismissWorkOpenNotification(
  ownerId: string,
  countAtDismiss: number,
): NotificationDismissals {
  const current = loadNotificationDismissals(ownerId);
  const next: NotificationDismissals = {
    synthetics: {
      ...current.synthetics,
      "work-open": {
        kind: "work-open",
        countAtDismiss,
      },
    },
  };
  saveNotificationDismissals(ownerId, next);
  return next;
}

export function dismissSyncStatusNotification(
  ownerId: string,
): NotificationDismissals {
  const current = loadNotificationDismissals(ownerId);
  const next: NotificationDismissals = {
    synthetics: {
      ...current.synthetics,
      "sync-status": {
        kind: "sync-status",
        awaitingHealthy: true,
      },
    },
  };
  saveNotificationDismissals(ownerId, next);
  return next;
}

export function clearSyncStatusDismissalIfHealthy(
  ownerId: string,
  syncState: string,
): NotificationDismissals {
  const current = loadNotificationDismissals(ownerId);
  const dismissal = current.synthetics["sync-status"];
  if (!dismissal) return current;
  if (syncState === "error" || syncState === "offline") return current;
  const { "sync-status": _removed, ...rest } = current.synthetics;
  const next: NotificationDismissals = { synthetics: rest };
  saveNotificationDismissals(ownerId, next);
  return next;
}

export function isUniversityOpenDismissed(
  dismissals: NotificationDismissals,
  openCount: number,
): boolean {
  const dismissal = dismissals.synthetics["university-open"];
  if (!dismissal || dismissal.kind !== "university-open") return false;
  return openCount > 0 && openCount <= dismissal.countAtDismiss;
}

export function isWorkOpenDismissed(
  dismissals: NotificationDismissals,
  openCount: number,
): boolean {
  const dismissal = dismissals.synthetics["work-open"];
  if (!dismissal || dismissal.kind !== "work-open") return false;
  return openCount > 0 && openCount <= dismissal.countAtDismiss;
}

export function isSyncStatusDismissed(
  dismissals: NotificationDismissals,
  syncState: string,
): boolean {
  if (syncState !== "error" && syncState !== "offline") return false;
  const dismissal = dismissals.synthetics["sync-status"];
  return dismissal?.kind === "sync-status";
}
