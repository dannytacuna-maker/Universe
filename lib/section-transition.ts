export type SectionTransitionKind = null;

let pendingSectionTransition: SectionTransitionKind = null;

export function setPendingSectionTransition(
  transition: SectionTransitionKind,
) {
  pendingSectionTransition = transition;
}

export function consumePendingSectionTransition(): SectionTransitionKind {
  const next = pendingSectionTransition;
  pendingSectionTransition = null;
  return next;
}
