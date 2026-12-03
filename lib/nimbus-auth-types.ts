export type NimbusUserRole = "admin" | "member";

export type FeedbackKind =
  | "message"
  | "suggestion"
  | "issue"
  | "section-request";

export const feedbackKindLabels: Record<FeedbackKind, string> = {
  issue: "Issue",
  message: "Message",
  "section-request": "Section request",
  suggestion: "Suggestion",
};
