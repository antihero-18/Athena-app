import React, { memo, useMemo, useSyncExternalStore } from 'react';
import { motion, Variants } from 'framer-motion';
import { SWISS_EASE } from '../utils/metrics';

export const SWISS_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
} as const;

export const SWISS_TAP_TRANSITION = {
  type: 'spring',
  stiffness: 500,
  damping: 32,
} as const;

export const SWISS_TAP_WHILE_TAP = { scale: 0.98 } as const;

const EMPTY_TAP_PROPS = {} as const;

const ACTIVE_TAP_PROPS = {
  whileTap: SWISS_TAP_WHILE_TAP,
  transition: SWISS_TAP_TRANSITION,
} as const;

export const swissContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
    },
  },
};

export const swissItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: SWISS_EASE,
    },
  },
};

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', callback);
    return () => mql.removeEventListener('change', callback);
  }
  mql.addListener(callback);
  return () => mql.removeListener(callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function useStableReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

export function useSwissTapProps(disabled = false) {
  const prefersReducedMotion = useStableReducedMotion();
  return useMemo(
    () => (prefersReducedMotion || disabled ? EMPTY_TAP_PROPS : ACTIVE_TAP_PROPS),
    [prefersReducedMotion, disabled]
  );
}

interface SwissMotionDivProps {
  children: React.ReactNode;
  className?: string;
}

export const SwissGrid = memo(function SwissGrid({
  children,
  className = '',
}: SwissMotionDivProps) {
  const prefersReducedMotion = useStableReducedMotion();
  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={swissContainerVariants}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
});

interface SwissItemProps extends SwissMotionDivProps {
  interactive?: boolean;
  onClick?: () => void;
}

export const SwissItem = memo(function SwissItem({
  children,
  className = '',
  interactive = false,
  onClick,
}: SwissItemProps) {
  const prefersReducedMotion = useStableReducedMotion();
  if (prefersReducedMotion) {
    return (
      <div className={className} onClick={onClick}>
        {children}
      </div>
    );
  }
  return (
    <motion.div
      variants={swissItemVariants}
      whileTap={interactive ? SWISS_TAP_WHILE_TAP : undefined}
      transition={interactive ? SWISS_TAP_TRANSITION : undefined}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.div>
  );
});
