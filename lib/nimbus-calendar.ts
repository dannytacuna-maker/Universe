import {
  addDays,
  startOfLocalDay,
  toDateKey,
  type CalendarEventTone,
  type CalendarScheduleEvent,
} from "@/lib/calendar-schedule";
import {
  notifyNimbusCalendarChanged,
  reportNimbusDocumentSyncFailure,
} from "@/lib/nimbus-document-sync";
import { mergeOwnedDocuments } from "@/lib/nimbus-owned-document-merge";

export type NimbusCalendarRecurrence = "once" | "weekly";

export type NimbusCalendarRecord = Readonly<{
  endTime: string;
  id: string;
  location: string | null;
  recurrence: NimbusCalendarRecurrence;
  /** YYYY-MM-DD when recurrence is once */
  dateKey: string | null;
  source: "custom" | "seed";
  startTime: string;
  title: string;
  tone: CalendarEventTone;
  updatedAt: string;
  /** JS getDay(): 0 Sun … 6 Sat when recurrence is weekly */
  weekday: number | null;
}>;

export type NimbusCalendarDraft = Readonly<{
  dateKey: string;
  endTime: string;
  id?: string;
  location: string;
  recurrence: NimbusCalendarRecurrence;
  startTime: string;
  title: string;
  tone: CalendarEventTone;
  weekday: number;
}>;

type NimbusCalendarStore = Readonly<{
  deletedIds: readonly string[];
  records: readonly NimbusCalendarRecord[];
  removedSeedIds: readonly string[];
  version: 2;
}>;

const legacyStorageKey = "mission-control.calendar.v2";
let calendarOwnerId: string | null = null;
let calendarSeedProfile: "none" | "owner" | "demo" = "none";
let calendarPersistTimer: number | null = null;

