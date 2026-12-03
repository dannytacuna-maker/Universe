export type OwnedRecord = Readonly<{
  id: string;
  updatedAt: string;
}>;

export type OwnedDocument<T extends OwnedRecord> = Readonly<{
  deletedIds: readonly string[];
  records: readonly T[];
}>;

function asRecord(value: unknown): OwnedRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as { id?: unknown; updatedAt?: unknown };
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (typeof record.updatedAt !== "string") return null;
  return { id: record.id, updatedAt: record.updatedAt };
}

export function normalizeOwnedDocument<T extends OwnedRecord>(
  raw: unknown,
  mapRecord: (value: unknown) => T | null,
): OwnedDocument<T> {
  if (Array.isArray(raw)) {
    return {
      deletedIds: [],
      records: raw
        .map(mapRecord)
        .filter((record): record is T => record !== null),
    };
  }

  if (typeof raw !== "object" || raw === null) {
    return { deletedIds: [], records: [] };
  }

  const doc = raw as {
    deletedIds?: unknown;
    projects?: unknown;
    records?: unknown;
  };
  const list = Array.isArray(doc.projects)
    ? doc.projects
    : Array.isArray(doc.records)
      ? doc.records
      : [];
  const deletedIds = Array.isArray(doc.deletedIds)
    ? doc.deletedIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      )
    : [];

  return {
    deletedIds,
    records: list
      .map(mapRecord)
      .filter((record): record is T => record !== null),
  };
}

/**
 * Merge two owner documents safely:
 * - union tombstones
 * - never drop a live record unless its id is tombstoned
 * - on id conflict, keep newer updatedAt
 */
export function mergeOwnedDocuments<T extends OwnedRecord>(
  existing: OwnedDocument<T>,
  incoming: OwnedDocument<T>,
): OwnedDocument<T> {
  const deletedIds = [
    ...new Set([...existing.deletedIds, ...incoming.deletedIds]),
  ];
  const deleted = new Set(deletedIds);
  const byId = new Map<string, T>();

  for (const record of existing.records) {
    if (deleted.has(record.id)) continue;
    byId.set(record.id, record);
  }

  for (const record of incoming.records) {
    if (deleted.has(record.id)) continue;
    const previous = byId.get(record.id);
    if (
      !previous ||
      record.updatedAt.localeCompare(previous.updatedAt) >= 0
    ) {
      byId.set(record.id, record);
    }
  }

  for (const id of deleted) {
    byId.delete(id);
  }

  return {
    deletedIds,
    records: [...byId.values()].sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    ),
  };
}
