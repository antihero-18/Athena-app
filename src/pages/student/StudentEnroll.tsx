import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Check, Clock, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { Department } from '../../types/academic';

const DEPARTMENTS: ('All' | Department)[] = [
  'All',
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

const MAX_CREDITS = 20;

export function StudentEnroll() {
  const {
    currentUser,
    terms,
    courses,
    enrollments,
    holds,
    users,
    enrollInCourse,
    dropCourse,
    navigate,
  } = useAcademic();

  const activeTerms = useMemo(
    () => terms.filter((t) => t.status === 'active' || t.status === 'upcoming'),
    [terms]
  );
  const [selectedTermId, setSelectedTermId] = useState<string>(
    () => terms.find((t) => t.status === 'active')?.id ?? activeTerms[0]?.id ?? 'term-2026-fa'
  );
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.id === selectedTermId),
    [terms, selectedTermId]
  );

  const today = new Date().toISOString().slice(0, 10);
  const pastAddDrop = Boolean(selectedTerm && today > selectedTerm.addDropDeadline);

  const blockingHold = useMemo(
    () =>
      currentUser
        ? holds.find((h) => h.studentId === currentUser.id && h.active && h.blocksRegistration)
        : undefined,
    [holds, currentUser]
  );

  const studentEnrollments = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter(
        (e) =>
          e.studentId === currentUser.id &&
          (e.status === 'enrolled' || e.status === 'waitlisted') &&
          (!selectedTermId || (e.termId ?? 'term-2026-fa') === selectedTermId)
      )
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        return { enrollment: e, course, lecturer };
      })
      .filter((item) => item.course !== undefined);
  }, [currentUser, enrollments, courses, users, selectedTermId]);

  const enrolledMap = useMemo(() => {
    const map = new Map<string, (typeof studentEnrollments)[number]['enrollment']>();
    for (const item of studentEnrollments) {
      map.set(item.course!.id, item.enrollment);
    }
    return map;
  }, [studentEnrollments]);

  const currentCredits = useMemo(
    () =>
      studentEnrollments
        .filter((i) => i.enrollment.status === 'enrolled')
        .reduce((sum, item) => sum + (item.course?.credits ?? 0), 0),
    [studentEnrollments]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (c.archived) return false;
      if (selectedTermId && (c.termId ?? 'term-2026-fa') !== selectedTermId) return false;
      if (deptFilter !== 'All' && c.department !== deptFilter) return false;
      if (!q) return true;
      const lecturer = users.find((u) => u.id === c.lecturerId);
      return (
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        (lecturer?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [courses, users, deptFilter, search, selectedTermId]);

  const handleEnroll = async (courseId: string) => {
    setBusyId(courseId);
    const res = await enrollInCourse(courseId);
    setBusyId(null);
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? 'Course added to your schedule.' });
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Could not enroll in course.' });
    }
  };

  const handleDrop = async (enrollmentId: string) => {
    setBusyId(enrollmentId);
    const res = await dropCourse(enrollmentId);
    setBusyId(null);
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? 'Course status updated.' });
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Could not drop course.' });
    }
  };

  const creditRatio = Math.min(100, Math.round((currentCredits / MAX_CREDITS) * 100));

  return (
    <div className="space-y-8">
      {/* Page Header & Credit Load Meter */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Course Enrollment &amp; Add / Drop
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Register, waitlist, or drop courses within the {MAX_CREDITS}-credit term cap
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            aria-label="Select academic term"
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            className="h-10 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
          >
            {activeTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>

          <div className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-5 py-3.5 sm:w-64 dark:border-[#262626] dark:bg-[#141414]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#737373] dark:text-[#A3A3A3]">
                Active Credit Load
              </span>
              <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {currentCredits} / {MAX_CREDITS} cr
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  currentCredits >= MAX_CREDITS
                    ? 'bg-[#DC2626]'
                    : 'bg-[#0A0A0A] dark:bg-[#FAFAFA]'
                }`}
                style={{ width: `${creditRatio}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Registration Hold Banner */}
      {blockingHold && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/5 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <div className="text-xs">
              <p className="font-semibold text-[#DC2626]">
                Registration Blocked: {blockingHold.title}
              </p>
              <p className="mt-0.5 text-[#737373] dark:text-[#A3A3A3]">{blockingHold.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/financials')}
            className="min-h-[34px] shrink-0 rounded-lg border border-[#DC2626]/40 px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#DC2626]/10"
          >
            View Billing &amp; Holds
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-xs font-medium ${
            banner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="ml-4 min-h-[28px] px-2 underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Currently Registered / Waitlisted Courses */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Your Registered &amp; Waitlisted Courses ({studentEnrollments.length})
          </h2>
          {selectedTerm && (
            <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
              Add/Drop deadline: {selectedTerm.addDropDeadline}
            </span>
          )}
        </div>

        {studentEnrollments.length === 0 ? (
          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-10 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            You are not currently registered in any courses for this term. Select from the catalog below.
          </div>
        ) : (
          <SwissGrid className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {studentEnrollments.map(({ enrollment, course, lecturer }) => {
              const isWaitlisted = enrollment.status === 'waitlisted';
              return (
                <SwissItem
                  key={enrollment.id}
                  className="flex flex-col justify-between gap-4 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 sm:flex-row sm:items-center dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course!.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{course!.credits} cr</span>
                      {isWaitlisted && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#737373]/40 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#737373]">
                          <Clock className="h-3 w-3" />
                          Waitlist #{enrollment.waitlistPosition ?? 1}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 truncate font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course!.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {lecturer?.name ?? 'Faculty'} ·{' '}
                      {course!.schedule.map((s) => `${s.day} ${s.startTime}`).join(', ')}
                    </p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    disabled={busyId === enrollment.id}
                    onClick={() => handleDrop(enrollment.id)}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#DC2626]/30 bg-white px-4 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#DC2626]/5 disabled:opacity-50 dark:bg-[#0A0A0A] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {isWaitlisted
                        ? 'Leave Waitlist'
                        : pastAddDrop
                        ? 'Withdraw (W)'
                        : 'Drop Course'}
                    </span>
                  </motion.button>
                </SwissItem>
              );
            })}
          </SwissGrid>
        )}
      </section>

      {/* Institutional Course Catalog */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 border-b border-[#E5E5E5] pb-4 md:flex-row md:items-center md:justify-between dark:border-[#262626]">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#0A0A0A] dark:text-[#FAFAFA]" />
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Institutional Course Catalog
            </h2>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, title, faculty..."
                aria-label="Search course catalog"
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] pl-9 pr-3 text-xs text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
              {DEPARTMENTS.map((dept) => (
                <motion.button
                  key={dept}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => setDeptFilter(dept)}
                  className={`min-h-[30px] rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    deptFilter === dept
                      ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {dept === 'Computer Science' ? 'CS' : dept}
                </motion.button>
              ))}
            </div>
          </div>
        </div>

        {filteredCatalog.length === 0 ? (
          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-12 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            No courses match your search filter for this term.
          </div>
        ) : (
          <SwissGrid className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredCatalog.map((course) => {
              const lecturer = users.find((u) => u.id === course.lecturerId);
              const enrolledCount = enrollments.filter(
                (e) => e.courseId === course.id && e.status === 'enrolled'
              ).length;
              const waitlistCount = enrollments.filter(
                (e) => e.courseId === course.id && e.status === 'waitlisted'
              ).length;
              const existingEnr = enrolledMap.get(course.id);
              const isEnrolled = existingEnr?.status === 'enrolled';
              const isWaitlisted = existingEnr?.status === 'waitlisted';
              const isFull = enrolledCount >= course.maxSeats;
              const exceedsCredits =
                !existingEnr && currentCredits + course.credits > MAX_CREDITS;

              return (
                <SwissItem
                  key={course.id}
                  className="flex flex-col justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                        <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {course.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{course.department}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{course.credits} credits</span>
                      </div>

                      <span
                        className={`font-mono-tabular text-xs font-medium whitespace-nowrap ${
                          isFull
                            ? 'text-[#DC2626]'
                            : 'text-[#16A34A] dark:text-[#3B6824]'
                        }`}
                      >
                        {enrolledCount} / {course.maxSeats} seats
                        {waitlistCount > 0 ? ` (${waitlistCount} WL)` : ''}
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      Instructor: {lecturer?.name ?? 'Faculty'} · {course.sectionCode ?? 'SEC-01'}
                    </p>

                    {course.prerequisites && course.prerequisites.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[#737373]">Prerequisites:</span>
                        {course.prerequisites.map((pre) => (
                          <span
                            key={pre}
                            className="rounded border border-[#E5E5E5] bg-white px-2 py-0.5 font-mono-tabular font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                          >
                            {pre}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {course.schedule.map((slot, idx) => (
                        <span
                          key={`${course.id}-slot-${idx}`}
                          className="rounded-md border border-[#E5E5E5] bg-white px-2.5 py-1 font-mono-tabular text-[11px] text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                        >
                          {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-[#E5E5E5] pt-4 dark:border-[#262626]">
                    <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {blockingHold
                        ? 'Blocked by active hold'
                        : exceedsCredits
                        ? 'Exceeds 20-credit cap'
                        : isEnrolled
                        ? 'Currently enrolled'
                        : isWaitlisted
                        ? `Waitlist position #${existingEnr?.waitlistPosition ?? 1}`
                        : isFull
                        ? 'Section full — waitlist open'
                        : 'Open for registration'}
                    </span>

                    {isEnrolled ? (
                      <span className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#16A34A] px-4 text-xs font-medium text-white dark:bg-[#254117]">
                        <Check className="h-3.5 w-3.5" />
                        <span>Enrolled</span>
                      </span>
                    ) : isWaitlisted ? (
                      <span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#737373] px-4 text-xs font-medium text-[#737373]">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Waitlisted #{existingEnr?.waitlistPosition ?? 1}</span>
                      </span>
                    ) : (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        transition={SWISS_TAP_TRANSITION}
                        disabled={Boolean(blockingHold) || exceedsCredits || busyId === course.id}
                        onClick={() => handleEnroll(course.id)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                      >
                        {isFull ? <Clock className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{isFull ? 'Join Waitlist' : 'Enroll'}</span>
                      </motion.button>
                    )}
                  </div>
                </SwissItem>
              );
            })}
          </SwissGrid>
        )}
      </section>
    </div>
  );
}
