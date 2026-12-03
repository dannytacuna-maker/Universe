"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  addNimbusNote,
  deleteNimbusNote,
  listNimbusNotes,
  reorderNimbusNotes,
  restoreNimbusNote,
  subscribeNimbusNotes,
  updateNimbusNote,
  type NimbusNote,
  type NimbusNotePatch,
  type NimbusNoteTone,
} from "@/lib/nimbus-notes";

const serverSnapshot: ReturnType<typeof listNimbusNotes> = [];

export function useNimbusNotes() {
  const notes = useSyncExternalStore(
    subscribeNimbusNotes,
    listNimbusNotes,
    () => serverSnapshot,
  );

  const add = useCallback(
    (body: string, tone?: NimbusNoteTone) => addNimbusNote(body, tone),
    [],
  );
  const update = useCallback(
    (id: string, patch: NimbusNotePatch) => updateNimbusNote(id, patch),
    [],
  );
  const reorder = useCallback(
    (orderedIds: readonly string[]) => reorderNimbusNotes(orderedIds),
    [],
  );
  const remove = useCallback((id: string) => deleteNimbusNote(id), []);
  const restore = useCallback(
    (note: NimbusNote) => restoreNimbusNote(note),
    [],
  );

  return { add, notes, remove, reorder, restore, update };
}
