"use client";

import Image from "next/image";
import { useState } from "react";

import styles from "./promo.module.css";

export type FeatureInsight = {
  label: string;
  detail: string;
  shot?: 0 | 1;
};

export type FeatureItem = {
  id: string;
  title: string;
  lead: string;
  body?: string;
  /** Quiet line under a spotlight shot (preferred over body for that layout). */
  caption?: string;
  insights: FeatureInsight[];
  images: ReadonlyArray<{ src: string; alt: string; label?: string }>;
  character: string | null;
  characterSide?: "left" | "right";
  layout: "stack" | "duo" | "spotlight";
};

function MockFrame({
  alt,
  src,
  label,
  priority = false,
  active = false,
}: {
  alt: string;
  src: string;
  label?: string;
  priority?: boolean;
  active?: boolean;
}) {
  return (
    <figure className={styles.mockShot}>
      {label ? (
        <figcaption className={styles.mockLabel}>{label}</figcaption>
      ) : null}
      <div
        className={styles.mockFrame}
        data-active={active ? "true" : undefined}
      >
        <div aria-hidden="true" className={styles.mockChrome}>
          <span />
          <span />
          <span />
          <p>Nimbus</p>
        </div>
        <div className={styles.mockBody}>
          <Image
            alt={alt}
            className={styles.mockImage}
            height={1100}
            priority={priority}
            src={src}
            width={1760}
          />
        </div>
      </div>
    </figure>
  );
}

function InsightRail({
  insights,
  active,
  onActive,
}: {
  insights: FeatureInsight[];
  active: number;
  onActive: (index: number) => void;
}) {
  return (
    <ul className={styles.insightRail} role="list">
      {insights.map((insight, index) => {
        const isActive = index === active;
        return (
          <li key={insight.label}>
            <button
              aria-pressed={isActive}
              className={styles.insightBtn}
              data-active={isActive ? "true" : undefined}
              onClick={() => onActive(index)}
              onFocus={() => onActive(index)}
              onMouseEnter={() => onActive(index)}
              type="button"
            >
              <span className={styles.insightIndex}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className={styles.insightText}>
                <strong>{insight.label}</strong>
                <span
                  className={styles.insightDetail}
                  data-open={isActive ? "true" : undefined}
                >
                  <span>{insight.detail}</span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function FeatureShowcase({ feature }: { feature: FeatureItem }) {
  const [active, setActive] = useState(0);
  const primary = feature.images[0];
  const secondary = feature.images[1];
  const activeShot =
    feature.insights[active]?.shot ??
    (secondary && active >= Math.ceil(feature.insights.length / 2) ? 1 : 0);

  if (!primary) {
    return null;
  }

  const characterSide = feature.characterSide ?? "right";
  const layout = feature.layout;

  const character = feature.character ? (
    <div
      aria-hidden="true"
      className={styles.featureCharacterWrap}
      data-layout={layout === "spotlight" ? "stack" : layout}
      data-side={characterSide}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        className={styles.featureCharacter}
        height={512}
        src={feature.character}
        width={512}
      />
    </div>
  ) : null;

  if (layout === "spotlight") {
    const quietLine = feature.caption ?? feature.body;
    return (
      <article
        className={styles.featureCard}
        data-layout="spotlight"
        id={feature.id}
      >
        <div className={styles.spotlightStage}>
          <div className={styles.spotlightMock}>
            <div className={styles.spotlightWindow}>
              <MockFrame
                active
                alt={primary.alt}
                priority
                src={primary.src}
              />
            </div>
          </div>
          <div className={styles.spotlightCopy}>
            {feature.character ? (
              <div
                aria-hidden="true"
                className={styles.spotlightCharacter}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt=""
                  height={512}
                  src={feature.character}
                  width={512}
                />
              </div>
            ) : null}
            <h2>{feature.title}</h2>
            <p className={styles.featureLead}>{feature.lead}</p>
            {quietLine ? (
              <p className={styles.spotlightCaption}>{quietLine}</p>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

  if (layout === "duo" && secondary) {
    return (
      <article
        className={styles.featureCard}
        data-layout="duo"
        id={feature.id}
      >
        <div className={styles.featureRail}>
          <div className={styles.featureCopy} data-accent="true">
            {character}
            <h2>{feature.title}</h2>
            <p className={styles.featureLead}>{feature.lead}</p>
            {feature.body ? (
              <p className={styles.featureBody}>{feature.body}</p>
            ) : null}
            <InsightRail
              active={active}
              insights={[...feature.insights]}
              onActive={setActive}
            />
          </div>
        </div>
        <div className={styles.mockGallery}>
          <MockFrame
            active={activeShot === 0}
            alt={primary.alt}
            label={primary.label}
            priority
            src={primary.src}
          />
          <MockFrame
            active={activeShot === 1}
            alt={secondary.alt}
            label={secondary.label}
            src={secondary.src}
          />
        </div>
      </article>
    );
  }

  // "stack", or "duo" without a second image, share the stacked layout.
  const copyBlock = (
    <div className={styles.featureCopy}>
      <h2>{feature.title}</h2>
      <p className={styles.featureLead}>{feature.lead}</p>
      {feature.body ? (
        <p className={styles.featureBody}>{feature.body}</p>
      ) : null}
      {feature.insights.length > 0 ? (
        <InsightRail
          active={active}
          insights={[...feature.insights]}
          onActive={setActive}
        />
      ) : null}
    </div>
  );

  return (
    <article
      className={styles.featureCard}
      data-character-side={characterSide}
      data-layout="stack"
      id={feature.id}
    >
      <div className={styles.featureTop} data-character-side={characterSide}>
        {characterSide === "left" ? (
          <>
            {character}
            {copyBlock}
          </>
        ) : (
          <>
            {copyBlock}
            {character}
          </>
        )}
      </div>
      <div className={styles.featureMock}>
        <MockFrame active alt={primary.alt} priority src={primary.src} />
      </div>
    </article>
  );
}