/** Invented demo week for John Smith — not the operator’s real timetable. */
const demoSeedTemplates = [
  {
    id: "demo-mobility-mon",
    weekday: 1,
    title: "Morning mobility",
    startTime: "07:15",
    endTime: "07:40",
    location: null,
    tone: "strength" as const,
  },
  {
    id: "demo-standup-mon",
    weekday: 1,
    title: "Team standup",
    startTime: "09:30",
    endTime: "09:50",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-design-mon",
    weekday: 1,
    title: "Design review — Maya",
    startTime: "11:00",
    endTime: "12:00",
    location: "Studio B",
    tone: "neutral" as const,
  },
  {
    id: "demo-write-mon",
    weekday: 1,
    title: "Write release notes",
    startTime: "14:00",
    endTime: "15:30",
    location: null,
    tone: "neutral" as const,
  },
  {
    id: "demo-bjj-mon",
    weekday: 1,
    title: "Jiu-jitsu — gi",
    startTime: "19:00",
    endTime: "20:30",
    location: null,
    tone: "jiujitsu" as const,
  },
  {
    id: "demo-read-mon",
    weekday: 1,
    title: "Evening reading",
    startTime: "21:00",
    endTime: "21:40",
    location: null,
    tone: "reading" as const,
  },
  {
    id: "demo-run-tue",
    weekday: 2,
    title: "Morning run",
    startTime: "07:00",
    endTime: "07:40",
    location: "Park loop",
    tone: "strength" as const,
  },
  {
    id: "demo-client-tue",
    weekday: 2,
    title: "Client sync — Northwind",
    startTime: "10:00",
    endTime: "11:00",
    location: "Boardroom",
    tone: "university" as const,
  },
  {
    id: "demo-lunch-tue",
    weekday: 2,
    title: "Team lunch",
    startTime: "12:30",
    endTime: "13:30",
    location: "Cafe Nova",
    tone: "neutral" as const,
  },
  {
    id: "demo-deep-tue",
    weekday: 2,
    title: "Deep work block",
    startTime: "14:00",
    endTime: "16:30",
    location: null,
    tone: "neutral" as const,
  },
  {
    id: "demo-gym-tue",
    weekday: 2,
    title: "Gym — push day",
    startTime: "18:00",
    endTime: "19:15",
    location: "Iron Hall",
    tone: "strength" as const,
  },
  {
    id: "demo-read-tue",
    weekday: 2,
    title: "Reading hour",
    startTime: "21:00",
    endTime: "21:45",
    location: null,
    tone: "reading" as const,
  },
  {
    id: "demo-standup-wed",
    weekday: 3,
    title: "Team standup",
    startTime: "09:30",
    endTime: "09:50",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-sprint-wed",
    weekday: 3,
    title: "Sprint planning",
    startTime: "10:00",
    endTime: "11:30",
    location: "Main floor",
    tone: "university" as const,
  },
  {
    id: "demo-design-wed",
    weekday: 3,
    title: "Design critique",
    startTime: "13:00",
    endTime: "14:00",
    location: "Studio B",
    tone: "neutral" as const,
  },
  {
    id: "demo-hiring-wed",
    weekday: 3,
    title: "Hiring screen — Priya",
    startTime: "15:00",
    endTime: "15:45",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-bjj-wed",
    weekday: 3,
    title: "Jiu-jitsu — no-gi",
    startTime: "19:00",
    endTime: "20:30",
    location: null,
    tone: "jiujitsu" as const,
  },
  {
    id: "demo-read-wed",
    weekday: 3,
    title: "Reading hour",
    startTime: "21:00",
    endTime: "21:45",
    location: null,
    tone: "reading" as const,
  },
  {
    id: "demo-mobility-thu",
    weekday: 4,
    title: "Morning mobility",
    startTime: "07:15",
    endTime: "07:40",
    location: null,
    tone: "strength" as const,
  },
  {
    id: "demo-standup-thu",
    weekday: 4,
    title: "Team standup",
    startTime: "09:30",
    endTime: "09:50",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-1on1-thu",
    weekday: 4,
    title: "1:1 with Jordan",
    startTime: "11:00",
    endTime: "11:30",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-ops-thu",
    weekday: 4,
    title: "Ops rituals sync",
    startTime: "13:00",
    endTime: "13:40",
    location: "Studio A",
    tone: "university" as const,
  },
  {
    id: "demo-ship-thu",
    weekday: 4,
    title: "Ship checklist",
    startTime: "15:30",
    endTime: "17:00",
    location: null,
    tone: "neutral" as const,
  },
  {
    id: "demo-gym-thu",
    weekday: 4,
    title: "Gym — pull day",
    startTime: "18:15",
    endTime: "19:30",
    location: "Iron Hall",
    tone: "strength" as const,
  },
  {
    id: "demo-standup-fri",
    weekday: 5,
    title: "Team standup",
    startTime: "09:30",
    endTime: "09:50",
    location: "Zoom",
    tone: "university" as const,
  },
  {
    id: "demo-retro-fri",
    weekday: 5,
    title: "Team retro",
    startTime: "11:00",
    endTime: "12:00",
    location: "Studio A",
    tone: "university" as const,
  },
  {
    id: "demo-demo-fri",
    weekday: 5,
    title: "Product demo — Northwind",
    startTime: "14:00",
    endTime: "15:00",
    location: "Boardroom",
    tone: "university" as const,
  },
  {
    id: "demo-errands-fri",
    weekday: 5,
    title: "Errands & groceries",
    startTime: "16:30",
    endTime: "17:30",
    location: null,
    tone: "neutral" as const,
  },
  {
    id: "demo-bjj-fri",
    weekday: 5,
    title: "Open mat",
    startTime: "18:30",
    endTime: "20:00",
    location: null,
    tone: "jiujitsu" as const,
  },
  {
    id: "demo-brunch-sat",
    weekday: 6,
    title: "Brunch — friends",
    startTime: "11:00",
    endTime: "12:30",
    location: "Harbor Cafe",
    tone: "neutral" as const,
  },
  {
    id: "demo-gym-sat",
    weekday: 6,
    title: "Gym — legs",
    startTime: "15:00",
    endTime: "16:15",
    location: "Iron Hall",
    tone: "strength" as const,
  },
  {
    id: "demo-climb-sat",
    weekday: 6,
    title: "Climbing session",
    startTime: "17:00",
    endTime: "18:30",
    location: "Boulder Lab",
    tone: "strength" as const,
  },
  {
    id: "demo-read-sat",
    weekday: 6,
    title: "Weekend reading",
    startTime: "20:30",
    endTime: "21:30",
    location: null,
    tone: "reading" as const,
  },
  {
    id: "demo-reset-sun",
    weekday: 0,
    title: "Week reset & notes",
    startTime: "10:00",
    endTime: "11:00",
    location: null,
    tone: "reading" as const,
  },
  {
    id: "demo-mobility-sun",
    weekday: 0,
    title: "Recovery mobility",
    startTime: "11:30",
    endTime: "12:00",
    location: null,
    tone: "strength" as const,
  },
  {
    id: "demo-mealprep-sun",
    weekday: 0,
    title: "Meal prep",
    startTime: "14:00",
    endTime: "15:30",
    location: null,
    tone: "neutral" as const,
  },
  {
    id: "demo-bjj-sun",
    weekday: 0,
    title: "Jiu-jitsu — drilling",
    startTime: "17:00",
    endTime: "18:15",
    location: null,
    tone: "jiujitsu" as const,
  },
  {
    id: "demo-read-sun",
    weekday: 0,
    title: "Sunday reading",
    startTime: "20:00",
    endTime: "21:00",
    location: null,
    tone: "reading" as const,
  },
] as const;

