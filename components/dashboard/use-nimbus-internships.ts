"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  deleteInternship,
  listInternships,
  saveInternship,
  subscribeInternships,
  updateInternshipStatus,
  type InternshipApplicationDraft,
  type InternshipStatus,
} from "@/lib/internships";

const serverSnapshot: ReturnType<typeof listInternships> = [];

export function useNimbusInternships() {
  const applications = useSyncExternalStore(
    subscribeInternships,
    listInternships,
    () => serverSnapshot,
  );

  const save = useCallback(
    (draft: InternshipApplicationDraft, id?: string) =>
      saveInternship(draft, id),
    [],
  );
  const setStatus = useCallback(
    (id: string, status: InternshipStatus) =>
      updateInternshipStatus(id, status),
    [],
  );
  const remove = useCallback((id: string) => deleteInternship(id), []);

  return {
    applications,
    remove,
    save,
    setStatus,
  };
}
