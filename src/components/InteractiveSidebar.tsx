import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, PanInfo } from 'framer-motion';
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  PlusSquare,
  SlidersHorizontal,
  Sun,
  Users,
} from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { Role } from '../types/academic';
import { SWISS_EASE } from '../utils/metrics';
import { AthenaMark } from './AthenaMark';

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
  ],
  lecturer: [
    { route: '/lecturer/overview', label: 'Overview', icon: LayoutGrid },
    { route: '/lecturer/gradebook', label: 'Gradebook', icon: BookOpenCheck },
    { route: '/lecturer/attendance', label: 'Attendance', icon: ClipboardCheck },
    { route: '/lecturer/courses', label: 'Courses', icon: Layers },
  ],
  admin: [
    { route: '/admin/overview', label: 'Overview', icon: LayoutGrid },
    { route: '/admin/users', label: 'Users & Roles', shortLabel: 'Users', icon: Users },
    { route: '/admin/courses', label: 'Course Catalog', shortLabel: 'Catalog', icon: BookOpen },
    { route: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { route: '/admin/settings', label: 'Thresholds', shortLabel: 'Settings', icon: SlidersHorizontal },
  ],
};

export function InteractiveSidebar() {
  const { currentUser, activeRoute, navigate, logout, darkMode, toggleDarkMode } = useAcademic();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubRoute, setScrubRoute] = useState<string | null>(null);

  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const holdTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const scrubActiveRef = useRef(false);
  const scrubRouteRef = useRef<string | null>(null);
  const suppressNextClickRef = useRef(false);

  const navItems = useMemo(() => {
    if (!currentUser) return [];
    return ROLE_NAV_MAP[currentUser.role] ?? [];
  }, [currentUser]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  // Lock page scroll while Gesture 2 (bubble scrubbing) is active
  useEffect(() => {
    if (!isScrubbing) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [isScrubbing]);

  // Collapse on Escape or click/touch outside on main canvas
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isExpanded) {
        setIsExpanded(false);
      }
    };
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (!isExpanded) return;
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isExpanded]);

  const findRouteAtClientPoint = useCallback(
    (clientX: number, clientY: number): string | null => {
      const hitEl = document.elementFromPoint(clientX, clientY);
      const navButton = hitEl?.closest<HTMLElement>('[data-nav-route]');
      const directRoute = navButton?.dataset.navRoute;
      if (directRoute && navItems.some((item) => item.route === directRoute)) {
        return directRoute;
      }

      let matchedRoute: string | null = null;
      let minDist = Infinity;

      for (const item of navItems) {
        const el = itemRefs.current[item.route];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          return item.route;
        }
        const center = rect.top + rect.height / 2;
        const dist = Math.abs(clientY - center);
        if (dist < minDist) {
          minDist = dist;
          matchedRoute = item.route;
        }
      }
      return matchedRoute;
    },
    [navItems]
  );

  // Global listeners while pointer is held down for Gesture 2 (Bubble Scrubbing)
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      if (pointerStartRef.current && !scrubActiveRef.current) {
        const dx = Math.abs(e.clientX - pointerStartRef.current.x);
        if (dx > 14) {
          clearHoldTimer();
          pointerStartRef.current = null;
        }
      }

      if (!scrubActiveRef.current) return;
      const hoveredRoute = findRouteAtClientPoint(e.clientX, e.clientY);
      if (hoveredRoute && hoveredRoute !== scrubRouteRef.current) {
        scrubRouteRef.current = hoveredRoute;
        setScrubRoute(hoveredRoute);
      }
    };

    const handleWindowPointerUp = () => {
      clearHoldTimer();
      pointerStartRef.current = null;

      if (scrubActiveRef.current) {
        const target = scrubRouteRef.current;
        scrubActiveRef.current = false;
        setIsScrubbing(false);
        setScrubRoute(null);
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);

        if (target) {
          navigate(target);
        }
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [clearHoldTimer, findRouteAtClientPoint, navigate]);

  const handleNavPointerDown = (route: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    clearHoldTimer();
    pointerStartRef.current = { x: e.clientX, y: e.clientY };

    holdTimerRef.current = window.setTimeout(() => {
      scrubActiveRef.current = true;
      scrubRouteRef.current = route;
      setIsScrubbing(true);
      setScrubRoute(route);
    }, 180);
  };

  const handleNavClick = (route: string) => {
    if (suppressNextClickRef.current) return;
    navigate(route);
  };

  const handlePan = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (scrubActiveRef.current) return;
    if (info.offset.x > 30 && !isExpanded) {
      setIsExpanded(true);
    } else if (info.offset.x < -30 && isExpanded) {
      setIsExpanded(false);
    }
  };

  const handlePanEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (scrubActiveRef.current) return;
    if (info.offset.x > 30) {
      setIsExpanded(true);
    } else if (info.offset.x < -30) {
      setIsExpanded(false);
    }
  };

  if (!currentUser) return null;

  const highlightedRoute = isScrubbing && scrubRoute ? scrubRoute : activeRoute;

  return (
    <motion.aside
      ref={sidebarRef}
      aria-label="Primary Navigation"
      initial={false}
      animate={{ width: isExpanded ? 220 : 64 }}
      transition={{ duration: 0.45, ease: SWISS_EASE }}
      onPan={handlePan}
      onPanEnd={handlePanEnd}
      className="fixed left-3 top-4 bottom-4 z-40 flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FAFAFA]/95 py-4 backdrop-blur-md select-none dark:border-[#262626] dark:bg-[#141414]/95"
      style={{ touchAction: 'none' }}
    >
      {/* Subtle right-edge drag handle to avoid OS edge-back swipe conflicts */}
      <button
        type="button"
        aria-label={isExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
        onClick={() => setIsExpanded((prev) => !prev)}
        title={isExpanded ? 'Slide left or click to collapse' : 'Slide right or click to expand'}
        className="group absolute -right-3 top-1/2 -translate-y-1/2 flex h-20 w-6 items-center justify-center cursor-ew-resize focus:outline-none"
        style={{ touchAction: 'none' }}
      >
        <span className="h-10 w-[3px] rounded-full bg-[#D4D4D4] transition-colors group-hover:bg-[#0A0A0A] dark:bg-[#404040] dark:group-hover:bg-[#FAFAFA]" />
      </button>

      {/* Top Monogram + Nav Items */}
      <div className="flex flex-col gap-6 px-2">
        {/* Monogram Header */}
        <div className="flex h-10 items-center px-2">
          <AthenaMark size="md" />
          <motion.div
            initial={false}
            animate={{
              opacity: isExpanded ? 1 : 0,
              x: isExpanded ? 0 : -8,
            }}
            transition={{ duration: 0.45, ease: SWISS_EASE }}
            className={`ml-3 overflow-hidden whitespace-nowrap ${
              isExpanded ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <span className="font-display text-sm font-semibold tracking-[0.16em] text-[#0A0A0A] dark:text-[#FAFAFA]">
              ATHENA
            </span>
          </motion.div>
        </div>

        {/* Navigation List */}
        <nav className="relative flex flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.route;
            const isHighlighted = highlightedRoute === item.route;

            return (
              <div key={item.route} className="relative">
                <button
                  ref={(el) => {
                    itemRefs.current[item.route] = el;
                  }}
                  data-nav-route={item.route}
                  type="button"
                  onPointerDown={(e) => handleNavPointerDown(item.route, e)}
                  onClick={() => handleNavClick(item.route)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={item.label}
                  style={{ touchAction: 'none' }}
                  className={`relative flex h-11 w-full items-center rounded-lg px-[14px] text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
                    isHighlighted
                      ? 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {/* Normal Resting Active Indicator Pill (when not actively bubble scrubbing) */}
                  {isActive && !isScrubbing && (
                    <motion.span
                      layoutId="frosted-nav-bubble"
                      transition={{ duration: 0.45, ease: SWISS_EASE }}
                      className="pointer-events-none absolute inset-0 rounded-lg border border-black/15 bg-black/10 backdrop-blur-md dark:border-white/20 dark:bg-white/15"
                    />
                  )}

                  {/* Gesture 2 Floating Frosted Bubble Capsule */}
                  {isScrubbing && isHighlighted && (
                    <motion.div
                      layoutId="frosted-nav-bubble"
                      initial={{ scale: 1 }}
                      animate={{ scale: 1.03 }}
                      transition={{ duration: 0.45, ease: SWISS_EASE }}
                      className="pointer-events-none absolute left-0 top-0 z-50 flex h-11 min-w-[196px] items-center rounded-xl border border-black/15 bg-white/85 px-[14px] shadow-xl backdrop-blur-xl dark:border-white/20 dark:bg-neutral-900/85"
                    >
                      <Icon className="h-5 w-5 shrink-0 text-[#0A0A0A] dark:text-[#FAFAFA]" strokeWidth={1.85} />
                      <span className="ml-3 whitespace-nowrap text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {item.label}
                      </span>
                    </motion.div>
                  )}

                  <span className="pointer-events-none relative z-10 flex w-full items-center overflow-hidden">
                    <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                    <motion.span
                      initial={false}
                      animate={{
                        opacity: isExpanded ? 1 : 0,
                        x: isExpanded ? 0 : -6,
                      }}
                      transition={{ duration: 0.45, ease: SWISS_EASE }}
                      className={`ml-3 whitespace-nowrap text-sm font-medium ${
                        isExpanded ? 'pointer-events-auto' : 'pointer-events-none'
                      }`}
                    >
                      {item.label}
                    </motion.span>
                  </span>
                </button>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls: Theme Toggle & Sign Out */}
      <div className="flex flex-col gap-1.5 border-t border-[#E5E5E5] px-2 pt-3 dark:border-[#262626]">
        <button
          type="button"
          onClick={toggleDarkMode}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          title={darkMode ? 'Light Mode' : 'Dark Mode'}
          className="flex h-10 w-full items-center overflow-hidden rounded-lg px-[14px] text-[#737373] transition-colors hover:bg-black/5 hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
        >
          {darkMode ? (
            <Sun className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          ) : (
            <Moon className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          )}
          <motion.span
            initial={false}
            animate={{
              opacity: isExpanded ? 1 : 0,
              x: isExpanded ? 0 : -6,
            }}
            transition={{ duration: 0.45, ease: SWISS_EASE }}
            className="ml-3 whitespace-nowrap text-sm font-medium"
          >
            {darkMode ? 'Light Mode' : 'Dark Mode'}
          </motion.span>
        </button>

        <button
          type="button"
          onClick={logout}
          aria-label="Sign Out"
          title="Sign Out"
          className="flex h-10 w-full items-center overflow-hidden rounded-lg px-[14px] text-[#737373] transition-colors hover:bg-black/5 hover:text-[#DC2626] dark:text-[#A3A3A3] dark:hover:bg-white/10 dark:hover:text-[#DC2626]"
        >
          <LogOut className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <motion.span
            initial={false}
            animate={{
              opacity: isExpanded ? 1 : 0,
              x: isExpanded ? 0 : -6,
            }}
            transition={{ duration: 0.45, ease: SWISS_EASE }}
            className="ml-3 overflow-hidden whitespace-nowrap text-sm font-medium"
          >
            Sign Out
          </motion.span>
        </button>
      </div>
    </motion.aside>
  );
}
