"use client";

import styles from "./dat-brand-mark.module.css";
import { useNimbusSettings } from "./use-nimbus-settings";

type DatBrandMarkProps = Readonly<{
  collapsed: boolean;
  instant?: boolean;
  onHome: () => void;
}>;

/**
 * StatSnap pattern: the mark always stays. Only the wordmark fades.
 * A 3px nudge centres the mark on the collapsed 62px rail (same axis as nav icons).
 */
export function DatBrandMark({
  collapsed,
  instant = false,
  onHome,
}: DatBrandMarkProps) {
  const settings = useNimbusSettings();
  const isLight = settings.theme === "light";

  return (
    <a
      aria-label="Nimbus home"
      className={styles.root}
      data-collapsed={collapsed ? "true" : undefined}
      data-instant={instant ? "true" : undefined}
      href="/"
      onClick={(event) => {
        event.preventDefault();
        onHome();
      }}
    >
      <span aria-hidden="true" className={styles.glyphFrame}>
        <img
          alt=""
          className={styles.glyph}
          data-active={isLight ? "true" : "false"}
          height={26}
          src="/brand/nimbus/nimbus-mark-primary.svg"
          width={26}
        />
        <img
          alt=""
          className={styles.glyph}
          data-active={isLight ? "false" : "true"}
          height={26}
          src="/brand/nimbus/nimbus-mark-white.svg"
          width={26}
        />
        <span className={styles.glyphNimbus} />
      </span>
      <span
        aria-hidden={collapsed ? true : undefined}
        className={styles.wordmark}
      >
        Nimbus
      </span>
    </a>
  );
}
