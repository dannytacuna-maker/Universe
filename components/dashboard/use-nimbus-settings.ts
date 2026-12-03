"use client";

import { useSyncExternalStore } from "react";

import {
  getNimbusSettings,
  subscribeNimbusSettings,
  type NimbusSettings,
} from "@/lib/nimbus-settings";

const serverSnapshot: NimbusSettings = {
  confirmEventDelete: false,
  density: "comfortable",
  eventCardStyle: "dot",
  showEventLocations: true,
  theme: "dark",
};

export function useNimbusSettings() {
  return useSyncExternalStore(
    subscribeNimbusSettings,
    getNimbusSettings,
    () => serverSnapshot,
  );
}
