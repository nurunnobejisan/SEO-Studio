import type { Transition, Variants } from "motion/react";

/**
 * Central motion choreography configuration for SEO & GEO Studio.
 * No component should declare magic timing numbers inline.
 */
export const MOTION_DURATIONS = {
  micro: 0.16,
  fast: 0.2,
  component: 0.32,
  reveal: 0.44,
  sequence: 0.72,
  hero: 0.95,
} as const;

export const MOTION_EASINGS = {
  reveal: [0.22, 1, 0.36, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
  linear: "linear" as const,
} as const;

export const MOTION_SPRINGS = {
  interactive: {
    type: "spring" as const,
    stiffness: 300,
    damping: 30,
    mass: 0.85,
  },
  drawer: {
    type: "spring" as const,
    stiffness: 320,
    damping: 32,
    mass: 0.9,
  },
  reorder: {
    type: "spring" as const,
    stiffness: 340,
    damping: 28,
  },
  snappy: {
    type: "spring" as const,
    stiffness: 380,
    damping: 30,
  },
} satisfies Record<string, Transition>;

export const STAGGER_CONFIG = {
  step: 0.055,
  maxItems: 12,
  cappedDelay: (index: number) => Math.min(index, 12) * 0.055,
} as const;

export const REVEAL_TRANSITION: Transition = {
  duration: MOTION_DURATIONS.component,
  ease: MOTION_EASINGS.reveal,
};

export const PAGE_TRANSITION: Transition = {
  duration: MOTION_DURATIONS.component,
  ease: MOTION_EASINGS.reveal,
};

export const revealVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: REVEAL_TRANSITION,
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: STAGGER_CONFIG.step,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: REVEAL_TRANSITION,
  },
};

export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: MOTION_SPRINGS.interactive,
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 4,
    transition: { duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.exit },
  },
};

export const drawerRightVariants: Variants = {
  hidden: { opacity: 0, x: 32 },
  visible: {
    opacity: 1,
    x: 0,
    transition: MOTION_SPRINGS.drawer,
  },
  exit: {
    opacity: 0,
    x: 24,
    transition: { duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.exit },
  },
};

export const tabSlideVariants: Variants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? 14 : -14,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: REVEAL_TRANSITION,
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? -14 : 14,
    transition: { duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.exit },
  }),
};

export const MAGNETIC_MAX_PULL_PX = 6;
export const BUTTON_PRESS_SCALE = 0.97;
