"use client";

import { useEffect, useRef } from "react";

import styles from "./magnetic-get-started.module.css";

type Spring = {
  x: number;
  v: number;
  t: number;
  k: number;
  c: number;
};

function createSpring(x: number, k: number, c: number): Spring {
  return { x, v: 0, t: x, k, c };
}

function stepSpring(spring: Spring, dt: number) {
  const a = -spring.k * (spring.x - spring.t) - spring.c * spring.v;
  spring.v += a * dt;
  spring.x += spring.v * dt;
}

type MagneticGetStartedProps = Readonly<{
  onClick: () => void;
  reducedMotion?: boolean;
}>;

const PULL_RADIUS = 130;

export function MagneticGetStarted({
  onClick,
  reducedMotion = false,
}: MagneticGetStartedProps) {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const field = fieldRef.current;
    const button = buttonRef.current;
    const label = labelRef.current;
    if (!field || !button || !label) return;

    if (reducedMotion) {
      button.style.transform = "";
      label.style.transform = "";
      return;
    }

    const bx = createSpring(0, 170, 13);
    const by = createSpring(0, 170, 13);
    const lx = createSpring(0, 220, 15);
    const ly = createSpring(0, 220, 15);
    const sc = createSpring(1, 400, 18);

    let pointerX: number | null = null;
    let pointerY: number | null = null;
    let frame = 0;
    let last = performance.now();
    let running = true;

    const onMove = (event: PointerEvent) => {
      const rect = field.getBoundingClientRect();
      pointerX = event.clientX - rect.left;
      pointerY = event.clientY - rect.top;
    };

    const onLeave = () => {
      pointerX = null;
      pointerY = null;
    };

    const onDown = () => {
      sc.t = 0.94;
    };

    const onUp = () => {
      sc.t = 1;
      sc.v = 3;
    };

    const tick = (now: number) => {
      if (!running) return;
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;

      const width = field.clientWidth;
      const height = field.clientHeight;
      const cx = width / 2;
      const cy = height / 2;

      if (pointerX === null || pointerY === null) {
        bx.t = 0;
        by.t = 0;
        lx.t = 0;
        ly.t = 0;
        if (sc.t >= 1) sc.t = 1;
      } else {
        const dx = pointerX - cx;
        const dy = pointerY - cy;
        const distance = Math.hypot(dx, dy);
        const pull = distance < PULL_RADIUS ? 1 - (distance / PULL_RADIUS) * 0.35 : 0;
        bx.t = dx * 0.32 * pull;
        by.t = dy * 0.38 * pull;
        lx.t = dx * 0.14 * pull;
        ly.t = dy * 0.18 * pull;
        if (sc.t >= 1) sc.t = 1 + 0.06 * pull;
      }

      for (let i = 0; i < 4; i += 1) {
        const sub = dt / 4;
        stepSpring(bx, sub);
        stepSpring(by, sub);
        stepSpring(lx, sub);
        stepSpring(ly, sub);
        stepSpring(sc, sub);
      }

      button.style.transform = `translate(${bx.x.toFixed(2)}px, ${by.x.toFixed(2)}px) scale(${sc.x.toFixed(4)})`;
      label.style.transform = `translate(${lx.x.toFixed(2)}px, ${ly.x.toFixed(2)}px)`;
      frame = window.requestAnimationFrame(tick);
    };

    field.addEventListener("pointermove", onMove);
    field.addEventListener("pointerleave", onLeave);
    button.addEventListener("pointerdown", onDown);
    button.addEventListener("pointerup", onUp);
    button.addEventListener("pointercancel", onUp);
    frame = window.requestAnimationFrame(tick);

    return () => {
      running = false;
      window.cancelAnimationFrame(frame);
      field.removeEventListener("pointermove", onMove);
      field.removeEventListener("pointerleave", onLeave);
      button.removeEventListener("pointerdown", onDown);
      button.removeEventListener("pointerup", onUp);
      button.removeEventListener("pointercancel", onUp);
    };
  }, [reducedMotion]);

  return (
    <div className={styles.field} ref={fieldRef}>
      <button className={styles.mag} onClick={onClick} ref={buttonRef} type="button">
        <span className={styles.lbl} ref={labelRef}>
          Get started
          <i aria-hidden="true" className={styles.arr} />
        </span>
      </button>
    </div>
  );
}
