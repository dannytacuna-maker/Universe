"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";

import styles from "./promo.module.css";

export type FaqItem = {
  q: string;
  a: string;
};

export function PromoFaq({ items }: { items: readonly FaqItem[] }) {
  const [open, setOpen] = useState<string | null>(items[0]?.q ?? null);
  const reduceMotion = useReducedMotion();

  return (
    <div className={styles.faqList}>
      {items.map((item) => {
        const isOpen = open === item.q;
        return (
          <div
            className={styles.faqItem}
            data-open={isOpen ? "true" : undefined}
            key={item.q}
          >
            <button
              aria-expanded={isOpen}
              className={styles.faqTrigger}
              onClick={() => setOpen(isOpen ? null : item.q)}
              type="button"
            >
              <span>{item.q}</span>
              <span aria-hidden="true" className={styles.faqMark}>
                {isOpen ? "–" : "+"}
              </span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen ? (
                <motion.div
                  animate={{ height: "auto", opacity: 1 }}
                  className={styles.faqAnswer}
                  exit={
                    reduceMotion
                      ? { opacity: 0 }
                      : { height: 0, opacity: 0 }
                  }
                  initial={
                    reduceMotion
                      ? { opacity: 1 }
                      : { height: 0, opacity: 0 }
                  }
                  key={item.q}
                  transition={
                    reduceMotion
                      ? { duration: 0.01 }
                      : { duration: 0.36, ease: [0.32, 0.72, 0, 1] }
                  }
                >
                  <p>{item.a}</p>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
