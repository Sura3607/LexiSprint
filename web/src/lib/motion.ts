import type { Transition, Variants } from 'motion/react';

/** Apple-like smooth deceleration curve for card/screen transitions. */
export const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Snappy spring for taps, pill indicators, and word tile flight. */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.85,
};

/** Gentle spring for cards, badges, and celebratory pops. */
export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
};

/** Shared page / sprint card enter & exit transition. */
export const STAGE_TRANSITION: Transition = {
  duration: 0.24,
  ease: APPLE_EASE,
};

/** Screen / tab view fade + subtle slide. */
export const screenVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: APPLE_EASE },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: APPLE_EASE },
  },
};

/** Sprint question card enter & exit choreography. */
export const cardStageVariants: Variants = {
  initial: { opacity: 0, y: 14, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.26, ease: APPLE_EASE },
  },
  exit: {
    opacity: 0,
    y: -10,
    scale: 0.985,
    transition: { duration: 0.16, ease: APPLE_EASE },
  },
};

/** Staggered container for Summary metrics / word updates. */
export const staggerContainerVariants: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
};

export const staggerItemVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.97 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_GENTLE,
  },
};

/** Damped horizontal shake keyframes for wrong taps. */
export const WRONG_SHAKE_X = [0, -7, 6, -4, 3, 0];
export const WRONG_SHAKE_TRANSITION: Transition = {
  duration: 0.32,
  ease: 'easeOut',
};

/** Subtle pulse keyframes for correct taps (must use tween, not spring). */
export const CORRECT_PULSE_TRANSITION: Transition = {
  duration: 0.28,
  ease: APPLE_EASE,
};
