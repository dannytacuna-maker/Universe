"use client";

import { useCallback, useEffect, useState } from "react";

export type GmailBriefItem = Readonly<{
  from: string;
  id: string;
  snippet: string;
  subject: string;
  threadId: string;
}>;

export type GmailHomeworkProposal = Readonly<{
  courseHint: string;
  details: string;
  dueAt: string;
  from: string;
  id: string;
  messageId: string;
  status: "pending" | "approved" | "rejected";
  subject: string;
  summary: string;
  title: string;
}>;

type GmailBriefState = Readonly<{
  brief: readonly GmailBriefItem[];
  connected: boolean;
  homework: readonly GmailHomeworkProposal[];
  scannedAt: string | null;
}>;

const emptyState: GmailBriefState = {
  brief: [],
  connected: false,
  homework: [],
  scannedAt: null,
};

export function useGmailBrief() {
  const [state, setState] = useState<GmailBriefState>(emptyState);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/gmail/brief", {
        credentials: "same-origin",
      });
      if (!response.ok) {
        setState(emptyState);
        return emptyState;
      }
      const payload = (await response.json()) as GmailBriefState;
      const next: GmailBriefState = {
        brief: payload.brief ?? [],
        connected: Boolean(payload.connected),
        homework: payload.homework ?? [],
        scannedAt: payload.scannedAt ?? null,
      };
      setState(next);
      return next;
    } catch {
      setState(emptyState);
      return emptyState;
    } finally {
      setLoading(false);
    }
  }, []);

  const scan = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/gmail/scan", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Scan failed.");
      }
      return await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const setHomeworkStatus = useCallback(
    async (proposalId: string, status: "approved" | "rejected") => {
      const response = await fetch("/api/gmail/brief", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId, status }),
      });
      if (!response.ok) {
        throw new Error("Could not update proposal.");
      }
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    ...state,
    loading,
    refresh,
    scan,
    setHomeworkStatus,
  };
}
