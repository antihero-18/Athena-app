import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, MessageSquare, X } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import { Course } from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricTextClass,
  SWISS_EASE,
} from '../../utils/metrics';

export function LecturerCourses() {
  const {
    currentUser,
    courses,
    enrollments,
    submissions,
    users,
    thresholds,
    updateSyllabusCompletion,
    reviewSubmission,
    navigate,
  } = useAcademic();

  const [reviewCourse, setReviewCourse] = useState<Course | null>(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    const owned = courses.filter((c) => c.lecturerId === currentUser.id);
    if (owned.length > 0) return owned;
    const deptMatches = courses.filter((c) => c.department === currentUser.department);
    return deptMatches.length > 0 ? deptMatches : courses;
  }, [currentUser, courses]);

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
    const initialDrafts: Record<string, string> = {};
    submissions
      .filter((s) => s.courseId === course.id)
      .forEach((s) => {
        initialDrafts[s.id] = s.lecturerFeedback ?? '';
      });
    setFeedbackDrafts(initialDrafts);
    setReviewCourse(course);
  };

  const handleSaveFeedback = async (submissionId: string) => {
    const text = feedbackDrafts[submissionId] ?? '';
    const res = await reviewSubmission(submissionId, text);
    if (res.ok) {
      setSavedNotice(res.message ?? 'Feedback saved.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Course Management
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Enrollment headcount, class mean performance, syllabus progression, and student deliverable reviews
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {lecturerCourses.map((course) => {
          const courseEnrollments = enrollments.filter((e) => e.courseId === course.id);
          const courseSubsCount = submissions.filter(
            (s) => s.courseId === course.id && s.status !== 'Pending'
          ).length;
          const meanScore =
            courseEnrollments.length > 0
              ? Math.round(
                  courseEnrollments.reduce((s, e) => s + computeCourseAverage(e.scores), 0) /
                    courseEnrollments.length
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
            <div
              key={course.id}
              className="flex flex-col justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{course.department}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.credits} credits</span>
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
                <div className="mt-6 grid grid-cols-3 gap-4 border-y border-[#E5E5E5] py-4 dark:border-[#262626]">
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
                      Submissions
                    </span>
                    <span className="mt-1 block font-mono-tabular text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {courseSubsCount}
                    </span>
                  </div>
                </div>

                {/* Syllabus Completion Control */}
                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Syllabus Completion
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course.syllabusCompletion}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={course.syllabusCompletion}
                    onChange={(e) =>
                      updateSyllabusCompletion(course.id, Number(e.target.value))
                    }
                    aria-label={`${course.code} syllabus completion`}
                    className="swiss-slider mt-3 w-full"
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                <span className="text-[#737373] dark:text-[#A3A3A3]">
                  {course.schedule
                    .map((s) => `${s.day} ${s.startTime} (${s.room})`)
                    .join(' · ')}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleOpenReview(course)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Submissions ({courseSubsCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/lecturer/gradebook')}
                    className="font-medium text-[#0A0A0A] hover:underline dark:text-[#FAFAFA] whitespace-nowrap"
                  >
                    Gradebook →
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submissions & Feedback Modal */}
      <AnimatePresence>
        {reviewCourse && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setReviewCourse(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
                <div>
                  <span className="font-mono-tabular text-xs font-medium text-[#737373]">
                    {reviewCourse.code} · Student Deliverables
                  </span>
                  <h2 className="mt-1 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {reviewCourse.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewCourse(null)}
                  aria-label="Close submissions review"
                  className="rounded-lg p-1.5 text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {savedNotice && (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3.5 py-2 text-xs font-medium text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{savedNotice}</span>
                </div>
              )}

              <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
                {courseSubmissions.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[#737373]">
                    No student deliverables submitted for this course yet.
                  </div>
                ) : (
                  courseSubmissions.map(({ submission, student, deadline }) => (
                    <div
                      key={submission.id}
                      className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#0A0A0A]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {student?.name ?? submission.studentId}
                          </div>
                          <div className="font-mono-tabular text-xs text-[#737373]">
                            {deadline?.title ?? submission.deadlineId} ·{' '}
                            {student?.academicId}
                          </div>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            submission.status === 'Reviewed'
                              ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                              : 'bg-[#737373] text-white'
                          }`}
                        >
                          {submission.status}
                        </span>
                      </div>

                      <div className="mt-3 rounded-lg border border-[#E5E5E5] bg-white p-3 text-xs leading-relaxed text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]">
                        {submission.submissionText}
                      </div>

                      <div className="mt-3 space-y-2">
                        <label
                          htmlFor={`fb-${submission.id}`}
                          className="block text-[11px] font-medium text-[#737373]"
                        >
                          Lecturer Written Feedback
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            id={`fb-${submission.id}`}
                            type="text"
                            value={feedbackDrafts[submission.id] ?? ''}
                            onChange={(e) =>
                              setFeedbackDrafts((prev) => ({
                                ...prev,
                                [submission.id]: e.target.value,
                              }))
                            }
                            placeholder="Write evaluation feedback for student..."
                            className="h-10 flex-1 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveFeedback(submission.id)}
                            className="h-10 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap"
                          >
                            Save Feedback
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
