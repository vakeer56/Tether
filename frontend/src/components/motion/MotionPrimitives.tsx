import { useState, type ReactNode } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_EMPHASIS: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const TRANSITION_FAST = { duration: 0.22, ease: EASE_OUT_EXPO };
export const TRANSITION_BASE = { duration: 0.32, ease: EASE_OUT_EXPO };
export const TRANSITION_SLOW = { duration: 0.42, ease: EASE_OUT_EXPO };

/**
 * Route-level page transition wrapper.
 * Provides noticeable yet refined opacity + directional glide while respecting reduced motion.
 */
export function PageTransition({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
      transition={{ duration: prefersReduced ? 0.12 : 0.32, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered container for headings, metric strips, card lists, and table rows.
 */
export function StaggerContainer({
  children,
  stagger = 0.055,
  delayChildren = 0.04,
  className = '',
}: {
  children: ReactNode;
  stagger?: number;
  delayChildren?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: prefersReduced ? 0 : stagger,
            delayChildren: prefersReduced ? 0 : delayChildren,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
  y = 14,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      variants={{
        hidden: prefersReduced ? { opacity: 0 } : { opacity: 0, y },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: prefersReduced ? 0.12 : 0.34, ease: EASE_OUT_EXPO },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Viewport-triggered scroll reveal for below-the-fold sections.
 * Uses amount: 0.08 + once: true so content is always reachable quickly and never stalls.
 */
export function ScrollReveal({
  children,
  className = '',
  delay = 0,
  y = 18,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{
        duration: prefersReduced ? 0.14 : 0.38,
        delay: prefersReduced ? 0 : delay,
        ease: EASE_OUT_EXPO,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Refined image reveal with smooth opacity & subtle scale settling on load.
 */
export function RevealImage({
  src,
  alt,
  className = '',
  containerClassName = '',
  referrerPolicy = 'no-referrer',
}: {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}) {
  const [loaded, setLoaded] = useState(false);
  const prefersReduced = useReducedMotion();

  return (
    <div className={`relative overflow-hidden ${containerClassName}`}>
      {!loaded && <div className="absolute inset-0 skeleton-shimmer" aria-hidden="true" />}
      <motion.img
        src={src}
        alt={alt}
        referrerPolicy={referrerPolicy}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 1.035 }}
        animate={loaded ? { opacity: 1, scale: 1 } : { opacity: 0 }}
        transition={{ duration: prefersReduced ? 0.15 : 0.45, ease: EASE_OUT_EXPO }}
        className={className}
      />
    </div>
  );
}

/**
 * Animated table row with fast capped stagger so large lists never feel sluggish.
 */
export function AnimatedTableRow({
  index,
  children,
  className = '',
  ...rest
}: {
  index: number;
  children: ReactNode;
  className?: string;
} & Omit<HTMLMotionProps<'tr'>, 'children' | 'className'>) {
  const prefersReduced = useReducedMotion();
  const cappedDelay = Math.min(index, 10) * 0.032;

  return (
    <motion.tr
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
      transition={{
        duration: prefersReduced ? 0.12 : 0.28,
        delay: prefersReduced ? 0 : cappedDelay,
        ease: EASE_OUT_EXPO,
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.tr>
  );
}
