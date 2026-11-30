import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { AlertCircle, Bell, Cloud, User as UserIcon, X } from 'lucide-react';
import { AnnouncementsDrawer } from './components/AnnouncementsDrawer';
import { AthenaMark } from './components/AthenaMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchBar } from './components/GlobalSearchBar';
import { LoginView } from './components/LoginView';
import { MorphingDock } from './components/MorphingDock';
import { ProfileModal } from './components/ProfileModal';
import { SWISS_TAP_TRANSITION, SWISS_TAP_WHILE_TAP } from './components/SwissMotion';
import { ThemeToggleIcon } from './components/ThemeToggleIcon';
import { AcademicProvider, useAcademic } from './context/AcademicContext';
import { triggerHaptic } from './utils/haptics';
import { AdminAdmissions } from './pages/admin/AdminAdmissions';
import { AdminAnalytics } from './pages/admin/AdminAnalytics';
import { AdminCourses } from './pages/admin/AdminCourses';
import { AdminGovernance } from './pages/admin/AdminGovernance';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminSettings } from './pages/admin/AdminSettings';
import { AdminUsers } from './pages/admin/AdminUsers';
import { LecturerAttendance } from './pages/lecturer/LecturerAttendance';
import { LecturerCourses } from './pages/lecturer/LecturerCourses';
import { LecturerGradebook } from './pages/lecturer/LecturerGradebook';
import { LecturerOverview } from './pages/lecturer/LecturerOverview';
import { StudentAttendance } from './pages/student/StudentAttendance';
import { StudentEnroll } from './pages/student/StudentEnroll';
import { StudentFinancials } from './pages/student/StudentFinancials';
import { StudentGrades } from './pages/student/StudentGrades';
import { StudentOverview } from './pages/student/StudentOverview';
import { StudentSchedule } from './pages/student/StudentSchedule';
import { Role } from './types/academic';
import { SWISS_EASE } from './utils/metrics';

const SHELL_EXIT = { opacity: 0 } as const;
const SHELL_EXIT_TRANSITION = { duration: 0.25, ease: SWISS_EASE } as const;
const CONTENT_INITIAL = { opacity: 0 } as const;
const CONTENT_ANIMATE = { opacity: 1 } as const;
const CONTENT_TRANSITION = { duration: 0.32, ease: SWISS_EASE } as const;
const ROUTE_INITIAL = { opacity: 0, y: 8 } as const;
const ROUTE_ANIMATE = { opacity: 1, y: 0 } as const;
const ROUTE_EXIT = { opacity: 0, y: -6 } as const;
const ROUTE_TRANSITION = { duration: 0.18, ease: SWISS_EASE } as const;

const ROUTE_LABELS: Record<string, string> = {
  '/student/overview': 'Student / Overview',
  '/student/grades': 'Student / Grades',
  '/student/attendance': 'Student / Attendance',
  '/student/schedule': 'Student / Schedule',
  '/student/enroll': 'Student / Add & Drop',
  '/student/financials': 'Student / Billing & Holds',
  '/lecturer/overview': 'Faculty / Overview',
  '/lecturer/gradebook': 'Faculty / Gradebook',
  '/lecturer/attendance': 'Faculty / Attendance',
  '/lecturer/courses': 'Faculty / Courses & Grading',
  '/admin/overview': 'Registrar / Overview',
  '/admin/admissions': 'Registrar / Admissions',
  '/admin/users': 'Registrar / Users & Roles',
  '/admin/courses': 'Registrar / Course Catalog',
  '/admin/analytics': 'Registrar / Analytics',
  '/admin/governance': 'Registrar / Governance & Audit',
  '/admin/settings': 'Registrar / Terms & Rules',
};

function getSafeRouteForRole(route: string, role: Role): string {
  if (route.startsWith(`/${role}/`) && ROUTE_LABELS[route]) {
    return route;
  }
  return `/${role}/overview`;
}

function renderRouteView(route: string, role: Role) {
  const safeRoute = getSafeRouteForRole(route, role);
  switch (safeRoute) {
    case '/student/overview':
      return <StudentOverview />;
    case '/student/grades':
      return <StudentGrades />;
    case '/student/attendance':
      return <StudentAttendance />;
    case '/student/schedule':
      return <StudentSchedule />;
    case '/student/enroll':
      return <StudentEnroll />;
    case '/student/financials':
      return <StudentFinancials />;
    case '/lecturer/overview':
      return <LecturerOverview />;
    case '/lecturer/gradebook':
      return <LecturerGradebook />;
    case '/lecturer/attendance':
      return <LecturerAttendance />;
    case '/lecturer/courses':
      return <LecturerCourses />;
    case '/admin/overview':
      return <AdminOverview />;
    case '/admin/admissions':
      return <AdminAdmissions />;
    case '/admin/users':
      return <AdminUsers />;
    case '/admin/courses':
      return <AdminCourses />;
    case '/admin/analytics':
      return <AdminAnalytics />;
    case '/admin/governance':
      return <AdminGovernance />;
    case '/admin/settings':
      return <AdminSettings />;
    default:
      return role === 'admin' ? (
        <AdminOverview />
      ) : role === 'lecturer' ? (
        <LecturerOverview />
      ) : (
        <StudentOverview />
      );
  }
}