function storageKeyForOwner(ownerId: string) {
  return `mission-control.calendar.v3:${ownerId}`;
}

/**
 * Seeded weekly timetable from the owner's Google Calendar week view.
 * Used until the user edits/adds/removes events in the Home calendar.
 */
const seedTemplates = [
  {
    id: "seed-language-a-mon",
    weekday: 1,
    title: "Language A III",
    startTime: "10:30",
    endTime: "12:30",
    location: "A372 · M33",
    tone: "university",
  },
  {
    id: "seed-logistics-mon",
    weekday: 1,
    title: "Logistics & Distribution",
    startTime: "16:30",
    endTime: "18:30",
    location: "E133 · M41",
    tone: "university",
  },
  {
    id: "seed-ethics-mon",
    weekday: 1,
    title: "Business Ethics",
    startTime: "18:30",
    endTime: "20:30",
    location: "E123 · M41",
    tone: "university",
  },
  {
    id: "seed-cima-mon",
    weekday: 1,
    title: "Jiu-Jitsu Training",
    startTime: "20:00",
    endTime: "21:30",
    location: null,
    tone: "jiujitsu",
  },
  {
    id: "seed-language-a-tue",
    weekday: 2,
    title: "Language A III",
    startTime: "14:30",
    endTime: "16:30",
    location: "A351 · M33",
    tone: "university",
  },
  {
    id: "seed-mergers-tue",
    weekday: 2,
    title: "Mergers & Acquisitions",
    startTime: "16:30",
    endTime: "18:30",
    location: "E135 · M41",
    tone: "university",
  },
  {
    id: "seed-ethics-tue",
    weekday: 2,
    title: "Business Ethics",
    startTime: "18:30",
    endTime: "20:30",
    location: "E125 · M41",
    tone: "university",
  },
  {
    id: "seed-uem-tue",
    weekday: 2,
    title: "Jiu-Jitsu Training UEM",
    startTime: "20:30",
    endTime: "21:30",
    location: null,
    tone: "jiujitsu",
  },
  {
    id: "seed-emerging-wed",
    weekday: 3,
    title: "Emerging Powers & Markets",
    startTime: "14:30",
    endTime: "16:30",
    location: "E132 · M41",
    tone: "university",
  },
  {
    id: "seed-hr-thu",
    weekday: 4,
    title: "Human Resources",
    startTime: "14:30",
    endTime: "16:30",
    location: "E128 · M32",
    tone: "university",
  },
  {
    id: "seed-logistics-thu",
    weekday: 4,
    title: "Logistics & Distribution",
    startTime: "16:30",
    endTime: "18:30",
    location: "E133 · M41",
    tone: "university",
  },
  {
    id: "seed-mergers-thu",
    weekday: 4,
    title: "Mergers & Acquisitions",
    startTime: "18:30",
    endTime: "20:30",
    location: "E114 · M41",
    tone: "university",
  },
  {
    id: "seed-open-mat-fri",
    weekday: 5,
    title: "Jiu-Jitsu Open Mat",
    startTime: "11:00",
    endTime: "12:30",
    location: null,
    tone: "jiujitsu",
  },
  {
    id: "seed-hr-fri",
    weekday: 5,
    title: "Human Resources",
    startTime: "12:30",
    endTime: "14:30",
    location: "C223 · M32",
    tone: "university",
  },
  // Friday Language / Emerging live in the connected calendar when present —
  // do not seed them here or they invent classes Google does not have.
] as const;

