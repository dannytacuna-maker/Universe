export const nimbusExpressions = [
  "hello",
  "happy",
  "sleeping",
  "focused",
  "thinking",
  "surprised",
] as const;

export const nimbusActions = [
  "celebrating",
  "thinking",
  "working",
  "relaxing",
] as const;

export type NimbusExpression = (typeof nimbusExpressions)[number];
export type NimbusAction = (typeof nimbusActions)[number];
export type NimbusCharacterPose = "front" | "hero";
export type NimbusCharacterSize = 256 | 512;

export type NimbusCharacterVariant =
  | Readonly<{ kind: "expression"; name: NimbusExpression }>
  | Readonly<{ kind: "action"; name: NimbusAction }>
  | Readonly<{ kind: "pose"; name: NimbusCharacterPose }>;

type CharacterSrcOptions = Readonly<{
  shadow?: boolean;
  size?: NimbusCharacterSize;
  variant: NimbusCharacterVariant;
}>;

/**
 * Prefer `shadow: false` in UI. Floor cues belong in CSS
 * (`NimbusCharacter` `shadow` prop) so theme changes never swap crops.
 * Shadow PNGs remain on disk for brand exports only.
 */
export function nimbusCharacterSrc({
  shadow = false,
  size = 512,
  variant,
}: CharacterSrcOptions) {
  const shadowPart = shadow ? "-shadow" : "";

  switch (variant.kind) {
    case "expression":
      return `/brand/nimbus/character/expressions/nimbus-${variant.name}${shadowPart}-${size}.png`;
    case "action":
      return `/brand/nimbus/character/actions/nimbus-action-${variant.name}${shadowPart}-${size}.png`;
    case "pose":
      if (variant.name === "hero") {
        return `/brand/nimbus/character/hero/nimbus-hero${shadowPart}-${size}.png`;
      }
      return `/brand/nimbus/character/poses/nimbus-pose-front${shadowPart}-${size}.png`;
    default: {
      const exhaustive: never = variant;
      return exhaustive;
    }
  }
}
