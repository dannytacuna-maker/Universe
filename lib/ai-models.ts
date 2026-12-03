export const nimbusAiModels = {
  // Prefer models that actually succeed on free-tier Gateway (verified via usage).
  // glyph-cluster / flint were timing out or routing poorly (~13s+ / RestrictedModelsError).
  // nvidia/nemotron-3.5-lightning-free: ~0.5s avg on this project, tool-use + free.
  primary: "nvidia/nemotron-3.5-lightning-free",
  fallback: "reflection/beam-free",
  // Vision + tool-use for schedule screenshots / photo import.
  vision: "inclusionai/ling-3.0-flash-vl",
  visionFallback: "alibaba/qwen3.5-flash",
} as const;
