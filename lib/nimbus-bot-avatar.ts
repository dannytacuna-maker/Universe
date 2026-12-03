import type { BotAvatarState } from "bot-avatars";

import type { NimbusAssistantMood } from "@/lib/nimbus-assistant-mood";

/** Libraries.dev bot-avatars body — cloud reads as Nimbus. */
export const NIMBUS_BOT_AVATAR_TYPE = "cloud" as const;

/** Brand purple fallback when CSS --brand is not a hex. */
export const NIMBUS_BOT_AVATAR_COLOR = "#8b7cff";

/**
 * Map Nimbus assistant moods onto bot-avatars' three states.
 * Idle dozes; active work hops; calm chat idles looking around.
 */
export function nimbusMoodToBotAvatarState(
  mood: NimbusAssistantMood,
): BotAvatarState {
  switch (mood) {
    case "idle":
      return "sleeping";
    case "happy":
      return "default";
    case "listening":
    case "thinking":
    case "working":
    case "focused":
    case "celebrating":
    case "surprised":
      return "working";
    default: {
      const exhaustive: never = mood;
      return exhaustive;
    }
  }
}

export function readNimbusBrandHex(
  fallback: string = NIMBUS_BOT_AVATAR_COLOR,
): string {
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--brand")
    .trim();
  return raw.startsWith("#") ? raw : fallback;
}
