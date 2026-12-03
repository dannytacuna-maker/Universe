"use client";

import { ThinkingOrb } from "thinking-orbs";
import { useEffect, useState } from "react";

import { NimbusCharacter } from "@/components/brand/nimbus-character";
import {
  NIMBUS_BOT_AVATAR_COLOR,
  readNimbusBrandHex,
} from "@/lib/nimbus-bot-avatar";
import {
  nimbusMoodVariant,
  type NimbusAssistantMood,
} from "@/lib/nimbus-assistant-mood";

import styles from "./nimbus-presence-avatar.module.css";

type NimbusPresenceAvatarProps = Readonly<{
  /**
   * Admin craft extras (thinking orb on long waits).
   * Face always uses the brand PNG character — not a third-party bot body.
   */
  craftPresence?: boolean;
  height?: number;
  mood: NimbusAssistantMood;
  /** Show thinking-orb under the face when busy for ≥2s (admin only). */
  showThinkingOrbs?: boolean;
  shadow?: boolean;
}>;

export function NimbusPresenceAvatar({
  craftPresence = false,
  height = 36,
  mood,
  showThinkingOrbs = false,
  shadow = false,
}: NimbusPresenceAvatarProps) {
  const [brandColor, setBrandColor] = useState(NIMBUS_BOT_AVATAR_COLOR);
  const [orbsVisible, setOrbsVisible] = useState(false);
  const moodVariant = nimbusMoodVariant(mood);

  useEffect(() => {
    setBrandColor(readNimbusBrandHex());
  }, []);

  useEffect(() => {
    if (!craftPresence || !showThinkingOrbs) {
      setOrbsVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setOrbsVisible(true), 2_000);
    return () => window.clearTimeout(timer);
  }, [craftPresence, showThinkingOrbs]);

  return (
    <div className={styles.root} style={{ width: height, height }}>
      <NimbusCharacter
        followPointer={height >= 64}
        height={height}
        shadow={shadow}
        variant={moodVariant}
      />
      {orbsVisible ? (
        <div className={styles.orbs} aria-hidden>
          <ThinkingOrb
            color={brandColor}
            size={height >= 64 ? 32 : 20}
            state="composing"
            theme="auto"
          />
        </div>
      ) : null}
    </div>
  );
}
