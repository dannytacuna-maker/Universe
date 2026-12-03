import type { NimbusCharacterVariant } from "@/lib/nimbus-character";

export type NimbusAssistantMood =
  | "idle"
  | "listening"
  | "thinking"
  | "working"
  | "focused"
  | "celebrating"
  | "happy"
  | "surprised";

const moodVariants: Record<NimbusAssistantMood, NimbusCharacterVariant> = {
  celebrating: { kind: "action", name: "celebrating" },
  focused: { kind: "expression", name: "focused" },
  happy: { kind: "expression", name: "happy" },
  idle: { kind: "action", name: "relaxing" },
  listening: { kind: "expression", name: "hello" },
  surprised: { kind: "expression", name: "surprised" },
  thinking: { kind: "action", name: "thinking" },
  working: { kind: "action", name: "working" },
};

export function nimbusMoodVariant(
  mood: NimbusAssistantMood,
): NimbusCharacterVariant {
  return moodVariants[mood];
}

export function resolveNimbusAssistantMood(input: {
  busy: boolean;
  draftingTool: boolean;
  flash: NimbusAssistantMood | null;
  hasConversation: boolean;
  showIntro: boolean;
}): NimbusAssistantMood {
  if (input.flash) return input.flash;
  if (input.draftingTool) return "working";
  if (input.busy) return "thinking";
  if (input.showIntro) return "idle";
  if (!input.hasConversation) return "idle";
  return "happy";
}
