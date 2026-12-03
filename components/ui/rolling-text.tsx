"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

import { motionDurations, motionEase } from "@/lib/design/motion";

import styles from "./rolling-text.module.css";

type RollingTextProps = Readonly<{
  as?: "h1" | "h2" | "h3" | "span" | "p";
  className?: string;
  id?: string;
  text: string;
}>;

/**
 * Full-title vertical swap. Per-letter morphs repeatedly garbled variable-width
 * titles (University → Logistics & Distribution), so this rolls the whole string.
 */
export function RollingText({
  as: Tag = "span",
  className,
  id,
  text,
}: RollingTextProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const [displayText, setDisplayText] = useState(text);

  useEffect(() => {
    setDisplayText(text);
  }, [text]);

  if (shouldReduceMotion) {
    return (
      <Tag className={className} id={id}>
        {text}
      </Tag>
    );
  }

  return (
    <Tag
      aria-label={displayText}
      className={`${styles.root} ${className ?? ""}`.trim()}
      id={id}
    >
      <span className={styles.viewport}>
        <AnimatePresence initial={false} mode="wait">
          <motion.span
            animate={{ opacity: 1, y: 0 }}
            className={styles.line}
            exit={{ opacity: 0, y: "-0.55em" }}
            initial={{ opacity: 0, y: "0.55em" }}
            key={displayText}
            transition={{
              duration: motionDurations.expand,
              ease: motionEase.out,
            }}
          >
            {displayText}
          </motion.span>
        </AnimatePresence>
      </span>
    </Tag>
  );
}
