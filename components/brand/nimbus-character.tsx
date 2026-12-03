"use client";

import { useEffect, useRef, useState } from "react";

import {
  nimbusCharacterSrc,
  type NimbusCharacterSize,
  type NimbusCharacterVariant,
} from "@/lib/nimbus-character";

import styles from "./nimbus-character.module.css";

/**
 * White-eye bounds for the front-facing hello/happy/focused PNGs
 * (512 kit renders). Percent of the square frame — calibrated from
 * bright pixels in nimbus-hello-512.png.
 */
const EYE_LAYOUT = {
  left: { cx: 48.39, cy: 51.7, w: 7.03, h: 9.38 },
  right: { cx: 62.55, cy: 51.83, w: 6.64, h: 10.35 },
} as const;

/** Max pupil travel as a fraction of each eye's half-size. */
const PUPIL_TRAVEL = 0.64;
const PUPIL_SCALE = 0.4;
/** Pointer distance (in eye radii) that reaches full look. */
const GAZE_RANGE = 2.8;

type NimbusCharacterProps = Readonly<{
  alt?: string;
  className?: string;
  /**
   * Soft floor cue for light surfaces. Never swaps the PNG — CSS only —
   * so theme changes cannot shift layout or optical center.
   */
  shadow?: boolean;
  size?: NimbusCharacterSize;
  /** Display height in CSS pixels. */
  height?: number;
  variant: NimbusCharacterVariant;
  /** Overlay pupils that track the pointer (blank-eye expressions only). */
  followPointer?: boolean;
  /** Light hover/press feedback when followPointer is on. */
  interactive?: boolean;
}>;

function supportsEyeFollow(variant: NimbusCharacterVariant) {
  if (variant.kind === "expression") {
    return (
      variant.name === "hello" ||
      variant.name === "happy" ||
      variant.name === "focused"
    );
  }
  if (variant.kind === "pose") {
    return variant.name === "front";
  }
  return false;
}

export function NimbusCharacter({
  alt = "",
  className,
  height = 96,
  shadow = false,
  size = 512,
  variant,
  followPointer = false,
  interactive = false,
}: NimbusCharacterProps) {
  // Always load the non-shadow asset; floor cue is CSS-only.
  const src = nimbusCharacterSrc({ shadow: false, size, variant });
  const frameRef = useRef<HTMLSpanElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const [lookTick, setLookTick] = useState(0);
  const [pressed, setPressed] = useState(false);
  const eyeFollow = followPointer && supportsEyeFollow(variant);

  useEffect(() => {
    if (!eyeFollow) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) return;

    let frame = 0;
    let pending = false;

    const apply = () => {
      pending = false;
      setLookTick((tick) => tick + 1);
    };

    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (pending) return;
      pending = true;
      frame = window.requestAnimationFrame(apply);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.cancelAnimationFrame(frame);
    };
  }, [eyeFollow]);

  const pupilStyle = (side: "left" | "right") => {
    const eye = EYE_LAYOUT[side];
    const pupilW = eye.w * PUPIL_SCALE;
    const pupilH = eye.h * PUPIL_SCALE;
    const el = frameRef.current;
    const pointer = pointerRef.current;
    // lookTick keeps this style fresh while pointerRef updates off-render.
    void lookTick;

    const base = {
      left: `${eye.cx - pupilW / 2}%`,
      top: `${eye.cy - pupilH / 2}%`,
      width: `${pupilW}%`,
      height: `${pupilH}%`,
      transform: "translate3d(0, 0, 0)",
    };

    if (!el || !pointer) return base;

    const rect = el.getBoundingClientRect();
    const eyeCx = rect.left + (eye.cx / 100) * rect.width;
    const eyeCy = rect.top + (eye.cy / 100) * rect.height;
    const halfEyeX = Math.max(4, (eye.w / 100) * rect.width * 0.5);
    const halfEyeY = Math.max(4, (eye.h / 100) * rect.height * 0.5);
    let dx = (pointer.x - eyeCx) / (halfEyeX * GAZE_RANGE);
    let dy = (pointer.y - eyeCy) / (halfEyeY * GAZE_RANGE);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    // Soften near-center motion so small pointer shifts still register.
    const gain = 0.55 + 0.45 * Math.min(1, len);
    const oxPct = dx * gain * eye.w * 0.5 * PUPIL_TRAVEL;
    const oyPct = dy * gain * eye.h * 0.5 * PUPIL_TRAVEL;
    const oxPx = (oxPct / 100) * rect.width;
    const oyPx = (oyPct / 100) * rect.height;

    return {
      ...base,
      transform: `translate3d(${oxPx}px, ${oyPx}px, 0)`,
    };
  };

  return (
    <span
      ref={frameRef}
      className={`${styles.frame}${className ? ` ${className}` : ""}${
        interactive && eyeFollow ? ` ${styles.interactive}` : ""
      }`}
      data-pressed={pressed ? "true" : undefined}
      data-shadow={shadow ? "true" : undefined}
      onPointerDown={
        interactive && eyeFollow
          ? () => {
              setPressed(true);
            }
          : undefined
      }
      onPointerUp={
        interactive && eyeFollow
          ? () => {
              setPressed(false);
            }
          : undefined
      }
      onPointerLeave={
        interactive && eyeFollow
          ? () => {
              setPressed(false);
            }
          : undefined
      }
      style={{ height, width: height }}
    >
      <img
        alt={alt}
        className={styles.character}
        decoding="async"
        draggable={false}
        height={height}
        src={src}
        width={height}
      />
      {eyeFollow ? (
        <>
          <span
            aria-hidden="true"
            className={styles.pupil}
            style={pupilStyle("left")}
          />
          <span
            aria-hidden="true"
            className={styles.pupil}
            style={pupilStyle("right")}
          />
        </>
      ) : null}
    </span>
  );
}