/** Soft-title ALL CAPS event names for display without mutating stored custom edits. */
export function formatCalendarTitle(title: string) {
  const value = title.trim();
  if (value.length === 0) return value;
  const letters = value.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letters.length === 0) return value;
  if (/[a-zà-ÿ]/.test(letters)) return value;
  return value
    .toLowerCase()
    .replace(
      /(^|[\s/&-])([a-zà-ÿ])/g,
      (_match, boundary: string, char: string) =>
        `${boundary}${char.toUpperCase()}`,
    );
}

function emptyStore(): NimbusCalendarStore {
  return { deletedIds: [], records: [], removedSeedIds: [], version: 2 };
}

function seedRecords(
  profile: "owner" | "demo",
): readonly NimbusCalendarRecord[] {
  const updatedAt = "1970-01-01T00:00:00.000Z";
  const templates = profile === "demo" ? demoSeedTemplates : seedTemplates;
  return templates.map((template) => ({
    dateKey: null,
    endTime: template.endTime,
    id: template.id,
    location: template.location,
    recurrence: "weekly" as const,
    source: "seed" as const,
    startTime: template.startTime,
    title: template.title,
    tone: template.tone,
    updatedAt,
    weekday: template.weekday,
  }));
}

function parseStore(raw: string | null): NimbusCalendarStore | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<NimbusCalendarStore>;
    if (parsed.version !== 2 || !Array.isArray(parsed.records)) {
      return null;
    }
    return {
      deletedIds: Array.isArray(parsed.deletedIds)
        ? (parsed.deletedIds as string[])
        : [],
      records: parsed.records as NimbusCalendarRecord[],
      removedSeedIds: Array.isArray(parsed.removedSeedIds)
        ? (parsed.removedSeedIds as string[])
        : [],
      version: 2,
    };
  } catch {
    return null;
  }
}

const dueMarkerTitlePrefixes = [
  "Assignment:",
  "Presentation:",
  "Midterm:",
  "Final:",
] as const;

/** Older note→calendar saves used a fake 09:00–10:00 class block. */
function isLegacyDueMarkerBlock(record: NimbusCalendarRecord) {
  if (record.startTime !== "09:00" || record.endTime !== "10:00") return false;
  return dueMarkerTitlePrefixes.some((prefix) =>
    record.title.trim().startsWith(prefix),
  );
}

function repairLegacyDueMarkerHours(
  store: NimbusCalendarStore,
): NimbusCalendarStore {
  let changed = false;
  const records = store.records.map((record) => {
    if (!isLegacyDueMarkerBlock(record)) return record;
    changed = true;
    return {
      ...record,
      endTime: "17:30",
      startTime: "17:00",
      updatedAt: new Date().toISOString(),
    };
  });
  return changed ? { ...store, records } : store;
}

function readStore(): NimbusCalendarStore {
  if (typeof window === "undefined" || calendarOwnerId === null) {
    return emptyStore();
  }

  const scoped = parseStore(
    window.localStorage.getItem(storageKeyForOwner(calendarOwnerId)),
  );
  if (scoped !== null) {
    const repaired = repairLegacyDueMarkerHours(scoped);
    if (repaired !== scoped) writeStore(repaired);
    return repaired;
  }

  // Only the admin inherits the pre-multi-user calendar store.
  if (calendarSeedProfile === "owner") {
    const legacy = parseStore(window.localStorage.getItem(legacyStorageKey));
    if (legacy !== null) {
      const repaired = repairLegacyDueMarkerHours(legacy);
      writeStore(repaired);
      return repaired;
    }
  }

  return emptyStore();
}

