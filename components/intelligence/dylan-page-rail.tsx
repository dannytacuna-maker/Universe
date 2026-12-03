"use client";

import { useEffect, useState } from "react";

import styles from "./dylan-page-rail.module.css";

type DylanPageSignal = Readonly<{
  id: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  title: string;
  url: string;
}>;

type DylanPageRailState =
  | Readonly<{ status: "loading" }>
  | Readonly<{ message: string; status: "error" }>
  | Readonly<{
      homepageUrl: string;
      items: readonly DylanPageSignal[];
      status: "ready";
      youtubeUrl: string;
    }>;

function formatPublished(publishedAt: string | null) {
  if (publishedAt === null) return "Recently";
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Madrid",
  }).format(date);
}

export function DylanPageRail({ isVisible }: Readonly<{ isVisible: boolean }>) {
  const [state, setState] = useState<DylanPageRailState>({ status: "loading" });

  useEffect(() => {
    if (!isVisible) return;

    const controller = new AbortController();

    void fetch("/api/intelligence/dylan-page", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload: unknown = await response.json().catch(() => null);
        if (
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "items" in payload
        ) {
          const data = payload as Readonly<{
            homepageUrl?: unknown;
            items: unknown;
            youtubeUrl?: unknown;
          }>;
          if (!Array.isArray(data.items)) {
            setState({
              message: "Dylan Page feed returned an unexpected shape.",
              status: "error",
            });
            return;
          }
          setState({
            homepageUrl:
              typeof data.homepageUrl === "string"
                ? data.homepageUrl
                : "https://www.instagram.com/dylanpage.ning/",
            items: data.items as DylanPageSignal[],
            status: "ready",
            youtubeUrl:
              typeof data.youtubeUrl === "string"
                ? data.youtubeUrl
                : "https://www.youtube.com/@dylan.page.",
          });
          return;
        }

        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as Readonly<{ error?: unknown }>).error === "string"
            ? (payload as Readonly<{ error: string }>).error
            : "Dylan Page feed could not be reached.";
        setState({ message, status: "error" });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          message:
            error instanceof Error
              ? error.message
              : "Dylan Page feed could not be reached.",
          status: "error",
        });
      });

    return () => controller.abort();
  }, [isVisible]);

  return (
    <section
      aria-labelledby="dylan-page-rail-title"
      className={styles.rail}
    >
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Trusted explainer</p>
          <h2 id="dylan-page-rail-title">Dylan Page</h2>
          <p className={styles.lede}>
            Explainer roundups via YouTube — companion to the brief, not a
            second dashboard.{" "}
            <a
              href="https://www.instagram.com/dylanpage.ning/"
              rel="noreferrer"
              target="_blank"
            >
              @dylanpage.ning
            </a>
          </p>
        </div>
        {state.status === "ready" ? (
          <div className={styles.links}>
            <a href={state.homepageUrl} rel="noreferrer" target="_blank">
              Instagram ↗
            </a>
            <a href={state.youtubeUrl} rel="noreferrer" target="_blank">
              YouTube ↗
            </a>
          </div>
        ) : null}
      </header>

      {state.status === "loading" ? (
        <p className={styles.status} role="status">
          Loading Dylan Page…
        </p>
      ) : null}

      {state.status === "error" ? (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      ) : null}

      {state.status === "ready" && state.items.length === 0 ? (
        <p className={styles.status}>No recent Dylan Page posts yet.</p>
      ) : null}

      {state.status === "ready" && state.items.length > 0 ? (
        <ul className={styles.list}>
          {state.items.map((item) => (
            <li key={item.id}>
              <a href={item.url} rel="noreferrer" target="_blank">
                {item.thumbnailUrl === null ? null : (
                  // eslint-disable-next-line @next/next/no-img-element -- remote YT thumbs; avoid Image domain config churn
                  <img
                    alt=""
                    className={styles.thumb}
                    height={72}
                    src={item.thumbnailUrl}
                    width={128}
                  />
                )}
                <span className={styles.copy}>
                  <strong>{item.title}</strong>
                  <small>{formatPublished(item.publishedAt)}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
