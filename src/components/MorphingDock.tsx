import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
} from 'framer-motion';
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

const DOCK_ENTRANCE_REDUCED_TRANSITION = { duration: 0.12 } as const;

const DOCK_ENTRANCE_INITIAL = { opacity: 0, y: 14, scale: 0.96 } as const;
const DOCK_ENTRANCE_REDUCED_INITIAL = { opacity: 0 } as const;
const DOCK_ENTRANCE_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;

const DOCK_MORPH_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.8,
} as const;

const BUBBLE_SPRING = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
} as const;

const BUBBLE_REDUCED_TRANSITION = { duration: 0.01 } as const;

const PILL_INITIAL = { opacity: 0, scale: 0.94 } as const;
const PILL_ANIMATE = { opacity: 1, scale: 1 } as const;
const PILL_EXIT = { opacity: 0, scale: 0.94 } as const;
const PILL_TRANSITION = { duration: 0.13 } as const;
const PILL_REDUCED_TRANSITION = { duration: 0.08 } as const;

const ROW_INITIAL = { opacity: 0 } as const;
const ROW_ANIMATE = { opacity: 1 } as const;
const ROW_EXIT = { opacity: 0 } as const;
const ROW_TRANSITION = { duration: 0.14 } as const;
const ROW_REDUCED_TRANSITION = { duration: 0.08 } as const;

const ICON_LIFTED_ANIMATE = { scale: 1.18, y: -3 } as const;
const ICON_REST_ANIMATE = { scale: 1, y: 0 } as const;

const FLOATING_CONTAINER_STYLE = {
  willChange: 'transform',
  transform: 'translateZ(0)',
} as const;

const translateZTransformTemplate = (_latest: unknown, generatedTransform: string) =>
  generatedTransform && generatedTransform !== 'none'
    ? `${generatedTransform} translateZ(0)`
    : 'translateZ(0)';

const AUTO_COLLAPSE_MS = 2000;

