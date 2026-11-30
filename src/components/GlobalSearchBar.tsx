import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Command,
  Search,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { triggerHaptic } from '../utils/haptics';
import { computeCourseAverage } from '../utils/metrics';
import { SWISS_TAP_TRANSITION, useStableReducedMotion } from './SwissMotion';

export type SearchCategory = 'all' | 'courses' | 'people' | 'schedule' | 'actions';

export type SearchBadge = 'COURSE' | 'STUDENT' | 'LECTURER' | 'SCHEDULE' | 'ACTION';

interface SearchEntry {
  id: string;
  category: Exclude<SearchCategory, 'all'>;
  badge: SearchBadge;
  title: string;
  subtitle: string;
  keywords: string;
  onSelect: () => void;
}

interface GlobalSearchBarProps {
  onOpenAlerts?: () => void;
  onOpenProfile?: () => void;
}

const FILTER_TABS: { key: SearchCategory; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'courses', label: 'Courses' },
  { key: 'people', label: 'People' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'actions', label: 'Actions' },
];

const PANEL_INITIAL = { opacity: 0, y: -6 } as const;
const PANEL_ANIMATE = { opacity: 1, y: 0 } as const;
const PANEL_EXIT = { opacity: 0, y: -6 } as const;
const PANEL_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 } as const;
const PANEL_REDUCED_INITIAL = { opacity: 0 } as const;
const PANEL_REDUCED_ANIMATE = { opacity: 1 } as const;
const PANEL_REDUCED_EXIT = { opacity: 0 } as const;
const PANEL_REDUCED_TRANSITION = { duration: 0.01 } as const;

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const matchIdx = lowerText.indexOf(lowerQuery);
  if (matchIdx === -1) return text;

  const before = text.slice(0, matchIdx);
  const match = text.slice(matchIdx, matchIdx + trimmed.length);
  const after = text.slice(matchIdx + trimmed.length);

  return (
    <>
      {before}
      <mark className="bg-transparent font-semibold text-[#254117] dark:text-[#16A34A]">
        {match}
      </mark>
      {after}
    </>
  );
}

function getBadgeIcon(badge: SearchBadge) {
  switch (badge) {
    case 'COURSE':
      return BookOpen;
    case 'STUDENT':
    case 'LECTURER':
      return UserIcon;
    case 'SCHEDULE':
      return Calendar;
    case 'ACTION':
      return Sparkles;
  }
}

