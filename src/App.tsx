import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Cloud, User as UserIcon } from 'lucide-react';
import { AnnouncementsDrawer } from './components/AnnouncementsDrawer';
import { AthenaMark } from './components/AthenaMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InteractiveSidebar } from './components/InteractiveSidebar';
import { LoginView } from './components/LoginView';
import { ProfileModal } from './components/ProfileModal';
import { ThemeToggleIcon } from './components/ThemeToggleIcon';
import { AcademicProvider, useAcademic } from './context/AcademicContext';
import { AdminAnalytics } from './pages/admin/AdminAnalytics';
import { AdminCourses } from './pages/admin/AdminCourses';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminSettings } from './pages/admin/AdminSettings';
import { AdminUsers } from './pages/admin/AdminUsers';
import { LecturerAttendance } from './pages/lecturer/LecturerAttendance';
import { LecturerCourses } from './pages/lecturer/LecturerCourses';
import { LecturerGradebook } from './pages/lecturer/LecturerGradebook';
import { LecturerOverview } from './pages/lecturer/LecturerOverview';
import { StudentAttendance } from './pages/student/StudentAttendance';
import { StudentEnroll } from './pages/student/StudentEnroll';
import { StudentGrades } from './pages/student/StudentGrades';
import { StudentOverview } from './pages/student/StudentOverview';
import { StudentSchedule } from './pages/student/StudentSchedule';
import { Role } from './types/academic';
import { SWISS_EASE } from './utils/metrics';

const ROUTE_LABELS: Record<string, string> = {
  '/student/overview': 'Student / Overview',
  '/student/grades': 'Student / Grades',
  '/student/attendance': 'Student / Attendance',
  '/student/schedule': 'Student / Schedule',
  '/student/enroll': 'Student / Add & Drop',
  '/lecturer/overview': 'Lecturer / Overview',
  '/lecturer/gradebook': 'Lecturer / Gradebook',
  '/lecturer/attendance': 'Lecturer / Attendance',
  '/lecturer/courses': 'Lecturer / Courses',
  '/admin/overview': 'Administration / Overview',
  '/admin/users': 'Administration / Users & Roles',
  '/admin/courses': 'Administration / Course Catalog',
  '/admin/analytics': 'Administration / Analytics',
  '/admin/settings': 'Administration / Thresholds & Settings',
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
    case '/admin/users':
      return <AdminUsers />;
    case '/admin/courses':
      return <AdminCourses />;
    case '/admin/analytics':
      return <AdminAnalytics />;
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
            enrollments.filter((e) => e.studentId === currentUser.id).map((e) => e.courseId)
          )
        : currentUser.role === 'lecturer'
        ? new Set(courses.filter((c) => c.lecturerId === currentUser.id).map((c) => c.id))
        : new Set(courses.map((c) => c.id));

    return announcements.filter((a) => {
      const visible =
        currentUser.role === 'admin' ||
        a.scope === 'all' ||
        (a.scope === 'department' && a.targetId === currentUser.department) ||
        (a.scope === 'course' && myCourseIds.has(a.targetId));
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
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.42, ease: SWISS_EASE }}
          className="min-h-screen bg-white text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
        >
          <InteractiveSidebar />

          <div className="min-h-screen safe-main-padding">
            {/* Minimalist Monochrome Swiss Top Bar */}
            <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 border-b border-[#E5E5E5] py-4 dark:border-[#262626]">
              <div className="flex min-w-0 items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                <div className="flex items-center gap-2 shrink-0">
                  <AthenaMark size="sm" />
                  <span className="font-display font-semibold tracking-[0.14em] text-[#0A0A0A] dark:text-[#FAFAFA] whitespace-nowrap">
                    ATHENA
                  </span>
                </div>
                <span aria-hidden="true">/</span>
                <span className="truncate">
                  {ROUTE_LABELS[getSafeRouteForRole(activeRoute, currentUser.role)] ?? 'Portal'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={darkMode ? 'Light Mode' : 'Dark Mode'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <ThemeToggleIcon darkMode={darkMode} className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setAnnouncementsOpen(true)}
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
                </button>

                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  aria-label="Open profile and account settings"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <UserIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[96px] truncate sm:max-w-[160px]">
                    {currentUser.name}
                  </span>
                  <span className="hidden items-center gap-1 border-l border-[#E5E5E5] pl-2 font-mono-tabular text-[11px] text-[#737373] sm:inline-flex dark:border-[#262626]">
                    <Cloud className="h-3 w-3" />
                    <span>{cloudSyncStatus === 'connected' ? 'Cloud' : 'Local'}</span>
                  </span>
                </button>
              </div>
            </header>

            {/* Main Dashboard Content Outlet with Page Transition Physics */}
            <main className="mx-auto max-w-[1200px] py-8 pb-16">
              <AnimatePresence mode="wait">
                <motion.div
                  key={getSafeRouteForRole(activeRoute, currentUser.role)}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.42, ease: SWISS_EASE }}
                >
                  {renderRouteView(activeRoute, currentUser.role)}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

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
      <AcademicProvider>
        <AcademicShell />
      </AcademicProvider>
    </ErrorBoundary>
  );
}