interface DockMeasurements {
  pillWidth: number;
  pillHeight: number;
  dockWidth: number;
  dockHeight: number;
  slotCenters: number[];
}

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

  const [isExpanded, setIsExpanded] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [measurements, setMeasurements] = useState<DockMeasurements | null>(null);

  const dockRef = useRef<HTMLElement | null>(null);
  const pillProbeRef = useRef<HTMLDivElement | null>(null);
  const dockProbeRef = useRef<HTMLDivElement | null>(null);
  const probeButtonRefs = useRef<(HTMLDivElement | null)[]>([]);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const measurementsRef = useRef<DockMeasurements | null>(null);

  const collapseTimerRef = useRef<number | null>(null);
  const scrubHoldTimerRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{
    pointerId: number;
    startX: number;
    downAt: number;
    wasExpanded: boolean;
  } | null>(null);
  const isScrubbingRef = useRef(false);
  const hoveredIndexRef = useRef<number | null>(null);
  const pointerInsideRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  const morphProgress = useMotionValue(0);
  const smoothProgress = useSpring(morphProgress, DOCK_MORPH_SPRING);
  const navWidth = useMotionValue<number | string>('auto');
  const navHeight = useMotionValue<number | string>('auto');
  const navRadius = useMotionValue<number>(20);
  const blurClipPath = useMotionValue<string>('inset(0px 0px 0px 0px round 20px)');

  const navItems = useMemo(() => ROLE_NAV_MAP[userRole] ?? [], [userRole]);

  const activeIndex = useMemo(() => {
    const idx = navItems.findIndex((item) => item.route === activeRoute);
    return idx >= 0 ? idx : 0;
  }, [navItems, activeRoute]);

  const activeItem = navItems[activeIndex] ?? navItems[0];

  const applyProgress = useCallback((progress: number) => {
    const m = measurementsRef.current;
    if (!m) return;

    const clamped = Math.max(0, Math.min(1, progress));
    const currentWidth = m.pillWidth + (m.dockWidth - m.pillWidth) * clamped;
    const currentHeight = m.pillHeight + (m.dockHeight - m.pillHeight) * clamped;
    const pillRadius = Math.ceil(m.pillHeight / 2);
    const currentRadius = pillRadius + (26 - pillRadius) * clamped;

    const layerWidth = Math.max(m.dockWidth, m.pillWidth);
    const layerHeight = Math.max(m.dockHeight, m.pillHeight);
    const horizInset = Math.max(0, (layerWidth - currentWidth) / 2);
    const topInset = Math.max(0, layerHeight - currentHeight);

    navWidth.set(currentWidth);
    navHeight.set(currentHeight);
    navRadius.set(currentRadius);
    blurClipPath.set(
      `inset(${topInset.toFixed(2)}px ${horizInset.toFixed(2)}px 0px ${horizInset.toFixed(2)}px round ${currentRadius.toFixed(2)}px)`
    );
  }, [navWidth, navHeight, navRadius, blurClipPath]);

  useMotionValueEvent(smoothProgress, 'change', applyProgress);

  const measureSizes = useCallback(() => {
    const pillEl = pillProbeRef.current;
    const dockEl = dockProbeRef.current;
    if (!pillEl || !dockEl) return;

    const pillRect = pillEl.getBoundingClientRect();
    const dockRect = dockEl.getBoundingClientRect();
    if (pillRect.width <= 0 || dockRect.width <= 0) return;

    const centers = navItems.map((_, idx) => {
      const btnEl = probeButtonRefs.current[idx];
      if (!btnEl) {
        return ((idx + 0.5) / Math.max(1, navItems.length)) * dockRect.width;
      }
      const btnRect = btnEl.getBoundingClientRect();
      return btnRect.left - dockRect.left + btnRect.width / 2;
    });

    const next: DockMeasurements = {
      pillWidth: Math.ceil(pillRect.width),
      pillHeight: Math.ceil(pillRect.height),
      dockWidth: Math.ceil(dockRect.width),
      dockHeight: Math.ceil(dockRect.height),
      slotCenters: centers,
    };

    measurementsRef.current = next;
    setMeasurements((prev) => {
      if (
        prev &&
        prev.pillWidth === next.pillWidth &&
        prev.pillHeight === next.pillHeight &&
        prev.dockWidth === next.dockWidth &&
        prev.dockHeight === next.dockHeight &&
        prev.slotCenters.length === next.slotCenters.length &&
        prev.slotCenters.every((c, i) => Math.abs(c - next.slotCenters[i]) < 0.5)
      ) {
        return prev;
      }
      return next;
    });
  }, [navItems]);

  useLayoutEffect(() => {
    measureSizes();
  }, [measureSizes, activeItem?.route, activeItem?.label]);

  useLayoutEffect(() => {
    applyProgress(smoothProgress.get());
  }, [measurements, applyProgress, smoothProgress]);

  useEffect(() => {
    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => measureSizes());
      if (pillProbeRef.current) ro.observe(pillProbeRef.current);
      if (dockProbeRef.current) ro.observe(dockProbeRef.current);
      observers.push(ro);
    }

    const handleResize = () => measureSizes();
    window.addEventListener('resize', handleResize);

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measureSizes();
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleResize);
      for (const ro of observers) ro.disconnect();
    };
  }, [measureSizes]);

  useEffect(() => {
    const target = isExpanded ? 1 : 0;
    if (prefersReducedMotion) {
      morphProgress.jump(target);
      smoothProgress.jump(target);
      applyProgress(target);
    } else {
      morphProgress.set(target);
    }
  }, [isExpanded, prefersReducedMotion, morphProgress, smoothProgress, applyProgress]);

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const clearScrubHoldTimer = useCallback(() => {
    if (scrubHoldTimerRef.current !== null) {
      window.clearTimeout(scrubHoldTimerRef.current);
      scrubHoldTimerRef.current = null;
    }
  }, []);

  // Reset transient expansion/scrub state if role changes
  useEffect(() => {
    clearCollapseTimer();
    clearScrubHoldTimer();
    pointerDownRef.current = null;
    isScrubbingRef.current = false;
    hoveredIndexRef.current = null;
    setIsExpanded(false);
    setIsScrubbing(false);
    setHoveredIndex(null);
  }, [userRole, clearCollapseTimer, clearScrubHoldTimer]);

  const scheduleCollapse = useCallback(() => {
    clearCollapseTimer();
    collapseTimerRef.current = window.setTimeout(() => {
      if (isScrubbingRef.current) return;
      setIsExpanded(false);
      setHoveredIndex(null);
      hoveredIndexRef.current = null;
    }, AUTO_COLLAPSE_MS);
  }, [clearCollapseTimer]);

  const resolveSlotIndex = useCallback(
    (clientX: number): number => {
      if (navItems.length === 0) return 0;
      const el = dockRef.current;
      if (!el) return activeIndex;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return activeIndex;

      const m = measurementsRef.current;
      if (m && m.slotCenters.length === navItems.length) {
        const dockLeft = rect.left + rect.width / 2 - m.dockWidth / 2;
        const localX = clientX - dockLeft;
        let closestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < m.slotCenters.length; i += 1) {
          const dist = Math.abs(localX - m.slotCenters[i]);
          if (dist < minDist) {
            minDist = dist;
            closestIdx = i;
          }
        }
        return closestIdx;
      }

      const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 0.9999);
      return Math.min(navItems.length - 1, Math.max(0, Math.floor(ratio * navItems.length)));
    },
    [navItems.length, activeIndex]
  );

  const triggerSlotHaptic = useCallback(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(6);
    }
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

  useEffect(() => {
    return () => {
      clearCollapseTimer();
      clearScrubHoldTimer();
    };
  }, [clearCollapseTimer, clearScrubHoldTimer]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isExpanded) {
        clearCollapseTimer();
        setIsExpanded(false);
        setIsScrubbing(false);
        isScrubbingRef.current = false;
        setHoveredIndex(null);
        hoveredIndexRef.current = null;
      }
    };

    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (!isExpanded) return;
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        clearCollapseTimer();
        setIsExpanded(false);
        setIsScrubbing(false);
        isScrubbingRef.current = false;
        setHoveredIndex(null);
        hoveredIndexRef.current = null;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isExpanded, clearCollapseTimer]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch' && e.button !== 0) return;

      clearCollapseTimer();
      clearScrubHoldTimer();

      const wasExpanded = isExpanded;
      if (!wasExpanded) {
        setIsExpanded(true);
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events where pointerId cannot be captured
      }

      pointerDownRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        downAt: performance.now(),
        wasExpanded,
      };

      if (wasExpanded) {
        const idx = resolveSlotIndex(e.clientX);
        isScrubbingRef.current = true;
        setIsScrubbing(true);
        hoveredIndexRef.current = idx;
        setHoveredIndex(idx);
      } else {
        scrubHoldTimerRef.current = window.setTimeout(() => {
          if (!pointerDownRef.current) return;
          const idx = resolveSlotIndex(pointerDownRef.current.startX);
          isScrubbingRef.current = true;
          setIsScrubbing(true);
          hoveredIndexRef.current = idx;
          setHoveredIndex(idx);
          triggerSlotHaptic();
        }, 140);
      }
    },
    [clearCollapseTimer, clearScrubHoldTimer, isExpanded, resolveSlotIndex, triggerSlotHaptic]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (pointerDownRef.current) {
        clearCollapseTimer();
        const dx = Math.abs(e.clientX - pointerDownRef.current.startX);

        if (!isScrubbingRef.current && dx > 6) {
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

      if (isExpanded && e.pointerType === 'mouse') {
        clearCollapseTimer();
        const nextIdx = resolveSlotIndex(e.clientX);
        updateScrubSlot(nextIdx, false);
      }
    },
    [
      clearCollapseTimer,
      clearScrubHoldTimer,
      isExpanded,
      resolveSlotIndex,
      triggerSlotHaptic,
      updateScrubSlot,
    ]
  );

  const finishPointerInteraction = useCallback(
    (e: React.PointerEvent<HTMLElement>, commit: boolean) => {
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
        const elapsed = performance.now() - downState.downAt;
        const dx = Math.abs(e.clientX - downState.startX);
        const shouldCommit = downState.wasExpanded || wasScrubbing || dx > 6 || elapsed >= 140;

        if (shouldCommit) {
          const finalIndex =
            hoveredIndexRef.current !== null ? hoveredIndexRef.current : resolveSlotIndex(e.clientX);
          const targetItem = navItems[finalIndex];
          if (targetItem && targetItem.route !== activeRoute) {
            navigate(targetItem.route);
          }
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 120);
        }
      }

      if (!pointerInsideRef.current) {
        setHoveredIndex(null);
        hoveredIndexRef.current = null;
      }

      scheduleCollapse();
    },
    [clearScrubHoldTimer, resolveSlotIndex, navItems, activeRoute, navigate, scheduleCollapse]
  );

  const handleMouseEnter = useCallback(() => {
    pointerInsideRef.current = true;
    clearCollapseTimer();
    setIsExpanded(true);
  }, [clearCollapseTimer]);

  const handleMouseLeave = useCallback(() => {
    pointerInsideRef.current = false;
    if (!pointerDownRef.current) {
      setHoveredIndex(null);
      hoveredIndexRef.current = null;
      scheduleCollapse();
    }
  }, [scheduleCollapse]);

  const handleFocusCapture = useCallback(() => {
    clearCollapseTimer();
    setIsExpanded(true);
  }, [clearCollapseTimer]);

  const handleBlurCapture = useCallback(
    (e: React.FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        scheduleCollapse();
      }
    },
    [scheduleCollapse]
  );

  const handleDockKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (!isExpanded || navItems.length === 0) return;
      const currentFocusIdx = buttonRefs.current.findIndex((el) => el === document.activeElement);
      const baseIdx = currentFocusIdx >= 0 ? currentFocusIdx : activeIndex;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        clearCollapseTimer();
        const next = (baseIdx + 1) % navItems.length;
        buttonRefs.current[next]?.focus();
        setHoveredIndex(next);
        hoveredIndexRef.current = next;
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        clearCollapseTimer();
        const prev = (baseIdx - 1 + navItems.length) % navItems.length;
        buttonRefs.current[prev]?.focus();
        setHoveredIndex(prev);
        hoveredIndexRef.current = prev;
      }
    },
    [isExpanded, navItems.length, activeIndex, clearCollapseTimer]
  );

  const highlightedIndex = hoveredIndex !== null ? hoveredIndex : activeIndex;

  const tooltipOffsetX = useMemo(() => {
    if (!measurements || measurements.slotCenters.length === 0) return 0;
    const center = measurements.slotCenters[highlightedIndex] ?? measurements.dockWidth / 2;
    const rawOffset = center - measurements.dockWidth / 2;
    const maxOffset = Math.max(0, measurements.dockWidth / 2 - 42);
    return Math.min(maxOffset, Math.max(-maxOffset, rawOffset));
  }, [measurements, highlightedIndex]);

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

  const staticBlurLayerStyle = useMemo(
    () =>
      measurements
        ? {
            width: Math.max(measurements.dockWidth, measurements.pillWidth),
            height: Math.max(measurements.dockHeight, measurements.pillHeight),
            clipPath: blurClipPath,
            willChange: 'transform, clip-path',
            transform: 'translateZ(0)',
          }
        : {
            willChange: 'transform, clip-path',
            transform: 'translateZ(0)',
          },
    [measurements, blurClipPath]
  );

  const dockNavStyle = useMemo(
    () => ({
      width: navWidth,
      height: navHeight,
      borderRadius: navRadius,
      willChange: 'transform',
      transform: 'translateZ(0)',
    }),
    [navWidth, navHeight, navRadius]
  );

  if (!activeItem) return null;

  const ActiveIcon = activeItem.icon;
  const highlightedRoute = navItems[highlightedIndex]?.route ?? activeRoute;
  const scrubTooltipItem =
    isExpanded && (isScrubbing || hoveredIndex !== null)
      ? navItems[highlightedIndex] ?? null
      : null;

  return (
    <div className="morphing-dock-layer pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-3 print:hidden">
      {/* Off-flow unscaled probes to measure exact pill & expanded dock dimensions without FLIP distortion */}
      <div
        aria-hidden="true"
        className="pointer-events-none invisible fixed inset-x-0 bottom-0 flex justify-center"
      >
        <div
          ref={pillProbeRef}
          className="inline-flex items-center gap-2.5 whitespace-nowrap border border-transparent px-4 py-2.5"
        >
          <span className="h-2 w-2 shrink-0" />
          <ActiveIcon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          <span className="font-display text-xs font-semibold tracking-tight">
            {activeItem.label}
          </span>
        </div>

        <div
          ref={dockProbeRef}
          className="inline-flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 border border-transparent px-1.5 py-1.5 sm:gap-1 sm:px-2 sm:py-2"
        >
          {navItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={item.route}
                ref={(el) => {
                  probeButtonRefs.current[idx] = el;
                }}
                className="flex h-11 min-w-[44px] items-center justify-center px-2 sm:h-11 sm:min-w-[56px] sm:gap-1.5 sm:px-3"
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                  <span className="hidden whitespace-nowrap text-xs font-medium sm:inline">
                    {item.shortLabel ?? item.label}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Smooth dashboard load entrance + GPU-promoted floating pill container */}
      <motion.div
        initial={prefersReducedMotion ? DOCK_ENTRANCE_REDUCED_INITIAL : DOCK_ENTRANCE_INITIAL}
        animate={DOCK_ENTRANCE_ANIMATE}
        transition={prefersReducedMotion ? DOCK_ENTRANCE_REDUCED_TRANSITION : DOCK_ENTRANCE_SPRING}
        transformTemplate={translateZTransformTemplate}
        style={FLOATING_CONTAINER_STYLE}
        className="pointer-events-auto relative flex items-end justify-center"
      >
        {/* Persistent GPU-translated floating scrub tooltip */}
        <div className="pointer-events-none absolute -top-11 inset-x-0 z-20 flex justify-center">
          <AnimatePresence>
            {scrubTooltipItem && (
              <motion.div
                key="dock-scrub-tooltip"
                initial={tooltipInitial}
                animate={tooltipAnimate}
                exit={tooltipExit}
                transition={prefersReducedMotion ? BUBBLE_REDUCED_TRANSITION : BUBBLE_SPRING}
                transformTemplate={translateZTransformTemplate}
                style={FLOATING_CONTAINER_STYLE}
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

        {/* Dedicated static-sized GPU backdrop blur layer clipped via compositor clip-path */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center"
        >
          <motion.div
            style={staticBlurLayerStyle}
            className={`${
              measurements ? 'shrink-0 rounded-[26px]' : 'inset-0 h-full w-full rounded-full'
            } bg-white/85 backdrop-blur-xl dark:bg-[#141414]/88`}
          />
        </div>

        {/* Interactive Foreground Morphing Shell (blur-free to eliminate morph frame drops) */}
        <motion.nav
          ref={dockRef}
          aria-label="Primary Navigation"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerInteraction(e, true)}
          onPointerCancel={(e) => finishPointerInteraction(e, false)}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onFocusCapture={handleFocusCapture}
          onBlurCapture={handleBlurCapture}
          onKeyDown={handleDockKeyDown}
          style={dockNavStyle}
          className="relative z-10 max-w-[calc(100vw-1.5rem)] touch-none select-none overflow-hidden border border-black/10 bg-transparent shadow-[0_10px_32px_rgba(10,10,10,0.10)] dark:border-white/15 dark:shadow-[0_10px_34px_rgba(0,0,0,0.52)]"
        >
          <LayoutGroup id="athena-morphing-dock">
            <AnimatePresence initial={false}>
              {!isExpanded ? (
                /* Static Idle Pill */
                <motion.button
                  key="dock-idle-pill"
                  type="button"
                  initial={PILL_INITIAL}
                  animate={PILL_ANIMATE}
                  exit={PILL_EXIT}
                  transition={prefersReducedMotion ? PILL_REDUCED_TRANSITION : PILL_TRANSITION}
                  onClick={() => {
                    clearCollapseTimer();
                    setIsExpanded(true);
                    scheduleCollapse();
                  }}
                  aria-expanded={false}
                  aria-label={`Open navigation dock. Current page: ${activeItem.label}`}
                  className={`${
                    measurements ? 'absolute inset-0' : 'relative'
                  } flex w-full items-center justify-center gap-2.5 whitespace-nowrap px-4 py-2.5 text-xs font-medium text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:text-[#FAFAFA] dark:focus-visible:outline-[#FAFAFA]`}
                >
                  <span className="relative flex h-2 w-2 shrink-0 items-center justify-center" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#16A34A]/55" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#16A34A]" />
                  </span>
                  <ActiveIcon
                    className="h-4 w-4 shrink-0 text-[#0A0A0A] dark:text-[#FAFAFA]"
                    strokeWidth={1.85}
                  />
                  <span className="font-display text-xs font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {activeItem.label}
                  </span>
                </motion.button>
              ) : (
                /* Expanded Dock Strip (fixed slot geometry for zero-jitter bubble tracking) */
                <motion.div
                  key="dock-expanded-row"
                  initial={ROW_INITIAL}
                  animate={ROW_ANIMATE}
                  exit={ROW_EXIT}
                  transition={prefersReducedMotion ? ROW_REDUCED_TRANSITION : ROW_TRANSITION}
                  className="flex h-full w-full items-center justify-center gap-0.5 px-1.5 py-1.5 sm:gap-1 sm:px-2 sm:py-2"
                >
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
                          clearCollapseTimer();
                          navigate(item.route);
                          scheduleCollapse();
                        }}
                        className={`relative flex h-11 min-w-[44px] items-center justify-center rounded-[20px] px-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] sm:h-11 sm:min-w-[56px] sm:gap-1.5 sm:px-3 dark:focus-visible:outline-[#FAFAFA] ${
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
                          className="pointer-events-none relative z-10 flex items-center gap-1.5"
                        >
                          <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2 : 1.75} />
                          <span className="hidden whitespace-nowrap text-xs font-medium sm:inline">
                            {item.shortLabel ?? item.label}
                          </span>
                        </motion.span>

                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-1 z-10 mx-auto h-1 w-1 rounded-full bg-[#16A34A]"
                          />
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </LayoutGroup>
        </motion.nav>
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
