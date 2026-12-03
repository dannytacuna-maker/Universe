"use client";

import { useEffect } from "react";

import { applyMissionTheme } from "@/lib/nimbus-settings";

import { useNimbusSettings } from "./use-nimbus-settings";

export function NimbusThemeSync() {
  const settings = useNimbusSettings();

  useEffect(() => {
    applyMissionTheme(settings.theme);
  }, [settings.theme]);

  return null;
}