function scheduleCalendarCloudPersist(store: NimbusCalendarStore) {
  if (typeof window === "undefined" || calendarOwnerId === null) return;
  if (calendarPersistTimer !== null) window.clearTimeout(calendarPersistTimer);
  calendarPersistTimer = window.setTimeout(() => {
    void fetch("/api/calendar", {
      body: JSON.stringify({ calendar: store }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    })
      .then((response) => {
        if (!response.ok) {
          reportNimbusDocumentSyncFailure("calendar");
        }
      })
      .catch(() => {
        reportNimbusDocumentSyncFailure("calendar");
      });
  }, 350);
}

function writeStore(store: NimbusCalendarStore) {
  if (typeof window === "undefined" || calendarOwnerId === null) return;
  window.localStorage.setItem(
    storageKeyForOwner(calendarOwnerId),
    JSON.stringify(store),
  );
  scheduleCalendarCloudPersist(store);
  notifyNimbusCalendarChanged();
}

function normalizeRemoteCalendarStore(raw: unknown): NimbusCalendarStore | null {
  if (typeof raw !== "object" || raw === null) return null;
  const parsed = raw as Partial<NimbusCalendarStore>;
  if (parsed.version !== 2 || !Array.isArray(parsed.records)) return null;
  return {
    deletedIds: Array.isArray(parsed.deletedIds)
      ? (parsed.deletedIds as string[])
      : [],
    records: (parsed.records as NimbusCalendarRecord[]).filter(
      (record) =>
        !(
          Array.isArray(parsed.deletedIds) &&
          parsed.deletedIds.includes(record.id)
        ),
    ),
    removedSeedIds: Array.isArray(parsed.removedSeedIds)
      ? (parsed.removedSeedIds as string[])
      : [],
    version: 2,
  };
}

export function bindNimbusCalendarOwner(
  ownerId: string,
  options: Readonly<{
    includeSeeds?: boolean;
    seedProfile?: "none" | "owner" | "demo";
  }>,
) {
  if (typeof window === "undefined") return;
  const nextOwnerId = ownerId;
  calendarOwnerId = nextOwnerId;
  if (options.seedProfile) {
    calendarSeedProfile = options.seedProfile;
  } else {
    calendarSeedProfile = options.includeSeeds ? "owner" : "none";
  }

  void fetch("/api/calendar", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return;
      const payload: unknown = await response.json().catch(() => null);
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("calendar" in payload)
      ) {
        return;
      }
      if (calendarOwnerId !== nextOwnerId) return;

      const remote = normalizeRemoteCalendarStore(
        (payload as { calendar: unknown }).calendar,
      );
      const local = readStore();

      if (remote === null) {
        if (local.records.length > 0 || local.removedSeedIds.length > 0) {
          scheduleCalendarCloudPersist(local);
        }
        return;
      }

      const remoteEmpty =
        remote.records.length === 0 &&
        remote.removedSeedIds.length === 0 &&
        remote.deletedIds.length === 0;
      const localEmpty =
        local.records.length === 0 &&
        local.removedSeedIds.length === 0 &&
        local.deletedIds.length === 0;

      if (remoteEmpty && !localEmpty) {
        scheduleCalendarCloudPersist(local);
        return;
      }

      if (remoteEmpty && localEmpty) return;

      const mergedRecords = mergeOwnedDocuments(
        { deletedIds: local.deletedIds, records: local.records },
        { deletedIds: remote.deletedIds, records: remote.records },
      );
      const removedSeedIds = [
        ...new Set([...local.removedSeedIds, ...remote.removedSeedIds]),
      ];
      const merged: NimbusCalendarStore = {
        deletedIds: mergedRecords.deletedIds,
        records: mergedRecords.records,
        removedSeedIds,
        version: 2,
      };
      window.localStorage.setItem(
        storageKeyForOwner(nextOwnerId),
        JSON.stringify(merged),
      );
      notifyNimbusCalendarChanged();
      scheduleCalendarCloudPersist(merged);
    })
    .catch(() => {
      // Local cache remains available offline.
    });
}

