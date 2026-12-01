import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  CreditCard,
  GraduationCap,
  Layers,
  LayoutGrid,
  PlusSquare,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAcademicDock } from '../context/AcademicContext';
import { Role } from '../types/academic';
import { triggerHaptic } from '../utils/haptics';
import { useStableReducedMotion } from './SwissMotion';

export interface NavItemConfig {
  route: string;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const ROLE_NAV_MAP: Record<Role, NavItemConfig[]> = {
  student: [
    { route: '/student/overview', label: 'Overview', icon: LayoutGrid },
    { route: '/student/grades', label: 'Grades', icon: GraduationCap },
    { route: '/student/attendance', label: 'Attendance', icon: CalendarCheck },
    { route: '/student/schedule', label: 'Schedule', icon: Clock },
    { route: '/student/enroll', label: 'Add / Drop', shortLabel: 'Enroll', icon: PlusSquare },
    { route: '/student/financials', label: 'Billing & Holds', shortLabel: 'Billing', icon: CreditCard },
  ],
  lecturer: [
    { route: '/lecturer/overview', label: 'Overview', icon: LayoutGrid },
    { route: '/lecturer/gradebook', label: 'Gradebook', icon: BookOpenCheck },
    { route: '/lecturer/attendance', label: 'Attendance', icon: ClipboardCheck },
    { route: '/lecturer/courses', label: 'Courses', icon: Layers },
  ],
  admin: [
    { route: '/admin/overview', label: 'Overview', icon: LayoutGrid },
    { route: '/admin/admissions', label: 'Admissions', shortLabel: 'Admit', icon: UserPlus },
    { route: '/admin/users', label: 'Users & Roles', shortLabel: 'Users', icon: Users },
    { route: '/admin/courses', label: 'Course Catalog', shortLabel: 'Catalog', icon: BookOpen },
    { route: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { route: '/admin/governance', label: 'Governance', shortLabel: 'Audit', icon: ShieldCheck },
    { route: '/admin/settings', label: 'Terms & Rules', shortLabel: 'Settings', icon: SlidersHorizontal },
  ],
};

const DOCK_ENTRANCE_SPRING = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.8,
} as const;

const DOCK_ENTRANCE_INITIAL = { opacity: 0, y: 12 } as const;
const DOCK_ENTRANCE_REDUCED_INITIAL = { opacity: 0 } as const;
const DOCK_ENTRANCE_ANIMATE = { opacity: 1, y: 0 } as const;
const DOCK_ENTRANCE_REDUCED_TRANSITION = { duration: 0.12 } as const;

const BUBBLE_SPRING = {
  type: 'spring',
  stiffness: 500,
  damping: 35,
} as const;

const BUBBLE_REDUCED_TRANSITION = { duration: 0.01 } as const;

const ICON_LIFTED_ANIMATE = { scale: 1.15, y: -2 } as const;
const ICON_REST_ANIMATE = { scale: 1, y: 0 } as const;

const GPU_WRAPPER_STYLE = {
  willChange: 'transform',
  transform: 'translateZ(0)',
} as const;

const GPU_CAPSULE_STYLE = {
  willChange: 'transform, opacity',
  transformOrigin: '50% 100%',
  transform: 'translateZ(0)',
} as const;

const translateZTransformTemplate = (_latest: unknown, generatedTransform: string) =>
  generatedTransform && generatedTransform !== 'none'
    ? `${generatedTransform} translateZ(0)`
    : 'translateZ(0)';

const SCRUB_HOLD_DELAY_MS = 140;
const SCRUB_DRAG_THRESHOLD_PX = 8;
const TOUCH_SYNTHETIC_MOUSE_GUARD_MS = 650;

interface MorphingDockContentProps {
  userRole: Role;
  activeRoute: string;
  navigate: (route: string) => void;
}

const MorphingDockContent = memo(function MorphingDockContent({
  userRole,
  activeRoute,
  navigate,
}: MorphingDockContentProps) {
  const prefersReducedMotion = useStableReducedMotion();

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const dockWrapperRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const scrubHoldTimerRef = useRef<number | null>(null);
  const lastTouchAtRef = useRef<number>(0);
  const pointerDownRef = useRef<{
    pointerId: number;
    startX: number;
    downAt: number;
  } | null>(null);
  const isScrubbingRef = useRef(false);
  const hoveredIndexRef = useRef<number | null>(null);
  const pointerInsideRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  const navItems = useMemo(() => ROLE_NAV_MAP[userRole] ?? [], [userRole]);

  const activeIndex = useMemo(() => {
    const idx = navItems.findIndex((item) => item.route === activeRoute);
    return idx >= 0 ? idx : 0;
  }, [navItems, activeRoute]);

  const activeItem = navItems[activeIndex] ?? navItems[0];

  const clearScrubHoldTimer = useCallback(() => {
    if (scrubHoldTimerRef.current !== null) {
      window.clearTimeout(scrubHoldTimerRef.current);
      scrubHoldTimerRef.current = null;
    }
  }, []);

  // Reset transient scrub state if role changes
  useEffect(() => {
    pointerDownRef.current = null;
    clearScrubHoldTimer();
    isScrubbingRef.current = false;
    hoveredIndexRef.current = null;
    setIsScrubbing(false);
    setHoveredIndex(null);
  }, [userRole, clearScrubHoldTimer]);

  useEffect(() => {
    return () => {
      clearScrubHoldTimer();
    };
  }, [clearScrubHoldTimer]);

  const resolveSlotIndex = useCallback(
    (clientX: number): number => {
      if (navItems.length === 0) return 0;

      const dockEl = dockRef.current;
      const wrapperEl = dockWrapperRef.current;
      const rect =
        dockEl && dockEl.getBoundingClientRect().width > 0
          ? dockEl.getBoundingClientRect()
          : wrapperEl?.getBoundingClientRect();

      if (!rect || rect.width <= 0) return activeIndex;

      // Prefer actual button geometry when expanded, falling back to uniform slots inside dock rect
      if (dockEl && buttonRefs.current.length >= navItems.length) {
        let closestIdx = -1;
        let minDist = Infinity;
        for (let i = 0; i < navItems.length; i += 1) {
          const btnEl = buttonRefs.current[i];
          if (!btnEl || !btnEl.isConnected) continue;
          const bRect = btnEl.getBoundingClientRect();
          if (bRect.width <= 0) continue;
          const center = bRect.left + bRect.width / 2;
          const dist = Math.abs(clientX - center);
          if (dist < minDist) {
            minDist = dist;
            closestIdx = i;
          }
        }
        if (closestIdx >= 0) return closestIdx;
      }

      const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 0.9999);
      return Math.min(navItems.length - 1, Math.max(0, Math.floor(ratio * navItems.length)));
    },
    [navItems.length, activeIndex]
  );

  const triggerSlotHaptic = useCallback(() => {
    triggerHaptic('light');
  }, []);

  const updateScrubSlot = useCallback(
    (nextIndex: number, triggerHaptic = true) => {
      if (hoveredIndexRef.current !== nextIndex) {
        if (triggerHaptic && hoveredIndexRef.current !== null) {
          triggerSlotHaptic();
        }
        hoveredIndexRef.current = nextIndex;
        setHoveredIndex(nextIndex);
      }
    },
    [triggerSlotHaptic]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch' && e.button !== 0) return;
      if (e.pointerType === 'touch') {
        lastTouchAtRef.current = performance.now();
      }

      suppressNextClickRef.current = false;
      clearScrubHoldTimer();

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events where pointerId cannot be captured
      }

      pointerDownRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        downAt: performance.now(),
      };

