"use client";

import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";

import { MagneticGetStarted } from "@/components/auth/magnetic-get-started";
import gateStyles from "@/components/auth/nimbus-auth-gate.module.css";
import { NimbusCharacter } from "@/components/brand/nimbus-character";

import styles from "./promo.module.css";

export function PromoStartCard() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();

  return (
    <div className={styles.startGate}>
      <div className={gateStyles.cardStack}>
        <div aria-hidden="true" className={gateStyles.perch}>
          <NimbusCharacter
            alt=""
            height={132}
            variant={{ kind: "expression", name: "hello" }}
          />
        </div>

        <div aria-hidden="true" className={gateStyles.grips}>
          <span className={gateStyles.hand} data-side="left" />
          <span className={gateStyles.hand} data-side="right" />
        </div>

        <div className={gateStyles.card} data-step="welcome">
          <header className={gateStyles.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              className={gateStyles.appIcon}
              height={72}
              src="/brand/nimbus/icon/nimbus-appicon-close-1024.png"
              width={72}
            />
            <h3 className={gateStyles.wordmark}>Nimbus</h3>
            <p className={gateStyles.lede}>Your life, in one place.</p>
            <p className={gateStyles.support}>
              A calmer way to organize your schedule, studies, training, and
              everything in between — personalized just for you. All together,
              whenever you need it.
            </p>
          </header>

          <div className={gateStyles.panel}>
            <div className={gateStyles.welcome}>
              <MagneticGetStarted
                onClick={() => router.push("/")}
                reducedMotion={Boolean(reduceMotion)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
