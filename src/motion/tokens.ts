import type { Transition, Variants } from 'motion/react';

// Unified easing curves tailored for crisp, executive Arabic RTL UI interactions
export const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_STANDARD: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.75,
};

export const SPRING_SOFT: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.85,
};

export const DURATIONS = {
  fast: 0.14,
  base: 0.2,
  medium: 0.24,
  slow: 0.32,
} as const;

export const pageTransitionVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATIONS.base, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    y: -5,
    transition: { duration: DURATIONS.fast, ease: EASE_EXIT },
  },
};

export const modalBackdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.18, ease: 'easeOut' },
  },
  exit: {
    opacity: 0,
    transition: { duration: DURATIONS.fast, ease: 'easeIn' },
  },
};

export const modalContentVariants: Variants = {
  initial: { opacity: 0, scale: 0.95, y: 10 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: 6,
    transition: { duration: DURATIONS.fast, ease: EASE_EXIT },
  },
};

export const dropdownVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: -6 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.16, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: -4,
    transition: { duration: 0.12, ease: EASE_EXIT },
  },
};

export const drawerRightVariants: Variants = {
  initial: { x: '100%' },
  animate: {
    x: 0,
    transition: { duration: 0.26, ease: EASE_OUT_EXPO },
  },
  exit: {
    x: '100%',
    transition: { duration: 0.2, ease: EASE_EXIT },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATIONS.medium, ease: EASE_OUT_EXPO },
  },
};

export const accordionVariants: Variants = {
  initial: { opacity: 0, height: 0 },
  animate: {
    opacity: 1,
    height: 'auto',
    transition: {
      height: { duration: 0.22, ease: EASE_OUT_EXPO },
      opacity: { duration: 0.18, delay: 0.03 },
    },
  },
  exit: {
    opacity: 0,
    height: 0,
    transition: {
      height: { duration: 0.18, ease: EASE_STANDARD },
      opacity: { duration: 0.12 },
    },
  },
};

export const listRowStaggerDelay = (index: number): number =>
  Math.min(index * 0.018, 0.18);
