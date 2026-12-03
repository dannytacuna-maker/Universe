"use client";

import { useSyncExternalStore } from "react";

import {
  defaultNimbusProfile,
  getNimbusProfile,
  subscribeNimbusProfile,
  updateNimbusProfile,
  type NimbusProfile,
} from "@/lib/nimbus-profile";

export function useNimbusProfile() {
  const profile = useSyncExternalStore(
    subscribeNimbusProfile,
    getNimbusProfile,
    () => defaultNimbusProfile,
  );

  return {
    profile,
    updateProfile: (patch: Partial<NimbusProfile>) => updateNimbusProfile(patch),
  };
}
