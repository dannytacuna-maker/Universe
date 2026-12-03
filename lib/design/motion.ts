/**
 * Nimbus motion ladder (Emil craft bar)
 *
 * | Tier | When | Recipe |
 * | press | buttons, cards | 150ms / scale 0.96 / ease-out |
 * | hover | color/opacity only | ≤150ms; never layout |
 * | enter | rare mounts, section swap | 300ms + 12px Y (+ optional 4px blur) |
 * | exit | shorter than enter | 150ms + −12px Y |
 * | delight | character, success | rare only; never on typing/theme |
 *
 * Theme switch eases color tokens (~420ms); avoid layout thrash on theme.
 * Prefer tokens here over one-off curves. Gate movement behind reduced-motion.
 */

export const motionDurations = {
  hover: 0.15,
  press: 0.15,
  tooltip: 0.14,
  cardEnter: 0.3,
  pageEnter: 0.3,
  pageExit: 0.15,
  expand: 0.28,
  modalEnter: 0.28,
  modalExit: 0.2,
  backdrop: 0.24,
  /** Stagger between semantic entrance chunks */
  stagger: 0.1,
} as const;

export const motionEase = {
  /** Primary UI ease — matches CSS `--ease-ui` / cubic-bezier(0.2, 0, 0, 1) */
  ui: [0.2, 0, 0, 1] as const,
  /** Soft decelerate for entrances — matches CSS `--ease-out` */
  out: [0.23, 1, 0.32, 1] as const,
  /** Workspace legacy ease (kept for NimbusWorkspace continuity) */
  workspace: [0.22, 1, 0.36, 1] as const,
} as const;

export const motionDistance = {
  enterY: 12,
  exitY: -12,
  tooltipY: 4,
  modalScaleFrom: 0.96,
  pressScale: 0.96,
  drawerX: 28,
  toastY: 12,
  popoverScaleFrom: 0.98,
  enterBlur: 4,
} as const;

/** Panel reveal — slide + soft scale (transitions.dev-inspired, no blur paint). */
export const drawerPanelVariants = {
  initial: {
    opacity: 0,
    x: motionDistance.drawerX,
    scale: motionDistance.popoverScaleFrom,
  },
  animate: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: motionDurations.modalEnter, ease: motionEase.out },
  },
  exit: {
    opacity: 0,
    x: motionDistance.drawerX,
    scale: motionDistance.popoverScaleFrom,
    transition: { duration: motionDurations.modalExit, ease: motionEase.ui },
  },
} as const;

export const reducedDrawerPanelVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
} as const;

/** Toast open/close — rise + fade + scale (transitions.dev toast recipe). */
export const toastVariants = {
  initial: { opacity: 0, y: motionDistance.toastY, scale: 0.96 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.32, ease: motionEase.out },
  },
  exit: {
    opacity: 0,
    y: 6,
    scale: 0.97,
    transition: { duration: motionDurations.pageExit, ease: motionEase.ui },
  },
} as const;

export const reducedToastVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
} as const;

export const nestedPopoverVariants = {
  initial: {
    opacity: 0,
    scale: motionDistance.popoverScaleFrom,
    y: 6,
  },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.2, ease: motionEase.out },
  },
  exit: {
    opacity: 0,
    scale: motionDistance.popoverScaleFrom,
    y: 4,
    transition: { duration: 0.14, ease: motionEase.ui },
  },
} as const;

export const pageTransitionVariants = {
  initial: { opacity: 0, y: motionDistance.enterY },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: motionDurations.pageEnter,
      ease: motionEase.ui,
    },
  },
  exit: {
    opacity: 0,
    y: motionDistance.exitY,
    transition: {
      duration: motionDurations.pageExit,
      ease: motionEase.ui,
    },
  },
} as const;

export const reducedPageTransitionVariants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.12 },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.1 },
  },
} as const;

export const modalBackdropVariants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: motionDurations.backdrop, ease: motionEase.ui },
  },
  exit: {
    opacity: 0,
    transition: { duration: motionDurations.modalExit, ease: motionEase.ui },
  },
} as const;

export const modalPanelVariants = {
  initial: {
    opacity: 0,
    scale: motionDistance.modalScaleFrom,
    y: motionDistance.enterY,
  },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: motionDurations.modalEnter, ease: motionEase.out },
  },
  exit: {
    opacity: 0,
    scale: motionDistance.modalScaleFrom,
    y: motionDistance.exitY,
    transition: { duration: motionDurations.modalExit, ease: motionEase.ui },
  },
} as const;

export const reducedModalPanelVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
} as const;

export const cardEnterVariants = {
  initial: { opacity: 0, y: motionDistance.enterY },
  animate: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: Math.min(index, 6) * 0.06,
      duration: motionDurations.cardEnter,
      ease: motionEase.ui,
    },
  }),
} as const;

/** Home / auth staged entrance — three semantic chunks, 100ms apart. */
export const stagedEnterTransition = {
  duration: motionDurations.pageEnter,
  ease: motionEase.out,
} as const;

export function stagedEnterDelay(chunkIndex: number) {
  return Math.max(0, chunkIndex) * motionDurations.stagger;
}
