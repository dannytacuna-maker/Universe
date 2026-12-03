"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  deleteNimbusCalendarRecord,
  listNimbusCalendarRecords,
  restoreNimbusCalendarRecord,
  saveNimbusCalendarRecord,
  type NimbusCalendarDraft,
  type NimbusCalendarRecord,
} from "@/lib/nimbus-calendar";
import { nimbusCalendarChangedEvent } from "@/lib/nimbus-document-sync";

const listeners = new Set<() => void>();
let snapshot: readonly NimbusCalendarRecord[] = [];
let initialized = false;
let windowBound = false;

function readCachedSnapshot() {
  if (typeof window === "undefined") return;
  if (!initialized) {
    initialized = true;
    snapshot = listNimbusCalendarRecords();
  }
}

function replaceSnapshot() {
  if (typeof window === "undefined") return;
  initialized = true;
  snapshot = listNimbusCalendarRecords();
}

export function refreshMissionCalendarSnapshot() {
  replaceSnapshot();
  for (const listener of listeners) listener();
}

function emitCalendarChange() {
  replaceSnapshot();
  for (const listener of listeners) listener();
}

function ensureWindowBridge() {
  if (typeof window === "undefined" || windowBound) return;
  windowBound = true;
  window.addEventListener(nimbusCalendarChangedEvent, () => {
    emitCalendarChange();
  });
}

function subscribe(listener: () => void) {
  readCachedSnapshot();
  ensureWindowBridge();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  readCachedSnapshot();
  return snapshot;
}

const serverSnapshot: readonly NimbusCalendarRecord[] = [];

function getServerSnapshot() {
  return serverSnapshot;
}

export function useNimbusCalendar() {
  const records = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const save = useCallback((draft: NimbusCalendarDraft) => {
    const record = saveNimbusCalendarRecord(draft);
    emitCalendarChange();
    return record;
  }, []);

  const remove = useCallback((id: string) => {
    deleteNimbusCalendarRecord(id);
    emitCalendarChange();
  }, []);

  const restore = useCallback((record: NimbusCalendarRecord) => {
    const restored = restoreNimbusCalendarRecord(record);
    emitCalendarChange();
    return restored;
  }, []);

  return {
    records,
    remove,
    restore,
    save,
  };
}
