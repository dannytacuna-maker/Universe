"use client";

import { useEffect } from "react";

import { useNimbusToast } from "@/components/ui/nimbus-toast";
import {
  nimbusDocumentSyncErrorEvent,
  type NimbusDocumentSyncKind,
} from "@/lib/nimbus-document-sync";

const labels: Record<NimbusDocumentSyncKind, string> = {
  calendar: "Schedule",
  notes: "Notes",
  projects: "Projects",
};

export function NimbusDocumentSyncToasts() {
  const toast = useNimbusToast();

  useEffect(() => {
    const handleError = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: NimbusDocumentSyncKind }>)
        .detail;
      const kind = detail?.kind;
      if (kind !== "calendar" && kind !== "notes" && kind !== "projects") {
        return;
      }
      toast.push({
        detail: "Changes are saved on this device. Cloud sync will retry later.",
        durationMs: 4200,
        id: `document-sync-${kind}`,
        title: `${labels[kind]} couldn’t reach the cloud`,
        tone: "danger",
      });
    };

    window.addEventListener(nimbusDocumentSyncErrorEvent, handleError);
    return () => {
      window.removeEventListener(nimbusDocumentSyncErrorEvent, handleError);
    };
  }, [toast]);

  return null;
}
