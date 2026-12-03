"use client";

import { useSyncExternalStore } from "react";

import {
  getNimbusWorkspace,
  subscribeNimbusWorkspace,
  updateNimbusWorkspace,
} from "@/lib/nimbus-workspace";
import {
  defaultNimbusWorkspacePreferences,
  type NimbusWorkspacePreferences,
} from "@/lib/workspace-modules";

export function useNimbusWorkspace() {
  const workspace = useSyncExternalStore(
    subscribeNimbusWorkspace,
    getNimbusWorkspace,
    () => defaultNimbusWorkspacePreferences,
  );

  return {
    workspace,
    updateWorkspace: (patch: Partial<NimbusWorkspacePreferences>) =>
      updateNimbusWorkspace(patch),
  };
}
