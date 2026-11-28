import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Clock, FileText, MessageSquare, X } from 'lucide-react';
import { TranscriptModal } from '../../components/TranscriptModal';
import { useAcademic } from '../../context/AcademicContext';
import { SubmissionStatus } from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToGpaPoints,
  SWISS_EASE,
} from '../../utils/metrics';

interface ActiveDeliverableModal {
  enrollmentId: string;
  deadlineId: string;
  courseCode: string;
  title: string;
  dueDate: string;
  type: string;
  status: SubmissionStatus;
  submissionText: string;
  lecturerFeedback: string;
  reviewedAt?: string;
}

export function StudentOverview() {
  const {
    currentUser,
    courses,
    enrollments,
    submissions,
    users,
    thresholds,
    submitAssignment,
    navigate,
  } = useAcademic();

  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [deliverableModal, setDeliverableModal] = useState<ActiveDeliverableModal | null>(null);
  const [draftSubmission, setDraftSubmission] = useState('');
  const [subError, setSubError] = useState<string | null>(null);

  const studentEnrollments = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const avg = computeCourseAverage(e.scores);
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        return { enrollment: e, course, lecturer, avg, attPct };
      })
      .filter((item) => item.course !== undefined);
  }, [currentUser, enrollments, courses, users]);

  const cumulativeGpa = useMemo(() => {
    if (studentEnrollments.length === 0) return 0;
    let totalPoints = 0;
    let totalCredits = 0;
    for (const item of studentEnrollments) {
      const credits = item.course!.credits;
      totalPoints += scoreToGpaPoints(item.avg) * credits;
      totalCredits += credits;
    }
    return totalCredits > 0 ? Number((totalPoints / totalCredits).toFixed(2)) : 0;
  }, [studentEnrollments]);

  const overallAttendance = useMemo(() => {
    if (studentEnrollments.length === 0) return 100;
    const attended = studentEnrollments.reduce((sum, i) => sum + i.enrollment.sessionsAttended, 0);
    const total = studentEnrollments.reduce((sum, i) => sum + i.enrollment.totalSessions, 0);
    return getAttendancePercentage(attended, total);
  }, [studentEnrollments]);

  const currentTermCredits = useMemo(
    () => studentEnrollments.reduce((sum, i) => sum + (i.course?.credits ?? 0), 0),
    [studentEnrollments]
  );

  const deadlinesList = useMemo(() => {
    const rows: ActiveDeliverableModal[] = [];

    for (const item of studentEnrollments) {
      const c = item.course!;
      for (const dl of c.deadlines) {
        const sub = submissions.find(
          (s) => s.enrollmentId === item.enrollment.id && s.deadlineId === dl.id
        );
        rows.push({
          enrollmentId: item.enrollment.id,
          deadlineId: dl.id,
          courseCode: c.code,
          title: dl.title,
          dueDate: dl.dueDate,
          type: dl.type,
          status: sub?.status ?? 'Pending',
          submissionText: sub?.submissionText ?? '',
          lecturerFeedback: sub?.lecturerFeedback ?? '',
          reviewedAt: sub?.reviewedAt,
        });
      }
    }

    return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [studentEnrollments, submissions]);

  const openDeliverable = (dl: ActiveDeliverableModal) => {
    setDeliverableModal(dl);
    setDraftSubmission(dl.submissionText);
    setSubError(null);
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverableModal) return;
    const res = await submitAssignment(
      deliverableModal.enrollmentId,
      deliverableModal.deadlineId,
      draftSubmission
    );
    if (!res.ok) {
      setSubError(res.error ?? 'Could not submit assignment.');
      return;
    }
    setDeliverableModal(null);
  };

  const gpaTier = getMetricTier(cumulativeGpa, 'gpa', thresholds);
  const attTier = getMetricTier(overallAttendance, 'attendance', thresholds);

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Academic Overview
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            {currentUser?.name} · {currentUser?.academicId} · {currentUser?.department}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTranscriptOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Official Transcript</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/student/grades')}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            View Full Gradebook
          </button>
        </div>
      </div>

      {/* Top 3 KPI Stat Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Cumulative GPA
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getMetricBadgeBgClass(
                cumulativeGpa,
                'gpa',
                thresholds
              )}`}
            >
              {gpaTier === 'good'
                ? 'Honors Standing'
                : gpaTier === 'average'
                ? 'Good Standing'
                : 'Academic Alert'}
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${getMetricTextClass(
              cumulativeGpa,
              'gpa',
              thresholds
            )}`}
          >
            {cumulativeGpa.toFixed(2)}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            4.00 institutional scale · {studentEnrollments.length} active courses
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Overall Attendance
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getMetricBadgeBgClass(
                overallAttendance,
                'attendance',
                thresholds
              )}`}
            >
              {getTierLabel(attTier, 'attendance')}
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${getMetricTextClass(
              overallAttendance,
              'attendance',
              thresholds
            )}`}
          >
            {overallAttendance}%
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Minimum required: {thresholds.passAttendance}% · Target: {thresholds.goodAttendance}%
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Credits Completed
            </span>
            <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
              +{currentTermCredits} in progress
            </span>
          </div>
          <div className="mt-4 font-mono-tabular text-4xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            {currentUser?.creditsCompleted ?? 64}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            120 total credits required for graduation
          </p>
        </div>
      </section>

      {/* Course Performance Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Course Performance
          </h2>
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
            Fall Semester 2026
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {studentEnrollments.map(({ enrollment, course, lecturer, avg, attPct }) => {
            const gradeTier = getMetricTier(avg, 'grade', thresholds);
            return (
              <div
                key={enrollment.id}
                className="flex flex-col justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 transition-colors hover:border-[#0A0A0A]/40 dark:border-[#262626] dark:bg-[#141414] dark:hover:border-[#FAFAFA]/40"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course!.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{course!.credits} credits</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course!.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {lecturer?.name ?? 'Faculty Member'}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono-tabular text-4xl font-semibold leading-none ${getMetricTextClass(
                        avg,
                        'grade',
                        thresholds
                      )}`}
                    >
                      {avg}
                    </div>
                    <span
                      className={`mt-1.5 block text-[11px] font-medium ${getMetricTextClass(
                        avg,
                        'grade',
                        thresholds
                      )}`}
                    >
                      {getTierLabel(gradeTier, 'grade')}
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#E5E5E5] pt-4 text-xs dark:border-[#262626]">
                  <span className="text-[#737373] dark:text-[#A3A3A3]">
                    Attendance:{' '}
                    <strong
                      className={`font-mono-tabular font-medium ${getMetricTextClass(
                        attPct,
                        'attendance',
                        thresholds
                      )}`}
                    >
                      {attPct}%
                    </strong>
                  </span>
                  <span className="font-mono-tabular text-[#737373] dark:text-[#A3A3A3]">
                    M {enrollment.scores.midterm} · L {enrollment.scores.lab} · P{' '}
                    {enrollment.scores.project} · F {enrollment.scores.final}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Upcoming Deadlines & Submissions */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Upcoming Deadlines & Submissions
          </h2>
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
            Submit work or inspect lecturer feedback
          </span>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          <div className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
            {deadlinesList.map((dl) => {
              const isReviewed = dl.status === 'Reviewed';
              const isSubmitted = dl.status === 'Submitted' || isReviewed;

              return (
                <div
                  key={`${dl.enrollmentId}-${dl.deadlineId}`}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {dl.courseCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{dl.type}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">Due {dl.dueDate}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {dl.title}
                    </p>
                    {dl.lecturerFeedback && (
                      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                        <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A] dark:text-[#3B6824]" />
                        <span className="line-clamp-2">
                          <strong className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                            Faculty Note:
                          </strong>{' '}
                          {dl.lecturerFeedback}
                        </span>
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openDeliverable(dl)}
                    className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSubmitted
                        ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                        : 'border border-[#E5E5E5] bg-white text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]'
                    }`}
                  >
                    {isReviewed ? (
                      <>
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Reviewed · Feedback</span>
                      </>
                    ) : isSubmitted ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Submitted · Edit</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        <span>Submit Deliverable</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Assignment Submission & Lecturer Feedback Modal */}
      <AnimatePresence>
        {deliverableModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setDeliverableModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
                <div>
                  <span className="font-mono-tabular text-xs font-medium text-[#737373]">
                    {deliverableModal.courseCode} · {deliverableModal.type} · Due{' '}
                    {deliverableModal.dueDate}
                  </span>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {deliverableModal.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDeliverableModal(null)}
                  aria-label="Close submission modal"
                  className="rounded-lg p-1.5 text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {deliverableModal.lecturerFeedback && (
                <div className="mt-4 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 p-4 dark:border-[#3B6824]/40 dark:bg-[#254117]/20">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#16A34A] dark:text-[#3B6824]">
                    Lecturer Feedback
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {deliverableModal.lecturerFeedback}
                  </p>
                </div>
              )}

              <form onSubmit={handleSubmitDeliverable} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="deliverable-notes"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Submission Summary / Repository or Deliverable Link
                  </label>
                  <textarea
                    id="deliverable-notes"
                    rows={4}
                    value={draftSubmission}
                    onChange={(e) => {
                      setDraftSubmission(e.target.value);
                      if (subError) setSubError(null);
                    }}
                    placeholder="Paste deliverable notes, summary abstract, or link to your completed work..."
                    className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                {subError && <p className="text-xs text-[#DC2626]">{subError}</p>}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliverableModal(null)}
                    className="h-10 rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    {deliverableModal.status === 'Pending'
                      ? 'Submit Work'
                      : 'Update Submission'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <TranscriptModal open={transcriptOpen} onClose={() => setTranscriptOpen(false)} />
    </div>
  );
}
