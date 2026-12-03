/** Tiny spring + sim-time helpers for Nimbus chat motion. */

export type ChatSpring = {
  c: number;
  k: number;
  t: number;
  v: number;
  x: number;
};

export function createChatSpring(
  x: number,
  k = 400,
  c = 30,
): ChatSpring {
  return { c, k, t: x, v: 0, x };
}

export function tuneChatSpring(
  spring: ChatSpring,
  k: number,
  c: number,
  reduceMotion: boolean,
) {
  spring.k = k;
  spring.c = reduceMotion ? 2 * Math.sqrt(k) : c;
}

export function stepChatSpring(spring: ChatSpring, dt: number) {
  const acceleration =
    -spring.k * (spring.x - spring.t) - spring.c * spring.v;
  spring.v += acceleration * dt;
  spring.x += spring.v * dt;
}

export function clampChat(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function splitChatWords(text: string) {
  if (!text) return [] as string[];
  // Keep words and whitespace as separate tokens so word spans stay
  // inline-block without swallowing the spaces that drive wrapping.
  return text.split(/(\s+)/).filter((token) => token.length > 0);
}

/** Strip markdown the model sometimes still emits so the bubble stays clean. */
export function sanitizeAssistantChatText(raw: string) {
  const lines = raw.split("\n").map((line) => {
    const trimmed = line.trim();
    if (/^[-|:]+$/.test(trimmed.replace(/\s/g, ""))) return null;
    if (trimmed.includes("|")) {
      return trimmed
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(" · ");
    }
    return line
      .replace(/^#{1,6}\s+/u, "")
      .replace(/\*\*([^*]+)\*\*/gu, "$1")
      .replace(/__([^_]+)__/gu, "$1")
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/gu, "$1$2")
      .replace(/`([^`]+)`/gu, "$1")
      .replace(/^[-*•]\s+/u, "• ");
  });

  return lines
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}