      const idx = resolveSlotIndex(e.clientX);
      hoveredIndexRef.current = idx;
      setHoveredIndex(idx);

      // Enter scrubbing only after 140ms hold (or >8px horizontal drag in handlePointerMove)
      scrubHoldTimerRef.current = window.setTimeout(() => {
        if (!pointerDownRef.current) return;
        const holdIdx = resolveSlotIndex(pointerDownRef.current.startX);
        isScrubbingRef.current = true;
        setIsScrubbing(true);
        hoveredIndexRef.current = holdIdx;
        setHoveredIndex(holdIdx);
        triggerSlotHaptic();
      }, SCRUB_HOLD_DELAY_MS);
    },
    [clearScrubHoldTimer, resolveSlotIndex, triggerSlotHaptic]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (pointerDownRef.current) {
        const dx = Math.abs(e.clientX - pointerDownRef.current.startX);

        if (!isScrubbingRef.current && dx > SCRUB_DRAG_THRESHOLD_PX) {
          clearScrubHoldTimer();
          isScrubbingRef.current = true;
          setIsScrubbing(true);
          const initialIdx = resolveSlotIndex(e.clientX);
          hoveredIndexRef.current = initialIdx;
          setHoveredIndex(initialIdx);
          triggerSlotHaptic();
          return;
        }

        if (isScrubbingRef.current) {
          const nextIdx = resolveSlotIndex(e.clientX);
          updateScrubSlot(nextIdx, true);
        }
        return;
      }

      if (e.pointerType === 'mouse') {
        const nextIdx = resolveSlotIndex(e.clientX);
        updateScrubSlot(nextIdx, false);
      }
    },
    [clearScrubHoldTimer, resolveSlotIndex, triggerSlotHaptic, updateScrubSlot]
  );

  const finishPointerInteraction = useCallback(
    (e: React.PointerEvent<HTMLElement>, commit: boolean) => {
      if (e.pointerType === 'touch') {
        lastTouchAtRef.current = performance.now();
      }
      clearScrubHoldTimer();
      const downState = pointerDownRef.current;
      pointerDownRef.current = null;

      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture already released
      }

      const wasScrubbing = isScrubbingRef.current;
      isScrubbingRef.current = false;
      setIsScrubbing(false);

      if (commit && downState) {
        const finalIndex =
          wasScrubbing && hoveredIndexRef.current !== null
            ? hoveredIndexRef.current
            : resolveSlotIndex(e.clientX);
        const targetItem = navItems[finalIndex];
        if (targetItem) {
          triggerHaptic('medium');
          if (targetItem.route !== activeRoute) {
            navigate(targetItem.route);
          }
        }
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 220);
      }

      if (!pointerInsideRef.current || e.pointerType === 'touch') {
        setHoveredIndex(null);
        hoveredIndexRef.current = null;
      }
    },
    [clearScrubHoldTimer, resolveSlotIndex, navItems, activeRoute, navigate]
  );

  const handleMouseEnter = useCallback(() => {
    if (performance.now() - lastTouchAtRef.current < TOUCH_SYNTHETIC_MOUSE_GUARD_MS) {
      return;
    }
    pointerInsideRef.current = true;
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (performance.now() - lastTouchAtRef.current < TOUCH_SYNTHETIC_MOUSE_GUARD_MS) {
      return;
    }
    pointerInsideRef.current = false;
    if (!pointerDownRef.current) {
      setHoveredIndex(null);
      hoveredIndexRef.current = null;
    }
  }, []);

  const handleBlurCapture = useCallback((e: React.FocusEvent<HTMLElement>) => {
    if (
      !e.currentTarget.contains(e.relatedTarget as Node | null) &&
      !pointerInsideRef.current &&
      !pointerDownRef.current
    ) {
      setHoveredIndex(null);
      hoveredIndexRef.current = null;
    }
  }, []);

  const handleDockKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (navItems.length === 0) return;
      const currentFocusIdx = buttonRefs.current.findIndex((el) => el === document.activeElement);
      const baseIdx = currentFocusIdx >= 0 ? currentFocusIdx : activeIndex;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = (baseIdx + 1) % navItems.length;
        buttonRefs.current[next]?.focus();
        setHoveredIndex(next);
        hoveredIndexRef.current = next;
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = (baseIdx - 1 + navItems.length) % navItems.length;
        buttonRefs.current[prev]?.focus();
        setHoveredIndex(prev);
        hoveredIndexRef.current = prev;
      }
    },
    [navItems.length, activeIndex]
  );

  const highlightedIndex = hoveredIndex !== null ? hoveredIndex : activeIndex;

  const tooltipOffsetX = useMemo(() => {
    const count = Math.max(1, navItems.length);
    const dockWidth =
      dockRef.current?.getBoundingClientRect().width ||
      dockWrapperRef.current?.getBoundingClientRect().width ||
      320;
    const slotCenter = ((highlightedIndex + 0.5) / count) * dockWidth;
    const rawOffset = slotCenter - dockWidth / 2;
    const maxOffset = Math.max(0, dockWidth / 2 - 44);
    return Math.min(maxOffset, Math.max(-maxOffset, rawOffset));
  }, [navItems.length, highlightedIndex]);

  const tooltipInitial = useMemo(
    () =>
      prefersReducedMotion
        ? { opacity: 0, x: tooltipOffsetX }
        : { opacity: 0, y: 6, scale: 0.94, x: tooltipOffsetX },
    [prefersReducedMotion, tooltipOffsetX]
  );
  const tooltipAnimate = useMemo(
    () =>
      prefersReducedMotion
        ? { opacity: 1, x: tooltipOffsetX }
        : { opacity: 1, y: 0, scale: 1, x: tooltipOffsetX },
    [prefersReducedMotion, tooltipOffsetX]
  );
  const tooltipExit = useMemo(
    () =>
      prefersReducedMotion
        ? { opacity: 0, x: tooltipOffsetX }
        : { opacity: 0, y: 4, scale: 0.94, x: tooltipOffsetX },
    [prefersReducedMotion, tooltipOffsetX]
  );

  if (!activeItem) return null;

  const highlightedRoute = navItems[highlightedIndex]?.route ?? activeRoute;
  const scrubTooltipItem =
    isScrubbing || hoveredIndex !== null ? navItems[highlightedIndex] ?? null : null;

  return (
    <div className="morphing-dock-layer pointer-events-none fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] inset-x-0 z-50 flex justify-center px-4 print:hidden">
      {/* Smooth entrance + pointer-capture container (never unmounts so scrub capture stays intact) */}
      <motion.div
        ref={dockWrapperRef}
        initial={prefersReducedMotion ? DOCK_ENTRANCE_REDUCED_INITIAL : DOCK_ENTRANCE_INITIAL}
        animate={DOCK_ENTRANCE_ANIMATE}
        transition={prefersReducedMotion ? DOCK_ENTRANCE_REDUCED_TRANSITION : DOCK_ENTRANCE_SPRING}
        transformTemplate={translateZTransformTemplate}
        style={GPU_WRAPPER_STYLE}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerInteraction(e, true)}
        onPointerCancel={(e) => finishPointerInteraction(e, false)}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onBlurCapture={handleBlurCapture}
        onKeyDown={handleDockKeyDown}
        className="pointer-events-none relative flex h-[58px] w-full max-w-[min(28rem,calc(100vw-2rem))] items-end justify-center touch-none select-none sm:h-[66px]"
      >
        {/* Floating scrub/hover tooltip above the active slot */}
        <div className="pointer-events-none absolute -top-11 inset-x-0 z-30 flex justify-center">
          <AnimatePresence>
            {scrubTooltipItem && (
              <motion.div
                key="dock-scrub-tooltip"
                initial={tooltipInitial}
                animate={tooltipAnimate}
                exit={tooltipExit}
                transition={prefersReducedMotion ? BUBBLE_REDUCED_TRANSITION : BUBBLE_SPRING}
                transformTemplate={translateZTransformTemplate}
                style={GPU_WRAPPER_STYLE}
                className={`whitespace-nowrap rounded-full border border-black/10 bg-white/95 px-3 py-1 text-[11px] font-medium text-[#0A0A0A] shadow-lg dark:border-white/15 dark:bg-[#1A1A1A]/95 dark:text-[#FAFAFA] ${
                  isScrubbing ? 'flex' : 'flex sm:hidden'
                } items-center gap-1.5`}
              >
                {scrubTooltipItem.route === activeRoute && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                )}
                <span>{scrubTooltipItem.label}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Permanently expanded multi-icon dock */}
        <nav
          ref={dockRef}
          aria-label="Primary Navigation"
          style={GPU_CAPSULE_STYLE}
          className="pointer-events-auto relative flex w-full max-w-[min(28rem,calc(100vw-2rem))] items-center justify-between gap-0.5 rounded-[26px] border border-black/10 bg-white/85 p-1.5 backdrop-blur-xl shadow-[0_10px_32px_rgba(10,10,10,0.10)] sm:gap-1 sm:p-2 dark:border-white/15 dark:bg-[#141414]/88 dark:shadow-[0_10px_34px_rgba(0,0,0,0.52)]"
        >
          <LayoutGroup id="athena-morphing-dock">
            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const isActive = item.route === activeRoute;
              const isHighlighted = item.route === highlightedRoute;
              const isLifted = isScrubbing && isHighlighted;

              return (
                <button
                  key={item.route}
                  ref={(el) => {
                    buttonRefs.current[idx] = el;
                  }}
                  type="button"
                  data-nav-route={item.route}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={item.label}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressNextClickRef.current) return;
                    triggerHaptic('medium');
                    if (item.route !== activeRoute) {
                      navigate(item.route);
                    }
                  }}
                  className={`relative flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-[20px] px-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] sm:h-12 sm:px-1.5 dark:focus-visible:outline-[#FAFAFA] ${
                    isHighlighted
                      ? 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {isHighlighted && (
                    <motion.span
                      layoutId="dock-glass-bubble"
                      transition={prefersReducedMotion ? BUBBLE_REDUCED_TRANSITION : BUBBLE_SPRING}
                      className={`pointer-events-none absolute inset-0 rounded-[20px] ${
                        isScrubbing
                          ? 'border border-[#16A34A]/40 bg-[#16A34A]/15 dark:border-[#16A34A]/45 dark:bg-[#254117]/55'
                          : 'border border-black/10 bg-black/[0.07] dark:border-white/15 dark:bg-white/[0.12]'
                      }`}
                    />
                  )}

                  <motion.span
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : isLifted
                        ? ICON_LIFTED_ANIMATE
                        : ICON_REST_ANIMATE
                    }
                    transition={BUBBLE_SPRING}
                    className="pointer-events-none relative z-10 flex flex-col items-center justify-center gap-0.5"
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2 : 1.75} />
                    <span className="hidden max-w-full truncate text-[10px] font-medium leading-none sm:block">
                      {item.shortLabel ?? item.label}
                    </span>
                  </motion.span>

                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0.5 z-10 mx-auto h-1 w-1 rounded-full bg-[#16A34A]"
                    />
                  )}
                </button>
              );
            })}
          </LayoutGroup>
        </nav>
      </motion.div>
    </div>
  );
});

export const MorphingDock = memo(function MorphingDock() {
  const { userRole, activeRoute, navigate } = useAcademicDock();

  if (!userRole || typeof document === 'undefined') return null;
  const items = ROLE_NAV_MAP[userRole];
  if (!items || items.length === 0) return null;

  return createPortal(
    <MorphingDockContent
      userRole={userRole}
      activeRoute={activeRoute}
      navigate={navigate}
    />,
    document.body
  );
});
