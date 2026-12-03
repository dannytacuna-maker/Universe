"use client";

import { motion, useReducedMotion } from "framer-motion";

import type { NimbusRailMode } from "@/lib/nimbus-assistant";

import { NimbusAssistant } from "./nimbus-assistant";
import {
  NimbusInbox,
  type NimbusInboxPulse,
} from "./nimbus-inbox";
import styles from "./nimbus-rail-column.module.css";

const OPEN_WIDTH = 320;
const CLOSED_WIDTH = 0;
const collapseSpring = {
  type: "spring" as const,
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

type NimbusRailColumnProps = Readonly<{
  /** Admin craft: thinking orbs in the Nimbus rail (brand PNG face). */
  craftPresence?: boolean;
  mode: NimbusRailMode;
  nimbusEnabled?: boolean;
  onClose: () => void;
  ownerId: string;
  pulse: NimbusInboxPulse;
}>;

export function NimbusRailColumn({
  craftPresence = false,
  mode,
  nimbusEnabled = false,
  onClose,
  ownerId,
  pulse,
}: NimbusRailColumnProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const closed = mode === "closed";
  const showFocus = mode === "focus" || (mode === "nimbus" && !nimbusEnabled);
  const showNimbus = nimbusEnabled && mode === "nimbus";
  const panelTransition = shouldReduceMotion
    ? { duration: 0.01 }
    : { duration: 0.22, ease: [0.32, 0.72, 0, 1] as const };

  return (
    <motion.aside
      animate={{ width: closed ? CLOSED_WIDTH : OPEN_WIDTH }}
      aria-hidden={closed ? true : undefined}
      aria-label="Right rail"
      className={styles.column}
      data-closed={closed ? "true" : undefined}
      initial={false}
      transition={shouldReduceMotion ? { duration: 0.01 } : collapseSpring}
    >
      <div className={styles.shell}>
        <div className={styles.body}>
          <motion.div
            animate={{
              opacity: showFocus ? 1 : 0,
              x: showFocus ? 0 : shouldReduceMotion ? 0 : -10,
            }}
            aria-hidden={!showFocus}
            className={styles.panelLayer}
            initial={false}
            style={{
              pointerEvents: showFocus ? "auto" : "none",
              visibility: showFocus ? "visible" : "hidden",
            }}
            transition={panelTransition}
          >
            <NimbusInbox
              collapsed={false}
              embedded
              onToggle={onClose}
              pulse={pulse}
            />
          </motion.div>
          {nimbusEnabled ? (
            <motion.div
              animate={{
                opacity: showNimbus ? 1 : 0,
                x: showNimbus ? 0 : shouldReduceMotion ? 0 : 10,
              }}
              aria-hidden={!showNimbus}
              className={styles.panelLayer}
              initial={false}
              style={{
                pointerEvents: showNimbus ? "auto" : "none",
                visibility: showNimbus ? "visible" : "hidden",
              }}
              transition={panelTransition}
            >
              <NimbusAssistant
                craftPresence={craftPresence}
                onClose={onClose}
                ownerId={ownerId}
              />
            </motion.div>
          ) : null}
        </div>
      </div>
    </motion.aside>
  );
}
