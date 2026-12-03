"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  getTrainingPreferences,
  subscribeTrainingPreferences,
  updateTrainingPreferences,
  type TrainingPreferences,
} from "@/lib/training-preferences";

export function useTrainingPreferences() {
  const preferences = useSyncExternalStore(
    subscribeTrainingPreferences,
    getTrainingPreferences,
    getTrainingPreferences,
  );

  const updatePreferences = useCallback(
    (patch: Partial<TrainingPreferences>) => updateTrainingPreferences(patch),
    [],
  );

  return { preferences, updatePreferences };
}
