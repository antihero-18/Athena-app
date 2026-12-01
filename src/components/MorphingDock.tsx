import React, { memo, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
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
import { AnimatedBackground } from './core/animated-background';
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

const ANIMATED_BG_TRANSITION = {
  type: 'spring',
  bounce: 0.2,
  duration: 0.3,
} as const;

const REDUCED_TRANSITION = { duration: 0.01 } as const;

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
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const navItems = useMemo(() => ROLE_NAV_MAP[userRole] ?? [], [userRole]);

  const activeIndex = useMemo(() => {
    const idx = navItems.findIndex((item) => item.route === activeRoute);
    return idx >= 0 ? idx : 0;
  }, [navItems, activeRoute]);

  const activeItem = navItems[activeIndex] ?? navItems[0];

  const handleDockKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (navItems.length === 0) return;
      const currentFocusIdx = buttonRefs.current.findIndex((el) => el === document.activeElement);
      const baseIdx = currentFocusIdx >= 0 ? currentFocusIdx : activeIndex;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = (baseIdx + 1) % navItems.length;
        buttonRefs.current[next]?.focus();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = (baseIdx - 1 + navItems.length) % navItems.length;
        buttonRefs.current[prev]?.focus();
      }
    },
    [navItems.length, activeIndex]
  );

  if (!activeItem) return null;

  return (
    <div className="pointer-events-none fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] inset-x-0 z-50 flex justify-center px-4 print:hidden">
      <nav
        aria-label="Primary Navigation"
        onKeyDown={handleDockKeyDown}
        className="pointer-events-auto relative flex w-full max-w-[min(28rem,calc(100vw-2rem))] select-none items-center justify-between gap-0.5 rounded-[26px] border border-black/10 bg-white/85 p-1.5 backdrop-blur-xl shadow-[0_10px_32px_rgba(10,10,10,0.10)] sm:gap-1 sm:p-2 dark:border-white/15 dark:bg-[#141414]/88 dark:shadow-[0_10px_34px_rgba(0,0,0,0.52)]"
      >
        <AnimatedBackground
          defaultValue={activeRoute}
          enableHover
          transition={prefersReducedMotion ? REDUCED_TRANSITION : ANIMATED_BG_TRANSITION}
          className="rounded-[20px] border border-black/10 bg-black/[0.07] dark:border-white/15 dark:bg-white/[0.12]"
        >
          {navItems.map((item, idx) => {
            const Icon = item.icon;
            const isActive = item.route === activeRoute;

            return (
              <button
                key={item.route}
                ref={(el) => {
                  buttonRefs.current[idx] = el;
                }}
                type="button"
                data-id={item.route}
                data-nav-route={item.route}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => {
                  triggerHaptic('medium');
                  if (item.route !== activeRoute) {
                    navigate(item.route);
                  }
                }}
                className="relative flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-[20px] px-1 text-[#737373] transition-colors duration-300 hover:text-[#0A0A0A] data-[checked=true]:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] sm:h-12 sm:px-1.5 dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA] dark:data-[checked=true]:text-[#FAFAFA] dark:focus-visible:outline-[#FAFAFA]"
              >
                <span className="pointer-events-none flex flex-col items-center justify-center gap-0.5">
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2 : 1.75} />
                  <span className="hidden max-w-full truncate text-[10px] font-medium leading-none sm:block">
                    {item.shortLabel ?? item.label}
                  </span>
                </span>

                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0.5 mx-auto h-1 w-1 rounded-full bg-[#16A34A]"
                  />
                )}
              </button>
            );
          })}
        </AnimatedBackground>
      </nav>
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
