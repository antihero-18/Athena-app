import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Archive,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import {
  AssessmentScores,
  Course,
  CourseDeadline,
  CourseModule,
} from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricTextClass,
} from '../../utils/metrics';

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function LecturerCourses() {
  const {
    currentUser,
    courses,
    terms,
    enrollments,
    submissions,
    users,
    thresholds,
    updateCourseModules,
    addCourseDeadline,
    reviewSubmission,
    openGradebookFor,
  } = useAcademic();

  // Strict RBAC scoping
  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => c.lecturerId === currentUser.id);
  }, [currentUser, courses]);

  const { activeSections, archivedSections } = useMemo(() => {
    const termById = new Map(terms.map((t) => [t.id, t]));
    const active: Course[] = [];
    const archived: Course[] = [];
    for (const c of lecturerCourses) {
      const term = c.termId ? termById.get(c.termId) : undefined;
      if (c.archived || term?.status === 'archived') {
        archived.push(c);
      } else {
        active.push(c);
      }
    }
    return { activeSections: active, archivedSections: archived };
  }, [lecturerCourses, terms]);

  // Speed-Grading Modal State
  const [reviewCourse, setReviewCourse] = useState<Course | null>(null);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [rubricDrafts, setRubricDrafts] = useState<Record<string, Record<string, number>>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  // Module Builder Modal State
  const [moduleCourse, setModuleCourse] = useState<Course | null>(null);
  const [newModTitle, setNewModTitle] = useState('');
  const [newModWeek, setNewModWeek] = useState(1);
  const [newModDate, setNewModDate] = useState('2026-10-15');
  const [newModDesc, setNewModDesc] = useState('');
  const [newModResourceUrl, setNewModResourceUrl] = useState('');
  const [newModResourceLabel, setNewModResourceLabel] = useState('');
  const [moduleStatus, setModuleStatus] = useState<string | null>(null);

  // Deliverable Creator Modal State
  const [deadlineCourse, setDeadlineCourse] = useState<Course | null>(null);
  const [dlTitle, setDlTitle] = useState('');
  const [dlDueDate, setDlDueDate] = useState('2026-11-20');
  const [dlType, setDlType] = useState<CourseDeadline['type']>('Assignment');
  const [dlCategory, setDlCategory] = useState<keyof AssessmentScores>('project');
  const [dlMaxAttempts, setDlMaxAttempts] = useState(3);
  const [dlInstructions, setDlInstructions] = useState('');
  const [dlStatus, setDlStatus] = useState<string | null>(null);

  const courseSubmissions = useMemo(() => {
    if (!reviewCourse) return [];
    return submissions
      .filter((s) => s.courseId === reviewCourse.id)
      .map((s) => {
        const student = users.find((u) => u.id === s.studentId);
        const deadline = reviewCourse.deadlines.find((d) => d.id === s.deadlineId);
        return { submission: s, student, deadline };
      });
  }, [reviewCourse, submissions, users]);

  const handleOpenReview = (course: Course) => {
    setSavedNotice(null);
    setSpeedIndex(0);
    const initialDrafts: Record<string, string> = {};
    const initialRubric: Record<string, Record<string, number>> = {};
    submissions
      .filter((s) => s.courseId === course.id)
      .forEach((s) => {
        initialDrafts[s.id] = s.lecturerFeedback ?? '';
        const deadline = course.deadlines.find((d) => d.id === s.deadlineId);
        const defaults: Record<string, number> = {};
        if (s.rubricScores) {
          Object.assign(defaults, s.rubricScores);
        } else if (deadline?.rubricCriteria) {
          deadline.rubricCriteria.forEach((rc) => {
            defaults[rc.id] = Math.round(rc.maxPoints * 0.85);
          });
        } else {
          defaults.overall = 85;
        }
        initialRubric[s.id] = defaults;
      });
    setFeedbackDrafts(initialDrafts);
    setRubricDrafts(initialRubric);
    setReviewCourse(course);
  };

  const handleSaveFeedback = async (submissionId: string) => {
    if (savingReview) return;
    setSavingReview(true);
    setSavedNotice(null);
    const text = feedbackDrafts[submissionId] ?? '';
    const rubricScores = rubricDrafts[submissionId];
    const res = await reviewSubmission(submissionId, text, rubricScores);
    setSavingReview(false);
    setSavedNotice(
      res.ok ? res.message ?? 'Feedback saved.' : res.error ?? 'Could not save review.'
    );
  };

  const handleOpenModules = (course: Course) => {
    setModuleStatus(null);
    const nextWeek = (course.modules?.length ?? 0) + 1;
    setNewModWeek(nextWeek);
    setNewModTitle('');
    setNewModDesc('');
    setNewModResourceUrl('');
    setNewModResourceLabel('');
    setModuleCourse(course);
  };

  const handleToggleModuleState = async (
    course: Course,
    moduleId: string,
    field: 'published' | 'completed'
  ) => {
    const current = course.modules ?? [];
    const next = current.map((m) =>
      m.id === moduleId
        ? { ...m, [field]: !(m[field] ?? false) }
        : m
    );
    const res = await updateCourseModules(course.id, next);
    setModuleCourse((prev) => (prev && prev.id === course.id ? { ...prev, modules: next } : prev));
    if (res.ok) setModuleStatus(res.message ?? 'Module updated.');
  };

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moduleCourse || newModTitle.trim().length < 2) return;
    const resources: CourseModule['resources'] = [];
    if (newModResourceUrl.trim() && isSafeExternalUrl(newModResourceUrl.trim())) {
      resources.push({
        id: `res-${Date.now()}`,
        label: newModResourceLabel.trim() || 'Course Reading',
        url: newModResourceUrl.trim(),
        kind: 'reading',
      });
    }
    const newMod: CourseModule = {
      id: `mod-${Date.now()}`,
      title: newModTitle.trim(),
      weekNumber: Math.max(1, newModWeek),
      releaseDate: newModDate,
      description: newModDesc.trim() || 'Lecture slides and studio readings.',
      published: true,
      completed: false,
      resources,
    };
    const next = [...(moduleCourse.modules ?? []), newMod];
    const res = await updateCourseModules(moduleCourse.id, next);
    if (res.ok) {
      setModuleCourse({ ...moduleCourse, modules: next });
      setNewModTitle('');
      setNewModDesc('');
      setNewModResourceUrl('');
      setNewModResourceLabel('');
      setNewModWeek(next.length + 1);
      setModuleStatus(`Added Week ${newMod.weekNumber}: ${newMod.title}.`);
    }
  };

  const handleOpenDeadlineModal = (course: Course) => {
    setDlStatus(null);
    setDlTitle('');
    setDlInstructions('');
    setDeadlineCourse(course);
  };

  const handleCreateDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deadlineCourse || dlTitle.trim().length < 3) return;
    const res = await addCourseDeadline(deadlineCourse.id, {
      title: dlTitle.trim(),
      dueDate: dlDueDate,
      type: dlType,
      category: dlCategory,
      maxAttempts: dlMaxAttempts,
      latePenaltyPctPerDay: 5,
      instructions: dlInstructions.trim() || undefined,
      rubricCriteria: [
        { id: 'crit-accuracy', label: 'Technical Accuracy', maxPoints: 50 },
        { id: 'crit-clarity', label: 'Documentation & Rigor', maxPoints: 50 },
      ],
    });
    if (res.ok) {
      setDlStatus(res.message ?? 'Deliverable added.');
      setDlTitle('');
      setDlInstructions('');
    } else {
      setDlStatus(res.error ?? 'Failed to add deliverable.');
    }
  };

  const activeItem = courseSubmissions[speedIndex] ?? null;

  const renderCourseCard = (course: Course, isArchived: boolean) => {
    const courseEnrollments = enrollments.filter(
      (e) => e.courseId === course.id && (e.status === 'enrolled' || e.status === 'completed')
    );
    const courseSubsCount = submissions.filter(
      (s) => s.courseId === course.id && s.status !== 'Pending'
    ).length;
    const ungradedCount = submissions.filter(
      (s) => s.courseId === course.id && s.status === 'Submitted'
    ).length;
    const meanScore =
      courseEnrollments.length > 0
        ? Math.round(
            courseEnrollments.reduce(
              (s, e) => s + computeCourseAverage(e.scores, course.weights, course.dropLowestLab),
              0
            ) / courseEnrollments.length
          )
        : 0;
    const meanAttendance =
      courseEnrollments.length > 0
        ? Math.round(
            courseEnrollments.reduce(
              (s, e) => s + getAttendancePercentage(e.sessionsAttended, e.totalSessions),
              0
            ) / courseEnrollments.length
          )
        : 100;

    return (
      <SwissItem
        key={course.id}
        className="flex flex-col justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
      >
        <div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {course.code}
                </span>
                {course.sectionCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">Sec {course.sectionCode}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{course.credits} credits</span>
                {isArchived && (
                  <span className="rounded-full bg-[#737373] px-2 py-0.5 text-[10px] font-medium text-white">
                    Archived
                  </span>
                )}
              </div>
              <h2 className="mt-1.5 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {course.title}
              </h2>
            </div>

            <div className="text-right">
              <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                Class Mean
              </span>
              <span
                className={`font-mono-tabular text-3xl font-semibold leading-none ${getMetricTextClass(
                  meanScore,
                  'grade',
                  thresholds
                )}`}
              >
                {meanScore}
              </span>
            </div>
          </div>

          {/* Key Metrics Row */}
          <div className="mt-5 grid grid-cols-3 gap-4 border-y border-[#E5E5E5] py-4 dark:border-[#262626]">
            <div>
              <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                Enrolled
              </span>
              <span className="mt-1 block font-mono-tabular text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {courseEnrollments.length}/{course.maxSeats}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                Mean Attendance
              </span>
              <span
                className={`mt-1 block font-mono-tabular text-lg font-semibold ${getMetricTextClass(
                  meanAttendance,
                  'attendance',
                  thresholds
                )}`}
              >
                {meanAttendance}%
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                Modules / Subs
              </span>
              <span className="mt-1 block font-mono-tabular text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {course.modules?.length ?? 0} / {courseSubsCount}
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-[#737373]">
            <span>Syllabus Progress: {course.syllabusCompletion}%</span>
            <span>
              {course.schedule.map((s) => `${s.day} ${s.startTime} (${s.room})`).join(' · ')}
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-4 text-xs dark:border-[#262626]">
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => handleOpenModules(course)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Modules</span>
            </motion.button>
            {!isArchived && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                onClick={() => handleOpenDeadlineModal(course)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Add Deliverable</span>
              </motion.button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => handleOpenReview(course)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>
                Speed Grade ({courseSubsCount}
                {ungradedCount > 0 ? ` · ${ungradedCount} new` : ''})
              </span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => openGradebookFor(course.id)}
              className="min-h-[36px] px-2 font-medium text-[#0A0A0A] hover:underline dark:text-[#FAFAFA] whitespace-nowrap"
            >
              Gradebook →
            </motion.button>
          </div>
        </div>
      </SwissItem>
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Course & Curriculum Management
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Author weekly modules, schedule deliverables, and run rubric speed-grading queues
        </p>
      </div>

      {lecturerCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            No Teaching Sections Found
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#737373] dark:text-[#A3A3A3]">
            Courses assigned to your faculty ID will appear here with module builders and grading queues.
          </p>
        </div>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Active Term Sections ({activeSections.length})
            </h2>
            <SwissGrid className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {activeSections.map((c) => renderCourseCard(c, false))}
            </SwissGrid>
          </section>

          {archivedSections.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-[#737373]">
                <Archive className="h-4 w-4" />
                <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Archived Term Sections ({archivedSections.length})
                </h2>
              </div>
              <SwissGrid className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {archivedSections.map((c) => renderCourseCard(c, true))}
              </SwissGrid>
            </section>
          )}
        </>
      )}

      {/* Speed-Grading Queue Modal */}
      <ModalDialog
        open={reviewCourse !== null}
        onClose={() => setReviewCourse(null)}
        title={reviewCourse ? `${reviewCourse.title}` : 'Speed-Grading Queue'}
        subtitle={
          reviewCourse
            ? `${reviewCourse.code} · Sequential Student Speed-Grading (${courseSubmissions.length} deliverables)`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {reviewCourse && (
          <div className="space-y-4">
            {savedNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3.5 py-2 text-xs font-medium text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{savedNotice}</span>
              </div>
            )}

            {courseSubmissions.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#737373]">
                No student deliverables submitted for this course yet.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2.5 dark:border-[#262626] dark:bg-[#0A0A0A]">
                  <button
                    type="button"
                    disabled={speedIndex === 0}
                    onClick={() => setSpeedIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-xs font-medium text-[#0A0A0A] disabled:opacity-40 dark:text-[#FAFAFA]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Previous</span>
                  </button>
                  <span className="font-mono-tabular text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Submission {speedIndex + 1} of {courseSubmissions.length}
                  </span>
                  <button
                    type="button"
                    disabled={speedIndex >= courseSubmissions.length - 1}
                    onClick={() =>
                      setSpeedIndex((i) => Math.min(courseSubmissions.length - 1, i + 1))
                    }
                    className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-xs font-medium text-[#0A0A0A] disabled:opacity-40 dark:text-[#FAFAFA]"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {activeItem && (
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#0A0A0A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {activeItem.student?.name ?? activeItem.submission.studentId}
                        </div>
                        <div className="font-mono-tabular text-xs text-[#737373]">
                          {activeItem.deadline?.title ?? activeItem.submission.deadlineId} ·{' '}
                          {activeItem.student?.academicId} · Attempt{' '}
                          {activeItem.submission.attemptCount ?? 1}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {activeItem.submission.isLate && (
                          <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[11px] font-medium text-white">
                            Late
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            activeItem.submission.status === 'Reviewed'
                              ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                              : 'bg-[#737373] text-white'
                          }`}
                        >
                          {activeItem.submission.status}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 rounded-lg border border-[#E5E5E5] bg-white p-3 text-xs leading-relaxed text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]">
                      {activeItem.submission.submissionText}
                    </div>

                    {isSafeExternalUrl(activeItem.submission.attachmentUrl) && (
                      <div className="mt-2">
                        <a
                          href={activeItem.submission.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0A0A] underline dark:text-[#FAFAFA]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>
                            {activeItem.submission.attachmentName || 'View Student Attachment'}
                          </span>
                        </a>
                      </div>
                    )}

                    {/* Rubric Criteria Scoring */}
                    <div className="mt-4 space-y-2 border-t border-[#E5E5E5] pt-3 dark:border-[#262626]">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                        Rubric Scoring
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(activeItem.deadline?.rubricCriteria &&
                        activeItem.deadline.rubricCriteria.length > 0
                          ? activeItem.deadline.rubricCriteria
                          : [{ id: 'overall', label: 'Overall Score (0–100)', maxPoints: 100 }]
                        ).map((crit) => {
                          const currentVal =
                            rubricDrafts[activeItem.submission.id]?.[crit.id] ?? crit.maxPoints;
                          return (
                            <label
                              key={crit.id}
                              className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs dark:border-[#262626] dark:bg-[#141414]"
                            >
                              <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                                {crit.label} (/{crit.maxPoints})
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={crit.maxPoints}
                                value={currentVal}
                                onChange={(e) => {
                                  const nextNum = Math.max(
                                    0,
                                    Math.min(crit.maxPoints, Number(e.target.value) || 0)
                                  );
                                  setRubricDrafts((prev) => ({
                                    ...prev,
                                    [activeItem.submission.id]: {
                                      ...(prev[activeItem.submission.id] ?? {}),
                                      [crit.id]: nextNum,
                                    },
                                  }));
                                }}
                                className="h-8 w-16 rounded border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-right font-mono-tabular font-semibold dark:border-[#262626] dark:bg-[#0A0A0A]"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      <label
                        htmlFor={`fb-${activeItem.submission.id}`}
                        className="block text-[11px] font-medium text-[#737373]"
                      >
                        Instructor Written Feedback
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id={`fb-${activeItem.submission.id}`}
                          type="text"
                          value={feedbackDrafts[activeItem.submission.id] ?? ''}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({
                              ...prev,
                              [activeItem.submission.id]: e.target.value,
                            }))
                          }
                          placeholder="Write evaluation feedback for student..."
                          className="h-10 flex-1 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                        />
                        <button
                          type="button"
                          disabled={savingReview}
                          onClick={() => void handleSaveFeedback(activeItem.submission.id)}
                          className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap"
                        >
                          {savingReview ? 'Saving...' : 'Save Grade & Feedback'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Module Builder Modal */}
      <ModalDialog
        open={moduleCourse !== null}
        onClose={() => setModuleCourse(null)}
        title={moduleCourse ? `${moduleCourse.code} · Weekly Modules` : 'Module Builder'}
        subtitle="Toggle completion, release status, or author a new instructional unit"
        maxWidthClass="max-w-2xl"
      >
        {moduleCourse && (
          <div className="space-y-5">
            {moduleStatus && (
              <div
                role="status"
                className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3 py-2 text-xs font-medium text-[#16A34A]"
              >
                {moduleStatus}
              </div>
            )}

            <div className="space-y-2">
              {(moduleCourse.modules ?? []).length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5E5E5] p-6 text-center text-xs text-[#737373] dark:border-[#262626]">
                  No structured weeks authored yet. Add Week 1 below.
                </p>
              ) : (
                (moduleCourse.modules ?? []).map((mod) => (
                  <div
                    key={mod.id}
                    className="flex flex-col gap-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626] dark:bg-[#0A0A0A]"
                  >
                    <div>
                      <div className="font-mono-tabular text-xs text-[#737373]">
                        Week {mod.weekNumber} · Release {mod.releaseDate}
                      </div>
                      <div className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {mod.title}
                      </div>
                      <p className="mt-0.5 text-xs text-[#737373]">{mod.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleModuleState(moduleCourse, mod.id, 'published')}
                        className={`min-h-[32px] rounded-md px-3 text-xs font-medium ${
                          mod.published
                            ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                            : 'border border-[#E5E5E5] text-[#737373] dark:border-[#262626]'
                        }`}
                      >
                        {mod.published ? 'Published' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleModuleState(moduleCourse, mod.id, 'completed')}
                        className={`min-h-[32px] rounded-md px-3 text-xs font-medium ${
                          mod.completed
                            ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                            : 'border border-[#E5E5E5] text-[#737373] dark:border-[#262626]'
                        }`}
                      >
                        {mod.completed ? 'Taught' : 'Mark Taught'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddModule}
              className="space-y-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#0A0A0A]"
            >
              <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Add Course Module
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="mod-title" className="mb-1 block text-[11px] text-[#737373]">
                    Module Title
                  </label>
                  <input
                    id="mod-title"
                    type="text"
                    required
                    value={newModTitle}
                    onChange={(e) => setNewModTitle(e.target.value)}
                    placeholder="e.g. Distributed Consensus"
                    className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-3 text-xs dark:border-[#262626] dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label htmlFor="mod-week" className="mb-1 block text-[11px] text-[#737373]">
                    Week #
                  </label>
                  <input
                    id="mod-week"
                    type="number"
                    min={1}
                    max={20}
                    value={newModWeek}
                    onChange={(e) => setNewModWeek(Number(e.target.value))}
                    className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-3 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label htmlFor="mod-date" className="mb-1 block text-[11px] text-[#737373]">
                    Release Date
                  </label>
                  <input
                    id="mod-date"
                    type="date"
                    value={newModDate}
                    onChange={(e) => setNewModDate(e.target.value)}
                    className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#141414]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="mod-res-label" className="mb-1 block text-[11px] text-[#737373]">
                    Resource Label (optional)
                  </label>
                  <input
                    id="mod-res-label"
                    type="text"
                    value={newModResourceLabel}
                    onChange={(e) => setNewModResourceLabel(e.target.value)}
                    placeholder="Lecture Slides PDF"
                    className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-3 text-xs dark:border-[#262626] dark:bg-[#141414]"
                  />
                </div>
                <div>
                  <label htmlFor="mod-res-url" className="mb-1 block text-[11px] text-[#737373]">
                    Resource URL (https://...)
                  </label>
                  <input
                    id="mod-res-url"
                    type="url"
                    value={newModResourceUrl}
                    onChange={(e) => setNewModResourceUrl(e.target.value)}
                    placeholder="https://portal.athena.edu/slides"
                    className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-3 text-xs dark:border-[#262626] dark:bg-[#141414]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="mod-desc" className="mb-1 block text-[11px] text-[#737373]">
                  Summary
                </label>
                <input
                  id="mod-desc"
                  type="text"
                  value={newModDesc}
                  onChange={(e) => setNewModDesc(e.target.value)}
                  placeholder="Topics covered and pre-class preparation..."
                  className="h-9 w-full rounded border border-[#E5E5E5] bg-white px-3 text-xs dark:border-[#262626] dark:bg-[#141414]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Week Module</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalDialog>

      {/* Deliverable Creator Modal */}
      <ModalDialog
        open={deadlineCourse !== null}
        onClose={() => setDeadlineCourse(null)}
        title={deadlineCourse ? `${deadlineCourse.code} · New Deliverable` : 'New Deliverable'}
        subtitle="Add an assignment, lab report, or assessment mapped to the gradebook"
      >
        {deadlineCourse && (
          <form onSubmit={handleCreateDeadline} className="space-y-4">
            <div>
              <label htmlFor="dl-title" className="mb-1 block text-xs font-medium">
                Deliverable Title
              </label>
              <input
                id="dl-title"
                type="text"
                required
                value={dlTitle}
                onChange={(e) => setDlTitle(e.target.value)}
                placeholder="e.g. Raft Consensus Implementation"
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="dl-date" className="mb-1 block text-xs font-medium">
                  Due Date
                </label>
                <input
                  id="dl-date"
                  type="date"
                  required
                  value={dlDueDate}
                  onChange={(e) => setDlDueDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="dl-type" className="mb-1 block text-xs font-medium">
                  Format
                </label>
                <select
                  id="dl-type"
                  value={dlType}
                  onChange={(e) => setDlType(e.target.value as CourseDeadline['type'])}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  <option value="Assignment">Assignment</option>
                  <option value="Lab Report">Lab Report</option>
                  <option value="Studio Review">Studio Review</option>
                  <option value="Quiz">Quiz</option>
                  <option value="Exam">Exam</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="dl-cat" className="mb-1 block text-xs font-medium">
                  Gradebook Weight Bucket
                </label>
                <select
                  id="dl-cat"
                  value={dlCategory}
                  onChange={(e) => setDlCategory(e.target.value as keyof AssessmentScores)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  <option value="midterm">Midterm</option>
                  <option value="lab">Lab</option>
                  <option value="project">Project</option>
                  <option value="final">Final</option>
                </select>
              </div>
              <div>
                <label htmlFor="dl-attempts" className="mb-1 block text-xs font-medium">
                  Max Attempts
                </label>
                <input
                  id="dl-attempts"
                  type="number"
                  min={1}
                  max={10}
                  value={dlMaxAttempts}
                  onChange={(e) => setDlMaxAttempts(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="dl-instr" className="mb-1 block text-xs font-medium">
                Submission Instructions
              </label>
              <textarea
                id="dl-instr"
                rows={3}
                value={dlInstructions}
                onChange={(e) => setDlInstructions(e.target.value)}
                placeholder="Requirements, file formats, and rubric expectations..."
                className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>

            {dlStatus && (
              <div
                role="status"
                className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3 py-2 text-xs font-medium text-[#16A34A]"
              >
                {dlStatus}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeadlineCourse(null)}
                className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium dark:border-[#262626]"
              >
                Close
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
              >
                Publish Deliverable
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
