"use client";

import type { ReactNode } from "react";

import { NimbusCharacter } from "@/components/brand/nimbus-character";
import type { NimbusCharacterVariant } from "@/lib/nimbus-character";

import styles from "./nimbus-empty-state.module.css";

type NimbusEmptyStateProps = Readonly<{
  action?: ReactNode;
  body: string;
  title: string;
  variant?: NimbusCharacterVariant;
}>;

export function NimbusEmptyState({
  action,
  body,
  title,
  variant = { kind: "expression", name: "sleeping" },
}: NimbusEmptyStateProps) {
  return (
    <div className={styles.empty}>
      <NimbusCharacter
        height={112}
        shadow
        variant={variant}
      />
      <div className={styles.copy}>
        <h3>{title}</h3>
        <p>{body}</p>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
    </div>
  );
}