export function listNimbusCalendarRecords(): readonly NimbusCalendarRecord[] {
  const store = readStore();
  const removed = new Set(store.removedSeedIds);
  const overrides = new Map(
    store.records.map((record) => [record.id, record] as const),
  );
  const activeSeedTemplates =
    calendarSeedProfile === "demo"
      ? demoSeedTemplates
      : calendarSeedProfile === "owner"
        ? seedTemplates
        : [];
  const seedIds = new Set<string>(
    activeSeedTemplates.map((template) => template.id),
  );

  const fromSeeds =
    calendarSeedProfile === "none"
      ? []
      : seedRecords(calendarSeedProfile)
          .filter((record) => !removed.has(record.id))
          .map((record) => overrides.get(record.id) ?? record);

  const customs = store.records.filter((record) => {
    if (seedIds.has(record.id)) return false;
    // Demo accounts should not surface the owner's academic seed leftovers.
    if (calendarSeedProfile === "demo" && record.id.startsWith("seed-")) {
      return false;
    }
    return true;
  });

  return [...fromSeeds, ...customs].sort((left, right) => {
    const leftKey = `${left.weekday ?? 9}-${left.startTime}-${left.title}`;
    const rightKey = `${right.weekday ?? 9}-${right.startTime}-${right.title}`;
    return leftKey.localeCompare(rightKey);
  });
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `cal-${crypto.randomUUID()}`;
  }
  return `cal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeClock(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function validateDraft(draft: NimbusCalendarDraft) {
  const title = draft.title.trim();
  const startTime = normalizeClock(draft.startTime);
  const endTime = normalizeClock(draft.endTime);
  if (!title) throw new Error("Add a title for the event.");
  if (!startTime || !endTime) {
    throw new Error("Use 24-hour times like 14:30.");
  }
  if (endTime <= startTime) {
    throw new Error("End time must be after the start time.");
  }
  if (draft.recurrence === "once" && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dateKey)) {
    throw new Error("Pick a valid date.");
  }
  if (
    draft.recurrence === "weekly" &&
    (!Number.isInteger(draft.weekday) || draft.weekday < 0 || draft.weekday > 6)
  ) {
    throw new Error("Pick a weekday for the recurring event.");
  }

  return {
    endTime,
    location: draft.location.trim() || null,
    startTime,
    title,
  };
}

export function saveNimbusCalendarRecord(
  draft: NimbusCalendarDraft,
): NimbusCalendarRecord {
  const normalized = validateDraft(draft);
  const store = readStore();
  const now = new Date().toISOString();
  const seedIds = new Set<string>(
    seedTemplates.map((template) => template.id),
  );
  const id = draft.id?.trim() || createId();
  const existing = store.records.find((record) => record.id === id);
  const source: NimbusCalendarRecord["source"] =
    existing?.source ?? (seedIds.has(id) ? "seed" : "custom");

  const nextRecord: NimbusCalendarRecord = {
    dateKey: draft.recurrence === "once" ? draft.dateKey : null,
    endTime: normalized.endTime,
    id,
    location: normalized.location,
    recurrence: draft.recurrence,
    source,
    startTime: normalized.startTime,
    title: normalized.title,
    tone: draft.tone,
    updatedAt: now,
    weekday: draft.recurrence === "weekly" ? draft.weekday : null,
  };

  const without = store.records.filter((record) => record.id !== id);
  writeStore({
    ...store,
    records: [...without, nextRecord],
    removedSeedIds: store.removedSeedIds.filter((seedId) => seedId !== id),
  });

  return nextRecord;
}

function isSeedCalendarId(id: string) {
  return (
    seedTemplates.some((template) => template.id === id) ||
    demoSeedTemplates.some((template) => template.id === id)
  );
}

export function deleteNimbusCalendarRecord(id: string) {
  const store = readStore();

  if (isSeedCalendarId(id)) {
    writeStore({
      deletedIds: store.deletedIds,
      records: store.records.filter((record) => record.id !== id),
      removedSeedIds: store.removedSeedIds.includes(id)
        ? store.removedSeedIds
        : [...store.removedSeedIds, id],
      version: 2,
    });
    return;
  }

  writeStore({
    ...store,
    deletedIds: store.deletedIds.includes(id)
      ? store.deletedIds
      : [...store.deletedIds, id],
    records: store.records.filter((record) => record.id !== id),
  });
}

/** Wipe every visible calendar record. Returns the records that were cleared. */
export function clearAllNimbusCalendarRecords(): readonly NimbusCalendarRecord[] {
  const records = [...listNimbusCalendarRecords()];
  for (const record of records) {
    deleteNimbusCalendarRecord(record.id);
  }
  return records;
}

function toLocalDateTimeString(day: Date, clock: string) {
  const [hoursText = "0", minutesText = "0"] = clock.split(":");
  const year = day.getFullYear();
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  const hh = String(Number(hoursText)).padStart(2, "0");
  const mm = String(Number(minutesText)).padStart(2, "0");
  return `${year}-${month}-${date}T${hh}:${mm}:00`;
}

function recordMatchesDay(record: NimbusCalendarRecord, day: Date) {
  if (record.recurrence === "once") {
    return record.dateKey === toDateKey(day);
  }
  return record.weekday === day.getDay();
}

export function buildMissionCalendarEvents(
  rangeStart: Date,
  rangeEnd: Date,
  records: readonly NimbusCalendarRecord[] = listNimbusCalendarRecords(),
): readonly CalendarScheduleEvent[] {
  const start = startOfLocalDay(rangeStart);
  const end = startOfLocalDay(rangeEnd);
  if (end < start) return [];

  const events: CalendarScheduleEvent[] = [];
  let cursor = start;

  while (cursor <= end) {
    const dateKey = toDateKey(cursor);

    for (const record of records) {
      if (!recordMatchesDay(record, cursor)) continue;

      events.push({
        allDay: false,
        endsAt: toLocalDateTimeString(cursor, record.endTime),
        htmlLink: null,
        id:
          record.recurrence === "weekly"
            ? `${record.id}:${dateKey}`
            : record.id,
        location: record.location,
        startsAt: toLocalDateTimeString(cursor, record.startTime),
        title: formatCalendarTitle(record.title),
        tone: record.tone,
      });
    }

    cursor = addDays(cursor, 1);
  }

  return events.sort((left, right) =>
    left.startsAt < right.startsAt ? -1 : left.startsAt > right.startsAt ? 1 : 0,
  );
}

export function nimbusCalendarEventsAround(
  anchor: Date,
  weekRadius = 8,
  records?: readonly NimbusCalendarRecord[],
): readonly CalendarScheduleEvent[] {
  const center = startOfLocalDay(anchor);
  return buildMissionCalendarEvents(
    addDays(center, -weekRadius * 7),
    addDays(center, weekRadius * 7 + 6),
    records,
  );
}

export function resolveRecordIdFromOccurrenceId(occurrenceId: string) {
  const separator = occurrenceId.lastIndexOf(":");
  if (separator === -1) return occurrenceId;
  const maybeDate = occurrenceId.slice(separator + 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(maybeDate)) {
    return occurrenceId.slice(0, separator);
  }
  return occurrenceId;
}

export function getNimbusCalendarRecord(
  id: string,
): NimbusCalendarRecord | null {
  return listNimbusCalendarRecords().find((record) => record.id === id) ?? null;
}

export function nimbusCalendarRecordToDraft(
  record: NimbusCalendarRecord,
  fallbackDateKey: string,
): NimbusCalendarDraft {
  return {
    dateKey: record.dateKey ?? fallbackDateKey,
    endTime: record.endTime,
    id: record.id,
    location: record.location ?? "",
    recurrence: record.recurrence,
    startTime: record.startTime,
    title: formatCalendarTitle(record.title),
    tone: record.tone,
    weekday: record.weekday ?? new Date(`${fallbackDateKey}T12:00:00`).getDay(),
  };
}

/** Turn a connected ICS/Google feed event into a local draft (Nimbus-owned copy). */
export function draftFromConnectedFeedEvent(
  event: CalendarScheduleEvent,
): NimbusCalendarDraft {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt ?? event.startsAt);
  const dateKey = toDateKey(
    Number.isNaN(start.getTime()) ? new Date() : start,
  );
  const safeStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const safeEnd = Number.isNaN(end.getTime())
    ? new Date(safeStart.getTime() + 60 * 60 * 1000)
    : end;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    dateKey,
    endTime: `${pad(safeEnd.getHours())}:${pad(safeEnd.getMinutes())}`,
    location: event.location ?? "",
    recurrence: "once",
    startTime: `${pad(safeStart.getHours())}:${pad(safeStart.getMinutes())}`,
    title: formatCalendarTitle(event.title),
    tone: event.tone ?? "neutral",
    weekday: safeStart.getDay(),
  };
}

export function restoreNimbusCalendarRecord(record: NimbusCalendarRecord) {
  return saveNimbusCalendarRecord(
    nimbusCalendarRecordToDraft(
      record,
      record.dateKey ?? toDateKey(new Date()),
    ),
  );
}