function AcademicShell() {
  const {
    currentUser,
    activeRoute,
    cloudSyncStatus,
    lastErrorBanner,
    clearErrorBanner,
    courses,
    enrollments,
    announcements,
    readAnnouncementIds,
    darkMode,
    toggleDarkMode,
  } = useAcademic();

  const [announcementsOpen, setAnnouncementsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const unreadCount = useMemo(() => {
    if (!currentUser) return 0;
    const myCourseIds =
      currentUser.role === 'student'
        ? new Set(
            enrollments
              .filter((e) => e.studentId === currentUser.id && e.status === 'enrolled')
              .map((e) => e.courseId)
          )
        : currentUser.role === 'lecturer'
        ? new Set(courses.filter((c) => c.lecturerId === currentUser.id).map((c) => c.id))
        : new Set(courses.map((c) => c.id));

    return announcements.filter((a) => {
      const visible =
        currentUser.role === 'admin' ||
        a.scope === 'all' ||
        (a.scope === 'department' && a.targetId === currentUser.department) ||
        (a.scope === 'course' && myCourseIds.has(a.targetId)) ||
        (a.scope === 'direct' && (a.targetId === currentUser.id || a.authorId === currentUser.id));
      return visible && !readAnnouncementIds.has(a.id);
    }).length;
  }, [currentUser, enrollments, courses, announcements, readAnnouncementIds]);

  return (
    <AnimatePresence mode="wait">
      {!currentUser ? (
        <LoginView key="login-view" />
      ) : (
        <motion.div
          key="dashboard-shell"
          exit={SHELL_EXIT}
          transition={SHELL_EXIT_TRANSITION}
          className="min-h-screen bg-white text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#0A0A0A] focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-white dark:focus:bg-[#FAFAFA] dark:focus:text-[#0A0A0A]"
          >
            Skip to main content
          </a>

          <motion.div
            initial={CONTENT_INITIAL}
            animate={CONTENT_ANIMATE}
            transition={CONTENT_TRANSITION}
            className="min-h-screen safe-main-padding"
          >
            {/* Minimalist Monochrome Swiss Top Bar */}
            <header className="relative mx-auto flex max-w-[1200px] items-center justify-between gap-2.5 border-b border-[#E5E5E5] py-4 md:gap-4 dark:border-[#262626] print:hidden">
              <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-[#737373] md:max-w-[260px] md:flex-initial lg:max-w-[320px] dark:text-[#A3A3A3]">
                <div className="flex shrink-0 items-center gap-2">
                  <AthenaMark size="sm" />
                  <span className="font-display font-semibold tracking-[0.14em] text-[#0A0A0A] whitespace-nowrap dark:text-[#FAFAFA]">
                    ATHENA
                  </span>
                </div>
                <span aria-hidden="true">/</span>
                <span className="truncate">
                  {ROUTE_LABELS[getSafeRouteForRole(activeRoute, currentUser.role)] ?? 'Portal'}
                </span>
              </div>

              <GlobalSearchBar
                onOpenAlerts={() => {
                  triggerHaptic('heavy');
                  setAnnouncementsOpen(true);
                }}
                onOpenProfile={() => {
                  triggerHaptic('heavy');
                  setProfileOpen(true);
                }}
              />

              <div className="flex shrink-0 items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={darkMode ? 'Light Mode' : 'Dark Mode'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <ThemeToggleIcon darkMode={darkMode} className="h-3.5 w-3.5" />
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => {
                    triggerHaptic('heavy');
                    setAnnouncementsOpen(true);
                  }}
                  aria-label="Open announcements and alerts"
                  className="relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Alerts</span>
                  {unreadCount > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono-tabular text-[10px] font-semibold text-white">
                      {unreadCount}
                    </span>
                  )}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => {
                    triggerHaptic('heavy');
                    setProfileOpen(true);
                  }}
                  aria-label="Open profile and account settings"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <UserIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[96px] truncate sm:max-w-[160px]">
                    {currentUser.name}
                  </span>
                  <span className="hidden items-center gap-1 border-l border-[#E5E5E5] pl-2 font-mono-tabular text-[11px] text-[#737373] sm:inline-flex dark:border-[#262626]">
                    <Cloud className="h-3 w-3" />
                    <span>{cloudSyncStatus === 'connected' ? 'Cloud' : 'Sandbox'}</span>
                  </span>
                </motion.button>
              </div>
            </header>

            {lastErrorBanner && (
              <div
                role="alert"
                className="mx-auto mt-4 flex max-w-[1200px] items-center justify-between gap-3 rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-2.5 text-xs text-[#DC2626]"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{lastErrorBanner}</span>
                </div>
                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={clearErrorBanner}
                  aria-label="Dismiss error banner"
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#DC2626]/10"
                >
                  <X className="h-3.5 w-3.5" />
                </motion.button>
              </div>
            )}

            {/* Main Dashboard Content Outlet with Page Transition Physics */}
            <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1200px] py-8 pb-24 focus:outline-none">
              <AnimatePresence mode="wait">
                <motion.div
                  key={getSafeRouteForRole(activeRoute, currentUser.role)}
                  initial={ROUTE_INITIAL}
                  animate={ROUTE_ANIMATE}
                  exit={ROUTE_EXIT}
                  transition={ROUTE_TRANSITION}
                >
                  {renderRouteView(activeRoute, currentUser.role)}
                </motion.div>
              </AnimatePresence>
            </main>
          </motion.div>

          <AnnouncementsDrawer
            open={announcementsOpen}
            onClose={() => setAnnouncementsOpen(false)}
          />
          <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AcademicProvider>
          <AcademicShell />
          <MorphingDock />
        </AcademicProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
