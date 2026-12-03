"use client";

import { useEffect } from "react";

import { appMetadata } from "@/lib/app-metadata";

import styles from "./error.module.css";

type ErrorPageProps = Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>;

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error("Nimbus route error.", error);
  }, [error]);

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>{appMetadata.name}</p>
        <h1>Something went wrong</h1>
        <p>
          Reload this page to reopen your workspace. Your local schedule and
          logs stay on this device.
        </p>
        {error.message ? (
          <p className={styles.detail} role="status">
            {error.message}
          </p>
        ) : null}
        <button onClick={reset} type="button">
          Try again
        </button>
      </div>
    </main>
  );
}
