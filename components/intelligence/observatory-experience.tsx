"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  NimbusWorkspace,
  useArrivalWorkspace,
} from "@/components/ui/nimbus-workspace";
import type { IntelligenceBriefing } from "@/lib/intelligence/contracts";
import type { WeeklyIntelligenceBriefing } from "@/lib/intelligence/weekly-briefing";

import { DylanPageRail } from "./dylan-page-rail";
import type { IntelligenceBriefingDashboardState } from "./intelligence-briefing";
import {
  deriveBriefingEdition,
  IntelligenceBriefingDashboard,
} from "./intelligence-briefing-dashboard";
import styles from "./observatory-experience.module.css";

function briefingStatusLabel(state: IntelligenceBriefingDashboardState) {
  switch (state.status) {
    case "loading":
      return "Receiving today's brief";
    case "error":
      return "Brief unavailable";
    case "ready":
      return "Daily analysis ready";
    case "source-ready":
      return "Source watch live";
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function applyLatestPayload(
  payload: unknown,
  responseOk: boolean,
  responseStatus: number,
): IntelligenceBriefingDashboardState {
  if (
    (responseOk || responseStatus === 404) &&
    typeof payload === "object" &&
    payload !== null &&
    "briefing" in payload
  ) {
    const candidate = payload as Readonly<{
      briefing: IntelligenceBriefing | WeeklyIntelligenceBriefing | null;
      kind?: unknown;
    }>;

    if (candidate.kind === "daily" || candidate.kind === "weekly") {
      return {
        briefing: candidate.briefing as WeeklyIntelligenceBriefing,
        status: "ready",
      };
    }

    return {
      briefing: candidate.briefing as IntelligenceBriefing | null,
      status: "source-ready",
    };
  }

  const message =
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof (payload as Readonly<{ error?: unknown }>).error === "string"
      ? (payload as Readonly<{ error: string }>).error
      : "The daily intelligence briefing could not be reached.";

  return { message, status: "error" };
}

type ObservatoryExperienceProps = Readonly<{
  canCompile?: boolean;
  isVisible: boolean;
  onBriefingSeen?: (briefingId: string) => void;
}>;

export function ObservatoryExperience({
  canCompile = false,
  isVisible,
  onBriefingSeen,
}: ObservatoryExperienceProps) {
  const [state, setState] = useState<IntelligenceBriefingDashboardState>({
    status: "loading",
  });
  const [isCompiling, setIsCompiling] = useState(false);
  const markedBriefingId = useRef<string | null>(null);
  const [isOpen, setIsOpen] = useArrivalWorkspace(isVisible);
  const [reloadToken, setReloadToken] = useState(0);

  const loadLatest = useCallback(async (signal?: AbortSignal) => {
    setState({ status: "loading" });

    try {
      const response = await fetch("/api/intelligence/latest", {
        cache: "no-store",
        signal,
      });
      const payload: unknown = await response.json().catch(() => null);
      if (signal?.aborted) return;
      setState(applyLatestPayload(payload, response.ok, response.status));
    } catch (error: unknown) {
      if (signal?.aborted) return;
      setState({
        message:
          error instanceof Error
            ? error.message
            : "The daily intelligence briefing could not be reached.",
        status: "error",
      });
    }
  }, []);

  useEffect(() => {
    if (!isVisible) return;

    const controller = new AbortController();
    void loadLatest(controller.signal);
    return () => controller.abort();
  }, [isVisible, loadLatest, reloadToken]);

  useEffect(() => {
    if (!isVisible || onBriefingSeen === undefined) {
      return;
    }

    if (
      (state.status === "ready" || state.status === "source-ready") &&
      state.briefing !== null &&
      markedBriefingId.current !== state.briefing.id
    ) {
      markedBriefingId.current = state.briefing.id;
      onBriefingSeen(state.briefing.id);
    }
  }, [isVisible, onBriefingSeen, state]);

  const compileEdition = useCallback(async () => {
    if (isCompiling) return;
    setIsCompiling(true);

    try {
      const response = await fetch("/api/intelligence/refresh", {
        cache: "no-store",
        method: "POST",
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as Readonly<{ error?: unknown }>).error === "string"
            ? (payload as Readonly<{ error: string }>).error
            : "Edition compile failed.";
        setState({ message, status: "error" });
        return;
      }

      setReloadToken((token) => token + 1);
    } catch (error: unknown) {
      setState({
        message:
          error instanceof Error ? error.message : "Edition compile failed.",
        status: "error",
      });
    } finally {
      setIsCompiling(false);
    }
  }, [isCompiling]);

  if (!isVisible) return null;

  const edition = deriveBriefingEdition(state);

  return (
    <NimbusWorkspace
      actions={
        canCompile ? (
          <button
            className={styles.compileButton}
            disabled={isCompiling || state.status === "loading"}
            onClick={() => {
              void compileEdition();
            }}
            type="button"
          >
            {isCompiling ? "Compiling…" : "Compile edition"}
          </button>
        ) : undefined
      }
      description="A concise daily view of the world developments most worth understanding."
      eyebrow="Global intelligence station"
      isBusy={state.status === "loading" || isCompiling}
      isOpen={isOpen}
      launcherLabel="Brief"
      metrics={
        edition === null
          ? undefined
          : [
              {
                id: "edition",
                kind: "text",
                label: "Edition",
                value: (
                  <time dateTime={edition.editionDateIso}>
                    {edition.editionDateLabel}
                  </time>
                ),
              },
              {
                id: "compiled",
                kind: "text",
                label: "Compiled",
                value: edition.generatedAtLabel,
              },
              {
                id: "developments",
                label: "Developments",
                value: edition.developmentCount,
              },
              {
                id: "layer",
                kind: "text",
                label: "Layer",
                tone: edition.kind === "analysis" ? "positive" : "neutral",
                value: edition.kind === "analysis" ? "Analysed" : "Source feed",
              },
            ]
      }
      onOpenChange={setIsOpen}
      placement="center"
      status={
        isCompiling ? "Compiling today's edition" : briefingStatusLabel(state)
      }
      surfaceId="observatory"
      title="The Observatory"
    >
      <IntelligenceBriefingDashboard state={state} />
      <DylanPageRail isVisible={isVisible} />
    </NimbusWorkspace>
  );
}
