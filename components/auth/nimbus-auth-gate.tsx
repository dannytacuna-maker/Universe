"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { MagneticGetStarted } from "@/components/auth/magnetic-get-started";
import { NimbusCharacter } from "@/components/brand/nimbus-character";
import {
  motionDistance,
  motionDurations,
  motionEase,
  stagedEnterDelay,
} from "@/lib/design/motion";

import styles from "./nimbus-auth-gate.module.css";

type NimbusAuthGateProps = Readonly<{
  state: "forbidden" | "signed-out";
}>;

type AuthStep = "welcome" | "sign-in";
type SubmitPhase = "idle" | "loading" | "success";

export function NimbusAuthGate({ state }: NimbusAuthGateProps) {
  const isForbidden = state === "forbidden";
  const [step, setStep] = useState<AuthStep>(
    isForbidden ? "sign-in" : "welcome",
  );
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [width, setWidth] = useState(168);
  const [labelOpacity, setLabelOpacity] = useState(1);
  const [spinOpacity, setSpinOpacity] = useState(0);
  const [doneOpacity, setDoneOpacity] = useState(0);
  const [greenMix, setGreenMix] = useState(0);
  const [tickProgress, setTickProgress] = useState(0);
  const [spinRot, setSpinRot] = useState(0);
  const shouldReduceMotion = useReducedMotion() === true;
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const springsRef = useRef({
    W: { x: 168, v: 0, t: 168, k: 300, c: 22 },
    T: { x: 1, v: 0, t: 1, k: 400, c: 30 },
    P: { x: 0, v: 0, t: 0, k: 300, c: 28 },
    D: { x: 0, v: 0, t: 0, k: 220, c: 20 },
    G: { x: 0, v: 0, t: 0, k: 200, c: 30 },
    K: { x: 0, v: 0, t: 0, k: 120, c: 20 },
  });
  const phaseRef = useRef<SubmitPhase>("idle");
  const lastRef = useRef(performance.now());

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const reduce = shouldReduceMotion;
    const stepSpring = (
      s: { x: number; v: number; t: number; k: number; c: number },
      dt: number,
    ) => {
      const c = reduce ? 2 * Math.sqrt(s.k) : s.c;
      const a = -s.k * (s.x - s.t) - c * s.v;
      s.v += a * dt;
      s.x += s.v * dt;
    };

    const loop = (now: number) => {
      const dt = Math.min((now - lastRef.current) / 1000, 1 / 30);
      lastRef.current = now;
      const springs = springsRef.current;
      const sub = 4;
      for (let i = 0; i < sub; i++) {
        const slice = dt / sub;
        stepSpring(springs.W, slice);
        stepSpring(springs.T, slice);
        stepSpring(springs.P, slice);
        stepSpring(springs.D, slice);
        stepSpring(springs.G, slice);
        stepSpring(springs.K, slice);
      }
      if (phaseRef.current === "loading") {
        setSpinRot((rot) => (rot + dt * 360 * 1.4) % 360);
      }
      setWidth(springs.W.x);
      setLabelOpacity(Math.max(0, Math.min(1, springs.T.x)));
      setSpinOpacity(Math.max(0, Math.min(1, springs.P.x)));
      setDoneOpacity(Math.max(0, Math.min(1, springs.D.x)));
      setGreenMix(Math.max(0, Math.min(1, springs.G.x)));
      setTickProgress(Math.max(0, Math.min(1, springs.K.x)));
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      for (const timer of timersRef.current) window.clearTimeout(timer);
    };
  }, [shouldReduceMotion]);

  const clearTimers = () => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
  };

  const later = (ms: number, fn: () => void) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const goToSignIn = () => {
    if (step === "sign-in") return;
    setStep("sign-in");
  };

  const playSuccessThenRedirect = () => {
    const springs = springsRef.current;
    later(shouldReduceMotion ? 80 : 280, () => {
      setPhase("success");
      springs.P.t = 0;
      springs.W.t = 140;
      springs.G.t = 1;
      springs.D.t = 1;
      later(shouldReduceMotion ? 40 : 150, () => {
        springs.K.t = 1;
      });
      later(shouldReduceMotion ? 280 : 900, () => {
        window.location.assign("/");
      });
    });
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (phase !== "idle") return;
    setError(null);
    clearTimers();
    const springs = springsRef.current;
    setPhase("loading");
    springs.T.t = 0;
    springs.W.t = 56;
    springs.P.t = 1;
    springs.D.t = 0;
    springs.G.t = 0;
    springs.K.t = 0;

    try {
      const response = await fetch("/api/auth/login", {
        body: JSON.stringify({ login, password }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not sign in.";
        setError(message);
        setPhase("idle");
        springs.T.t = 1;
        springs.W.t = 168;
        springs.P.t = 0;
        return;
      }
      playSuccessThenRedirect();
    } catch {
      setError("Could not reach Nimbus.");
      setPhase("idle");
      springs.T.t = 1;
      springs.W.t = 168;
      springs.P.t = 0;
    }
  };

  const buttonStyle = {
    width: `${width.toFixed(2)}px`,
    background:
      greenMix > 0.01
        ? `color-mix(in srgb, #34d17a ${(greenMix * 100).toFixed(1)}%, #5b4dff)`
        : undefined,
  } as const;

  return (
    <section className={styles.gate} data-theme="dark">
      <div aria-hidden="true" className={styles.atmosphere} />

      <motion.div
        className={styles.stage}
        initial={
          shouldReduceMotion
            ? false
            : { opacity: 0, y: motionDistance.enterY }
        }
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: motionDurations.pageEnter,
          ease: motionEase.out,
        }}
      >
        <div className={styles.cardStack}>
          <div aria-hidden="true" className={styles.perch}>
            <NimbusCharacter
              alt=""
              height={132}
              variant={{ kind: "expression", name: "hello" }}
            />
          </div>

          <div aria-hidden="true" className={styles.grips}>
            <span className={styles.hand} data-side="left" />
            <span className={styles.hand} data-side="right" />
          </div>

          <div className={styles.card} data-step={step}>
            <header className={styles.brand}>
              <motion.img
                alt=""
                className={styles.appIcon}
                height={72}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                src="/brand/nimbus/icon/nimbus-appicon-close-1024.png"
                transition={{
                  delay: stagedEnterDelay(1),
                  duration: motionDurations.pageEnter,
                  ease: motionEase.out,
                }}
                width={72}
              />
              <motion.h1
                className={styles.wordmark}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  delay: stagedEnterDelay(1),
                  duration: motionDurations.pageEnter,
                  ease: motionEase.out,
                }}
              >
                Nimbus
              </motion.h1>
              <motion.p
                className={styles.lede}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  delay: stagedEnterDelay(2),
                  duration: motionDurations.pageEnter,
                  ease: motionEase.out,
                }}
              >
                {isForbidden
                  ? "This session expired. Sign in again to reopen your day."
                  : "Your life, in one place."}
              </motion.p>
              {!isForbidden ? (
                <>
                  <motion.p
                    className={styles.support}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      delay: stagedEnterDelay(3),
                      duration: motionDurations.pageEnter,
                      ease: motionEase.out,
                    }}
                  >
                    A calmer way to organize your schedule, studies, training,
                    and everything in between — personalized just for you. All
                    together, whenever you need it.
                  </motion.p>
                </>
              ) : null}
            </header>

            <motion.div
              animate={{ height: "auto" }}
              className={styles.panel}
              initial={false}
              layout={!shouldReduceMotion}
              transition={
                shouldReduceMotion
                  ? { duration: 0.01 }
                  : { layout: { duration: 0.42, ease: motionEase.out } }
              }
            >
              <AnimatePresence mode="wait" initial={false}>
                {step === "welcome" ? (
                  <motion.div
                    key="welcome"
                    className={styles.welcome}
                    initial={
                      shouldReduceMotion ? false : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scaleY: 0.92, y: -6 }
                    }
                    transition={{
                      duration: motionDurations.pageEnter,
                      ease: motionEase.out,
                    }}
                  >
                    <MagneticGetStarted
                      onClick={goToSignIn}
                      reducedMotion={shouldReduceMotion}
                    />
                  </motion.div>
                ) : (
                  <motion.form
                    key="sign-in"
                    className={styles.form}
                    initial={
                      shouldReduceMotion
                        ? false
                        : { opacity: 0, y: 16, scaleY: 0.96 }
                    }
                    animate={{ opacity: 1, y: 0, scaleY: 1 }}
                    exit={{ opacity: 0 }}
                    onSubmit={onSubmit}
                    style={{ transformOrigin: "top center" }}
                    transition={{
                      duration: 0.42,
                      ease: motionEase.out,
                    }}
                  >
                    <label className={styles.field}>
                      <span>Username or email</span>
                      <input
                        autoComplete="username"
                        autoFocus
                        disabled={phase !== "idle"}
                        name="login"
                        onChange={(event) => setLogin(event.target.value)}
                        placeholder=" "
                        required
                        type="text"
                        value={login}
                      />
                    </label>
                    <label className={styles.field}>
                      <span>Password</span>
                      <input
                        autoComplete="current-password"
                        disabled={phase !== "idle"}
                        name="password"
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        type="password"
                        value={password}
                      />
                    </label>
                    {error ? (
                      <p className={styles.error} role="alert">
                        {error}
                      </p>
                    ) : null}
                    <div className={styles.submitRow}>
                      <button
                        aria-label={
                          phase === "success"
                            ? "Signed in"
                            : phase === "loading"
                              ? "Signing in"
                              : undefined
                        }
                        className={styles.successButton}
                        data-phase={phase}
                        disabled={phase !== "idle"}
                        style={buttonStyle}
                        type="submit"
                      >
                        <span
                          className={styles.submitLabel}
                          style={{
                            opacity: labelOpacity,
                            transform: `translateY(${((1 - labelOpacity) * 14).toFixed(2)}px)`,
                          }}
                        >
                          Sign in
                        </span>
                        <span
                          aria-hidden="true"
                          className={styles.submitSpin}
                          style={{
                            opacity: spinOpacity,
                            transform: `rotate(${spinRot.toFixed(1)}deg) scale(${(0.6 + 0.4 * spinOpacity).toFixed(3)})`,
                          }}
                        />
                        <span
                          className={styles.submitDone}
                          style={{
                            opacity: doneOpacity,
                            transform: `translateY(${((1 - doneOpacity) * 12).toFixed(2)}px)`,
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="M5 12.5l4.5 4.5L19 7.5"
                              style={{
                                strokeDasharray: 22,
                                strokeDashoffset: 22 * (1 - tickProgress),
                              }}
                            />
                          </svg>
                          <b>Welcome</b>
                        </span>
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </motion.div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
