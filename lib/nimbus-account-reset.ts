const ACK_PREFIX = "mission-control.data-reset-ack.v1";

function ackKey(ownerId: string) {
  return `${ACK_PREFIX}:${ownerId}`;
}

function shouldClearKey(key: string, ownerId: string) {
  if (key === ackKey(ownerId)) return false;
  return (
    key.includes(`:${ownerId}`) ||
    key.endsWith(ownerId) ||
    key.includes(`.${ownerId}`)
  );
}

async function deleteOwnerIndexedDatabase(ownerId: string) {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const name = `mission-control.${ownerId}`;
  await new Promise<void>((resolve) => {
    const request = window.indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

/**
 * If the server stamped a newer dataResetAt than this device has acknowledged,
 * wipe owner-scoped localStorage + IndexedDB so intro/onboarding runs again.
 */
export async function applyNimbusAccountDataReset(input: {
  dataResetAt: string | null;
  ownerId: string;
}) {
  if (typeof window === "undefined") return false;
  const { dataResetAt, ownerId } = input;
  if (!dataResetAt) return false;

  const resetMs = Date.parse(dataResetAt);
  if (Number.isNaN(resetMs)) return false;

  const acknowledged = window.localStorage.getItem(ackKey(ownerId));
  if (acknowledged) {
    const ackMs = Date.parse(acknowledged);
    if (!Number.isNaN(ackMs) && ackMs >= resetMs) return false;
  }

  const keysToRemove: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key && shouldClearKey(key, ownerId)) keysToRemove.push(key);
  }
  for (const key of keysToRemove) {
    window.localStorage.removeItem(key);
  }

  await deleteOwnerIndexedDatabase(ownerId);
  window.localStorage.setItem(ackKey(ownerId), dataResetAt);
  return true;
}
