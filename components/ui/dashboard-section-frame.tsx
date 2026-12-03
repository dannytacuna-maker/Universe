"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import {
  pageTransitionVariants,
  reducedPageTransitionVariants,
} from "@/lib/design/motion";

import styles from "./dashboard-section-frame.module.css";

type DashboardSectionFrameProps = Readonly<{
  children: ReactNode;
  sectionKey: string;
}>;

export function DashboardSectionFrame({
  children,
  sectionKey,
}: DashboardSectionFrameProps) {
  const shouldReduceMotion = useReducedMotion() === true;
  const variants = shouldReduceMotion
    ? reducedPageTransitionVariants
    : pageTransitionVariants;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        animate="animate"
        className={styles.frame}
        exit="exit"
        initial="initial"
        key={sectionKey}
        variants={variants}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