export function GlobalSearchBar({ onOpenAlerts, onOpenProfile }: GlobalSearchBarProps) {
  const prefersReducedMotion = useStableReducedMotion();
  const {
    currentUser,
    courses,
    enrollments,
    users,
    submissions,
    attendanceSessions,
    announcements,
    darkMode,
    navigate,
    openGradebookFor,
    toggleDarkMode,
  } = useAcademic();

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<SearchCategory>('all');
  const [isOpen, setIsOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const closeSearch = useCallback((collapseMobile = true) => {
    setIsOpen(false);
    if (collapseMobile) {
      setMobileExpanded(false);
    }
  }, []);

  // Keyboard shortcut: Cmd/Ctrl + K or '/' focuses search bar cleanly
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      const isSlash = !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/' && !isTypingTarget;

      if (isCmdK || isSlash) {
        e.preventDefault();
        triggerHaptic('light');
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
        setIsOpen(true);
        if (isDesktop) {
          desktopInputRef.current?.focus();
        } else {
          setMobileExpanded(true);
          window.setTimeout(() => mobileInputRef.current?.focus(), 30);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Outside tap dismissal
  useEffect(() => {
    if (!isOpen && !mobileExpanded) return;

    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        closeSearch(true);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [isOpen, mobileExpanded, closeSearch]);

  // Role-aware searchable entries
  const searchEntries = useMemo<SearchEntry[]>(() => {
    if (!currentUser) return [];

    const entries: SearchEntry[] = [];
    const seenIds = new Set<string>();
    const pushEntry = (entry: SearchEntry) => {
      if (seenIds.has(entry.id)) return;
      seenIds.add(entry.id);
      entries.push(entry);
    };

    if (currentUser.role === 'student') {
      const myEnrollments = enrollments.filter(
        (e) => e.studentId === currentUser.id && e.status === 'enrolled'
      );
      const myCourseIds = new Set(myEnrollments.map((e) => e.courseId));
      const myCourses = courses.filter((c) => myCourseIds.has(c.id));

      for (const course of myCourses) {
        const enr = myEnrollments.find((e) => e.courseId === course.id);
        const lecturer = users.find((u) => u.id === course.lecturerId);
        const avg = enr ? computeCourseAverage(enr.scores, course.weights, course.dropLowestLab) : null;
        const rooms = course.schedule.map((s) => s.room).join(', ');

        pushEntry({
          id: `stu-course-${course.id}`,
          category: 'courses',
          badge: 'COURSE',
          title: `${course.code} · ${course.title}`,
          subtitle: `${lecturer?.name ?? 'Faculty'} · ${rooms || course.department}${
            enr?.hasScores && avg !== null ? ` · ${avg}%` : ''
          }`,
          keywords: `${course.code} ${course.title} ${course.department} ${lecturer?.name ?? ''} ${rooms}`,
          onSelect: () => navigate('/student/grades'),
        });

        if (lecturer) {
          pushEntry({
            id: `stu-lec-${lecturer.id}`,
            category: 'people',
            badge: 'LECTURER',
            title: lecturer.name,
            subtitle: `${lecturer.department} · Teaches ${course.code}`,
            keywords: `${lecturer.name} ${lecturer.email} ${lecturer.department} ${course.code} ${course.title}`,
            onSelect: () => navigate('/student/overview'),
          });
        }

        for (let idx = 0; idx < course.schedule.length; idx += 1) {
          const slot = course.schedule[idx];
          pushEntry({
            id: `stu-sched-${course.id}-${idx}`,
            category: 'schedule',
            badge: 'SCHEDULE',
            title: `${course.code} · ${slot.day} ${slot.startTime}–${slot.endTime}`,
            subtitle: `${slot.room} · ${course.title}`,
            keywords: `${course.code} ${course.title} ${slot.day} ${slot.room} ${slot.startTime}`,
            onSelect: () => navigate('/student/schedule'),
          });
        }

        for (const dl of course.deadlines) {
          const sub = enr
            ? submissions.find((s) => s.enrollmentId === enr.id && s.deadlineId === dl.id)
            : undefined;
          const statusLabel = sub?.status ?? enr?.submissionStatus?.[dl.id] ?? 'Pending';
          pushEntry({
            id: `stu-dl-${course.id}-${dl.id}`,
            category: 'courses',
            badge: 'COURSE',
            title: `${dl.title} (${course.code})`,
            subtitle: `${dl.type} · Due ${dl.dueDate} · ${statusLabel}`,
            keywords: `${dl.title} ${dl.type} ${dl.dueDate} ${course.code} ${statusLabel}`,
            onSelect: () => navigate('/student/overview'),
          });
        }
      }

      pushEntry({
        id: 'act-stu-qr',
        category: 'actions',
        badge: 'ACTION',
        title: 'Open QR Check-In',
        subtitle: 'Scan or enter lecture attendance session code',
        keywords: 'qr check in attendance scan code lecture',
        onSelect: () => navigate('/student/attendance'),
      });
      pushEntry({
        id: 'act-stu-sched',
        category: 'actions',
        badge: 'ACTION',
        title: 'View Schedule',
        subtitle: 'Inspect weekly timetable and room assignments',
        keywords: 'schedule timetable calendar rooms week',
        onSelect: () => navigate('/student/schedule'),
      });
      pushEntry({
        id: 'act-stu-grades',
        category: 'actions',
        badge: 'ACTION',
        title: 'View Grades & GPA',
        subtitle: 'Review midterm, lab, project, and final scores',
        keywords: 'grades gpa transcript scores assessment',
        onSelect: () => navigate('/student/grades'),
      });
    } else if (currentUser.role === 'lecturer') {
      const myCourses = courses.filter((c) => c.lecturerId === currentUser.id);
      const myCourseIds = new Set(myCourses.map((c) => c.id));

      for (const course of myCourses) {
        const rooms = course.schedule.map((s) => s.room).join(', ');
        pushEntry({
          id: `lec-course-${course.id}`,
          category: 'courses',
          badge: 'COURSE',
          title: `${course.code} · ${course.title}`,
          subtitle: `${course.sectionCode ?? 'Section 01'} · ${rooms || course.department}`,
          keywords: `${course.code} ${course.title} ${course.department} ${course.sectionCode ?? ''} ${rooms}`,
          onSelect: () => navigate('/lecturer/courses'),
        });

        for (let idx = 0; idx < course.schedule.length; idx += 1) {
          const slot = course.schedule[idx];
          pushEntry({
            id: `lec-sched-${course.id}-${idx}`,
            category: 'schedule',
            badge: 'SCHEDULE',
            title: `${course.code} · ${slot.day} ${slot.startTime}–${slot.endTime}`,
            subtitle: `${slot.room} · ${course.title}`,
            keywords: `${course.code} ${course.title} ${slot.day} ${slot.room} ${slot.startTime}`,
            onSelect: () => navigate('/lecturer/attendance'),
          });
        }
      }

      const rosterEnrollments = enrollments.filter(
        (e) =>
          myCourseIds.has(e.courseId) &&
          (e.status === 'enrolled' || e.status === 'completed')
      );
      for (const enr of rosterEnrollments) {
        const student = users.find((u) => u.id === enr.studentId);
        const course = myCourses.find((c) => c.id === enr.courseId);
        if (!student || !course) continue;
        pushEntry({
          id: `lec-stu-${enr.id}`,
          category: 'people',
          badge: 'STUDENT',
          title: `${student.name} (${student.academicId})`,
          subtitle: `${course.code} · ${student.department}`,
          keywords: `${student.name} ${student.academicId} ${student.email} ${course.code} ${course.title}`,
          onSelect: () => openGradebookFor(course.id, student.id),
        });
      }

      const mySessions = attendanceSessions.filter((s) => myCourseIds.has(s.courseId));
      for (const ses of mySessions) {
        const course = myCourses.find((c) => c.id === ses.courseId);
        pushEntry({
          id: `lec-ses-${ses.id}`,
          category: 'schedule',
          badge: 'SCHEDULE',
          title: `${course?.code ?? ses.courseCode ?? 'Course'} · Session #${ses.sessionNumber}`,
          subtitle: `${ses.date} · ${ses.status === 'open' ? 'Open QR Session' : 'Closed'}`,
          keywords: `attendance session ${ses.sessionNumber} ${course?.code ?? ''} ${ses.date} ${ses.status}`,
          onSelect: () => navigate('/lecturer/attendance'),
        });
      }

      pushEntry({
        id: 'act-lec-gradebook',
        category: 'actions',
        badge: 'ACTION',
        title: 'Open Gradebook',
        subtitle: 'Edit student assessment scores and weights',
        keywords: 'gradebook grades scores weights lock',
        onSelect: () => navigate('/lecturer/gradebook'),
      });
      pushEntry({
        id: 'act-lec-att',
        category: 'actions',
        badge: 'ACTION',
        title: 'Start Attendance Session',
        subtitle: 'Launch QR check-in or take manual roll call',
        keywords: 'attendance qr session roll call',
        onSelect: () => navigate('/lecturer/attendance'),
      });
    } else {
      for (const course of courses) {
        const lecturer = users.find((u) => u.id === course.lecturerId);
        const rooms = course.schedule.map((s) => s.room).join(', ');
        pushEntry({
          id: `adm-course-${course.id}`,
          category: 'courses',
          badge: 'COURSE',
          title: `${course.code} · ${course.title}`,
          subtitle: `${lecturer?.name ?? 'Unassigned'} · ${course.department}`,
          keywords: `${course.code} ${course.title} ${course.department} ${lecturer?.name ?? ''} ${rooms}`,
          onSelect: () => navigate('/admin/courses'),
        });

        for (let idx = 0; idx < course.schedule.length; idx += 1) {
          const slot = course.schedule[idx];
          pushEntry({
            id: `adm-sched-${course.id}-${idx}`,
            category: 'schedule',
            badge: 'SCHEDULE',
            title: `${slot.room} · ${course.code} (${slot.day} ${slot.startTime}–${slot.endTime})`,
            subtitle: `${course.title} · ${lecturer?.name ?? 'Faculty'}`,
            keywords: `${slot.room} ${course.code} ${course.title} ${slot.day} ${slot.startTime}`,
            onSelect: () => navigate('/admin/courses'),
          });
        }
      }

      for (const person of users) {
        if (person.role !== 'student' && person.role !== 'lecturer') continue;
        pushEntry({
          id: `adm-user-${person.id}`,
          category: 'people',
          badge: person.role === 'student' ? 'STUDENT' : 'LECTURER',
          title: `${person.name} (${person.academicId})`,
          subtitle: `${person.department} · ${person.email}`,
          keywords: `${person.name} ${person.academicId} ${person.email} ${person.department} ${person.role}`,
          onSelect: () => navigate('/admin/users'),
        });
      }

      for (const ann of announcements) {
        pushEntry({
          id: `adm-ann-${ann.id}`,
          category: 'actions',
          badge: 'ACTION',
          title: ann.title,
          subtitle: `Announcement · ${ann.authorName} · ${ann.scope}`,
          keywords: `${ann.title} ${ann.body} ${ann.authorName} ${ann.scope} announcement alert`,
          onSelect: () => onOpenAlerts?.(),
        });
      }

      pushEntry({
        id: 'act-adm-admit',
        category: 'actions',
        badge: 'ACTION',
        title: 'Manage Admissions',
        subtitle: 'Verify documents and advance applicant intake',
        keywords: 'admissions applicants review enroll',
        onSelect: () => navigate('/admin/admissions'),
      });
      pushEntry({
        id: 'act-adm-gov',
        category: 'actions',
        badge: 'ACTION',
        title: 'Governance & Audit Log',
        subtitle: 'Inspect grade overrides, holds, and SIS audit trail',
        keywords: 'governance audit log overrides holds',
        onSelect: () => navigate('/admin/governance'),
      });
      pushEntry({
        id: 'act-adm-rules',
        category: 'actions',
        badge: 'ACTION',
        title: 'Terms & Threshold Rules',
        subtitle: 'Configure grading thresholds and semester dates',
        keywords: 'terms rules thresholds settings calendar',
        onSelect: () => navigate('/admin/settings'),
      });
    }

    pushEntry({
      id: 'act-theme-toggle',
      category: 'actions',
      badge: 'ACTION',
      title: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      subtitle: 'Toggle Athena monochrome interface appearance',
      keywords: 'theme dark light mode appearance switch',
      onSelect: () => toggleDarkMode(),
    });

    if (onOpenProfile) {
      pushEntry({
        id: 'act-open-profile',
        category: 'actions',
        badge: 'ACTION',
        title: 'Account & Preferences',
        subtitle: 'Profile, password, Cloud Sync, and Haptic settings',
        keywords: 'profile preferences haptics password sync settings',
        onSelect: () => onOpenProfile(),
      });
    }

    return entries;
  }, [
    currentUser,
    enrollments,
    courses,
    users,
    submissions,
    attendanceSessions,
    announcements,
    darkMode,
    navigate,
    openGradebookFor,
    toggleDarkMode,
    onOpenAlerts,
    onOpenProfile,
  ]);

  const filteredResults = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const categoryFiltered =
      activeCategory === 'all'
        ? searchEntries
        : searchEntries.filter((item) => item.category === activeCategory);

    if (!trimmed) {
      return categoryFiltered.slice(0, 8);
    }

    const terms = trimmed.split(/\s+/).filter(Boolean);
    return categoryFiltered
      .filter((item) => {
        const haystack = `${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        return terms.every((t) => haystack.includes(t));
      })
      .slice(0, 12);
  }, [searchEntries, activeCategory, query]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, activeCategory, isOpen]);

  const handleSelectEntry = useCallback(
    (entry: SearchEntry) => {
      triggerHaptic('medium');
      closeSearch(true);
      entry.onSelect();
    },
    [closeSearch]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch(true);
      e.currentTarget.blur();
      return;
    }

    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredResults.length === 0 ? 0 : (prev + 1) % filteredResults.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredResults.length === 0
          ? 0
          : (prev - 1 + filteredResults.length) % filteredResults.length
      );
    } else if (e.key === 'Enter' && filteredResults[highlightedIndex]) {
      e.preventDefault();
      handleSelectEntry(filteredResults[highlightedIndex]);
    }
  };

  const handleFocusInput = () => {
    if (!isOpen) {
      triggerHaptic('light');
      setIsOpen(true);
    }
  };

  const handleClearQuery = () => {
    triggerHaptic('light');
    setQuery('');
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (isDesktop) {
      desktopInputRef.current?.focus();
    } else {
      mobileInputRef.current?.focus();
    }
  };

  const handleFilterClick = (category: SearchCategory) => {
    triggerHaptic('light');
    setActiveCategory(category);
  };

  const handleMobileOpen = () => {
    triggerHaptic('light');
    setMobileExpanded(true);
    setIsOpen(true);
    window.setTimeout(() => mobileInputRef.current?.focus(), 30);
  };

  const renderResultsPanel = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="global-search-results"
          initial={prefersReducedMotion ? PANEL_REDUCED_INITIAL : PANEL_INITIAL}
          animate={prefersReducedMotion ? PANEL_REDUCED_ANIMATE : PANEL_ANIMATE}
          exit={prefersReducedMotion ? PANEL_REDUCED_EXIT : PANEL_EXIT}
          transition={prefersReducedMotion ? PANEL_REDUCED_TRANSITION : PANEL_SPRING}
          role="region"
          aria-label="Search results"
          className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-[0_14px_38px_rgba(10,10,10,0.10)] dark:border-neutral-800 dark:bg-neutral-950 dark:shadow-[0_16px_42px_rgba(0,0,0,0.55)]"
        >
          {/* Horizontal Category Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-neutral-200 bg-neutral-50/70 p-1.5 dark:border-neutral-800 dark:bg-neutral-900/50">
            {FILTER_TABS.map((tab) => {
              const active = activeCategory === tab.key;
              return (
                <motion.button
                  key={tab.key}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => handleFilterClick(tab.key)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                      : 'text-[#737373] hover:bg-neutral-200/60 hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:bg-neutral-800 dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {tab.label}
                </motion.button>
              );
            })}
          </div>

          {/* Results List or Empty State */}
          <div className="max-h-[min(24rem,65vh)] divide-y divide-neutral-200 overflow-y-auto dark:divide-neutral-800">
            {filteredResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                <p className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                  No records matching &ldquo;{query.trim()}&rdquo;
                </p>
                {activeCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleFilterClick('all')}
                    className="text-[11px] font-medium text-[#254117] underline-offset-2 hover:underline dark:text-[#16A34A]"
                  >
                    Search across All categories
                  </button>
                )}
              </div>
            ) : (
              filteredResults.map((entry, idx) => {
                const Icon = getBadgeIcon(entry.badge);
                const isRowActive = idx === highlightedIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectEntry(entry)}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      isRowActive
                        ? 'bg-neutral-100/90 dark:bg-neutral-900'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className="h-3.5 w-3.5 shrink-0 text-[#737373] dark:text-[#A3A3A3]"
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {renderHighlightedText(entry.title, query)}
                        </div>
                        <div className="truncate text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                          {renderHighlightedText(entry.subtitle, query)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono-tabular text-[10px] font-medium tracking-wider text-[#737373] uppercase dark:text-[#A3A3A3]">
                        {entry.badge}
                      </span>
                      <ArrowUpRight className="h-3 w-3 text-[#737373] dark:text-[#A3A3A3]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={containerRef} className="flex items-center md:relative md:flex-1 md:max-w-[360px]">
      {/* Desktop Inline Swiss-Grid Input */}
      <div className="relative hidden w-full md:block">
        <div className="flex h-9 w-full items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 transition-colors focus-within:border-[#0A0A0A] dark:border-neutral-800 dark:bg-neutral-950 dark:focus-within:border-[#FAFAFA]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[#737373] dark:text-[#A3A3A3]" />
          <input
            ref={desktopInputRef}
            type="text"
            value={query}
            onFocus={handleFocusInput}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!isOpen) setIsOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search courses, people, schedule..."
            aria-label="Global workspace search"
            className="min-w-0 flex-1 bg-transparent text-xs text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none dark:text-[#FAFAFA] dark:placeholder:text-[#737373]"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={handleClearQuery}
              aria-label="Clear search query"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="hidden shrink-0 items-center gap-0.5 rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#737373] lg:inline-flex dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#A3A3A3]">
              <Command className="h-2.5 w-2.5" />
              <span>K</span>
              <span className="text-neutral-400">/</span>
              <span>/</span>
            </kbd>
          )}
        </div>

        {renderResultsPanel}
      </div>

      {/* Mobile Search Icon Trigger */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        transition={SWISS_TAP_TRANSITION}
        onClick={handleMobileOpen}
        aria-label="Open global search"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-[#FAFAFA] text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] md:hidden dark:border-neutral-800 dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
      >
        <Search className="h-3.5 w-3.5" />
      </motion.button>

      {/* Mobile Full-Width Expandable Header Search Overlay */}
      <AnimatePresence>
        {mobileExpanded && (
          <motion.div
            key="mobile-search-bar"
            initial={prefersReducedMotion ? PANEL_REDUCED_INITIAL : PANEL_INITIAL}
            animate={prefersReducedMotion ? PANEL_REDUCED_ANIMATE : PANEL_ANIMATE}
            exit={prefersReducedMotion ? PANEL_REDUCED_EXIT : PANEL_EXIT}
            transition={prefersReducedMotion ? PANEL_REDUCED_TRANSITION : PANEL_SPRING}
            className="absolute inset-x-0 top-0 z-40 flex h-full items-center bg-white md:hidden dark:bg-[#0A0A0A]"
          >
            <div className="relative w-full">
              <div className="flex h-10 w-full items-center gap-2 rounded-lg border border-[#0A0A0A] bg-white px-3 dark:border-[#FAFAFA] dark:bg-neutral-950">
                <Search className="h-4 w-4 shrink-0 text-[#737373] dark:text-[#A3A3A3]" />
                <input
                  ref={mobileInputRef}
                  type="text"
                  value={query}
                  onFocus={handleFocusInput}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (!isOpen) setIsOpen(true);
                  }}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Search courses, people, schedule..."
                  aria-label="Global workspace search"
                  className="min-w-0 flex-1 bg-transparent text-xs text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none dark:text-[#FAFAFA] dark:placeholder:text-[#737373]"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearQuery}
                    aria-label="Clear search query"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    closeSearch(true);
                  }}
                  aria-label="Close search"
                  className="shrink-0 whitespace-nowrap border-l border-neutral-200 pl-2 text-xs font-medium text-[#737373] hover:text-[#0A0A0A] dark:border-neutral-800 dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]"
                >
                  Close
                </button>
              </div>

              {renderResultsPanel}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
