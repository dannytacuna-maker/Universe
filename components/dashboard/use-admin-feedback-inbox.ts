"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { NIMBUS_INBOX_REFRESH_EVENT } from "@/lib/nimbus-assistant-apply";

export type AdminFeedbackItem = Readonly<{
  archivedAt: string | null;
  body: string;
  createdAt: string;
  fromEmail: string;
  fromUserId: string;
  fromUsername: string;
  id: string;
  kind: "issue" | "message" | "section-request" | "suggestion";
  readAt: string | null;
  subject: string | null;
}>;

const POLL_MS = 30_000;

export function useAdminFeedbackInbox(enabled: boolean) {
  const [items, setItems] = useState<AdminFeedbackItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    const response = await fetch("/api/feedback", { cache: "no-store" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof (payload as { error?: unknown }).error === "string"
          ? (payload as { error: string }).error
          : "Could not load inbox.";
      setError(message);
      return;
    }
    if (
      typeof payload === "object" &&
      payload !== null &&
      "items" in payload &&
      Array.isArray((payload as { items?: unknown }).items)
    ) {
      setItems((payload as { items: AdminFeedbackItem[] }).items);
      setError(null);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setError(null);
      return;
    }
    void load();
    const id = window.setInterval(() => {
      void load();
    }, POLL_MS);
    const onRefresh = () => {
      void load();
    };
    window.addEventListener(NIMBUS_INBOX_REFRESH_EVENT, onRefresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(NIMBUS_INBOX_REFRESH_EVENT, onRefresh);
    };
  }, [enabled, load]);

  const patchItem = useCallback(
    async (id: string, action: "archive" | "read") => {
      setBusy(true);
      try {
        const response = await fetch("/api/feedback", {
          body: JSON.stringify({ action, id }),
          headers: { "Content-Type": "application/json" },
          method: "PATCH",
        });
        if (!response.ok) {
          const payload: unknown = await response.json().catch(() => null);
          const message =
            typeof payload === "object" &&
            payload !== null &&
            "error" in payload &&
            typeof (payload as { error?: unknown }).error === "string"
              ? (payload as { error: string }).error
              : "Could not update message.";
          setError(message);
          return;
        }
        await load();
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const unread = useMemo(
    () => items.filter((item) => item.readAt === null && item.archivedAt === null),
    [items],
  );

  return {
    busy,
    error,
    items,
    load,
    patchItem,
    unread,
    unreadCount: unread.length,
  };
}
