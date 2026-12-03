export type NimbusDocumentSyncKind = "calendar" | "notes" | "projects";

export const nimbusDocumentSyncErrorEvent =
  "mission-control.document-sync-error";

export const nimbusCalendarChangedEvent =
  "mission-control.calendar-changed";

export function reportNimbusDocumentSyncFailure(
  kind: NimbusDocumentSyncKind,
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(nimbusDocumentSyncErrorEvent, {
      detail: { kind },
    }),
  );
}

export function notifyNimbusCalendarChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(nimbusCalendarChangedEvent));
}
