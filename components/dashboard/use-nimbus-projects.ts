"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  deleteNimbusProject,
  listNimbusProjects,
  moveNimbusProject,
  restoreNimbusProject,
  saveNimbusProject,
  saveNimbusProjectLinkedToNote,
  subscribeNimbusProjects,
  syncUniversityNotesToProjects,
  type NimbusProject,
  type NimbusProjectDraft,
  type ProjectStage,
  type UniversityNoteProjectInput,
} from "@/lib/nimbus-projects";

const serverSnapshot: ReturnType<typeof listNimbusProjects> = [];

export function useNimbusProjects() {
  const projects = useSyncExternalStore(
    subscribeNimbusProjects,
    listNimbusProjects,
    () => serverSnapshot,
  );

  const save = useCallback(
    (draft: NimbusProjectDraft, id?: string) => saveNimbusProject(draft, id),
    [],
  );
  const saveLinked = useCallback(
    (
      draft: NimbusProjectDraft,
      link: Readonly<{
        courseId: string;
        courseName: string;
        noteId: string;
        noteKind: "assignment" | "presentation";
      }>,
    ) => saveNimbusProjectLinkedToNote(draft, link),
    [],
  );
  const remove = useCallback(
    (projectId: string) => deleteNimbusProject(projectId),
    [],
  );
  const restore = useCallback(
    (project: NimbusProject) => restoreNimbusProject(project),
    [],
  );
  const move = useCallback(
    (projectId: string, stage: ProjectStage) =>
      moveNimbusProject(projectId, stage),
    [],
  );
  const syncUniversityNotes = useCallback(
    (notes: readonly UniversityNoteProjectInput[]) =>
      syncUniversityNotesToProjects(notes),
    [],
  );

  return {
    move,
    projects,
    remove,
    restore,
    save,
    saveLinked,
    syncUniversityNotes,
  };
}
