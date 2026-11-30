import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import { DegreeAuditPanel } from '../../components/DegreeAuditPanel';
import { GradeTrendTracker } from '../../components/GradeTrendTracker';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { TranscriptModal } from '../../components/TranscriptModal';
import { useAcademic } from '../../context/AcademicContext';
import { triggerHaptic } from '../../utils/haptics';
import { RubricCriterion, SubmissionStatus } from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToGpaPoints,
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
  attachmentUrl: string;
  attachmentName: string;
  attemptCount: number;
  maxAttempts: number;
  isLate: boolean;
  rubricCriteria?: RubricCriterion[];
  rubricScores?: Record<string, number>;
  computedScore?: number;
  lecturerFeedback: string;
  reviewedAt?: string;
}

function getSafeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function StudentOverview() {
  const {
    currentUser,
    isLoadingData,
    terms,
    courses,
    enrollments,
    submissions,
    holds,
    users,
    thresholds,
    darkMode,
    submitAssignment,
    navigate,
  } = useAcademic();

  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [deliverableModal, setDeliverableModal] = useState<ActiveDeliverableModal | null>(null);
  const [draftSubmission, setDraftSubmission] = useState('');
  const [draftAttachmentUrl, setDraftAttachmentUrl] = useState('');
  const [draftAttachmentName, setDraftAttachmentName] = useState('');
  const [subError, setSubError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeTerm = useMemo(
    () => terms.find((t) => t.status === 'active') ?? terms[0],
    [terms]
  );

  const activeEnrollments = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id && e.status === 'enrolled')
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const hasScores = e.hasScores !== false;
        const avg = hasScores
          ? computeCourseAverage(e.scores, course?.weights, course?.dropLowestLab)
          : 0;
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        return { enrollment: e, course, lecturer, avg, hasScores, attPct };
      })
      .filter((item) => item.course !== undefined);
  }, [currentUser, enrollments, courses, users]);

  const cumulativeGpa = useMemo(() => {
    if (!currentUser) return 0;
    const gpaEnrollments = enrollments.filter(
      (e) =>
        e.studentId === currentUser.id &&
        (e.status === 'enrolled' || e.status === 'completed') &&
        e.hasScores !== false
    );
    let totalPoints = 0;
    let totalCredits = 0;
    for (const e of gpaEnrollments) {
      const c = courses.find((item) => item.id === e.courseId);
      if (!c) continue;
      const avg = computeCourseAverage(e.scores, c.weights, c.dropLowestLab);
      totalPoints += scoreToGpaPoints(avg) * c.credits;
      totalCredits += c.credits;
    }
    return totalCredits > 0 ? Number((totalPoints / totalCredits).toFixed(2)) : 0;
  }, [currentUser, enrollments, courses]);

  const overallAttendance = useMemo(() => {
    if (activeEnrollments.length === 0) return 100;
    const attended = activeEnrollments.reduce((sum, i) => sum + i.enrollment.sessionsAttended, 0);
    const total = activeEnrollments.reduce((sum, i) => sum + i.enrollment.totalSessions, 0);
    return getAttendancePercentage(attended, total);
  }, [activeEnrollments]);

  const currentTermCredits = useMemo(
    () => activeEnrollments.reduce((sum, i) => sum + (i.course?.credits ?? 0), 0),
    [activeEnrollments]
  );

  const activeHolds = useMemo(
    () => (currentUser ? holds.filter((h) => h.studentId === currentUser.id && h.active) : []),
    [holds, currentUser]
  );

  const deadlinesList = useMemo(() => {
    const rows: ActiveDeliverableModal[] = [];

    for (const item of activeEnrollments) {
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
          attachmentUrl: sub?.attachmentUrl ?? '',
          attachmentName: sub?.attachmentName ?? '',
          attemptCount: sub?.attemptCount ?? 0,
          maxAttempts: dl.maxAttempts ?? 3,
          isLate: Boolean(sub?.isLate),
          rubricCriteria: dl.rubricCriteria,
          rubricScores: sub?.rubricScores,
          computedScore: sub?.computedScore,
          lecturerFeedback: sub?.lecturerFeedback ?? '',
          reviewedAt: sub?.reviewedAt,
        });
      }
    }

    return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [activeEnrollments, submissions]);

  const needsActionItems = useMemo(() => {
    const items: {
      id: string;
      kind: 'hold' | 'attendance' | 'deliverable';
      title: string;
      detail: string;
      ctaLabel: string;
      onAction: () => void;
    }[] = [];

    for (const h of activeHolds) {
      items.push({
        id: `act-hold-${h.id}`,
        kind: 'hold',
        title: `Active Hold: ${h.title}`,
        detail: h.reason,
        ctaLabel: 'Resolve Hold',
        onAction: () => navigate('/student/financials'),
      });
    }

    for (const item of activeEnrollments) {
      if (item.attPct < thresholds.passAttendance) {
        items.push({
          id: `act-att-${item.enrollment.id}`,
          kind: 'attendance',
          title: `Low Attendance in ${item.course!.code} (${item.attPct}%)`,
          detail: `Below ${thresholds.passAttendance}% minimum threshold. Submit an excused absence or scan lecture QR.`,
          ctaLabel: 'Open Attendance',
          onAction: () => navigate('/student/attendance'),
        });
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    for (const dl of deadlinesList) {
      if (dl.status === 'Pending' && dl.dueDate <= today) {
        items.push({
          id: `act-dl-${dl.enrollmentId}-${dl.deadlineId}`,
          kind: 'deliverable',
          title: `Past-Due Deliverable: ${dl.courseCode} · ${dl.title}`,
          detail: `Due ${dl.dueDate}. Submit deliverable notes or attachment link.`,
          ctaLabel: 'Submit Now',
          onAction: () => openDeliverable(dl),
        });
      }
    }

    return items;
  }, [activeHolds, activeEnrollments, deadlinesList, thresholds.passAttendance, navigate]);

  const openDeliverable = (dl: ActiveDeliverableModal) => {
    triggerHaptic('heavy');
    setDeliverableModal(dl);
    setDraftSubmission(dl.submissionText);
    setDraftAttachmentUrl(dl.attachmentUrl);
    setDraftAttachmentName(dl.attachmentName);
    setSubError(null);
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverableModal || submitting) return;
    setSubmitting(true);
    const res = await submitAssignment(
      deliverableModal.enrollmentId,
      deliverableModal.deadlineId,
      draftSubmission,
      {
        attachmentUrl: draftAttachmentUrl.trim() || undefined,
        attachmentName: draftAttachmentName.trim() || undefined,
      }
    );
    setSubmitting(false);
    if (!res.ok) {
      setSubError(res.error ?? 'Could not submit assignment.');
      return;
    }
    setDeliverableModal(null);
  };

  const gpaTier = getMetricTier(cumulativeGpa, 'gpa', thresholds);
  const attTier = getMetricTier(overallAttendance, 'attendance', thresholds);

  if (isLoadingData) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading Academic Overview">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-[#E5E5E5] dark:bg-[#262626]" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]" />
      </div>
    );
  }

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
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setTranscriptOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Official Transcript</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => navigate('/student/grades')}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            View Full Gradebook
          </motion.button>
        </div>
      </div>

      {/* Needs Action Queue */}
      {needsActionItems.length > 0 && (
        <section
          aria-label="Needs Action Queue"
          className="rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/5 p-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
              <h2 className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Needs Action ({needsActionItems.length})
              </h2>
            </div>
            <span className="text-[11px] font-medium text-[#DC2626]">Priority Student Queue</span>
          </div>
          <SwissGrid className="space-y-2.5">
            {needsActionItems.map((item) => (
              <SwissItem
                key={item.id}
                className="flex flex-col gap-3 rounded-lg border border-[#E5E5E5] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">{item.detail}</p>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={item.onAction}
                  className="min-h-[34px] shrink-0 rounded-lg bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  {item.ctaLabel}
                </motion.button>
              </SwissItem>
            ))}
          </SwissGrid>
        </section>
      )}

      {/* Top 3 KPI Stat Cards */}
      <SwissGrid className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
            4.00 institutional scale · {activeEnrollments.length} active courses
          </p>
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
        </SwissItem>
      </SwissGrid>

      {/* Degree Audit Panel */}
      {currentUser && (
        <DegreeAuditPanel
          department={currentUser.department}
          earnedCredits={currentUser.creditsCompleted ?? 64}
          inProgressCredits={currentTermCredits}
          cumulativeGpa={cumulativeGpa}
        />
      )}

      {/* D3 Historical Grade Trends Progress Tracker */}
      <GradeTrendTracker
        entries={activeEnrollments
          .filter((item) => item.hasScores)
          .map(({ enrollment, course, avg }) => ({
            courseId: course!.id,
            code: course!.code,
            title: course!.title,
            credits: course!.credits,
            scores: enrollment.scores,
            avg,
          }))}
        thresholds={thresholds}
        darkMode={darkMode}
      />

      {/* Course Performance & Syllabus Modules */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Active Course Performance &amp; Modules
          </h2>
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
            {activeTerm?.name ?? 'Fall Semester 2026'}
          </span>
        </div>

        {activeEnrollments.length === 0 ? (
          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-8 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            You have no active course enrollments. Visit Add / Drop to register for courses.
          </div>
        ) : (
          <SwissGrid className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {activeEnrollments.map(({ enrollment, course, lecturer, avg, hasScores, attPct }) => {
              const gradeTier = getMetricTier(avg, 'grade', thresholds);
              const publishedModules = (course!.modules ?? []).filter((m) => m.published);
              return (
                <SwissItem
                  key={enrollment.id}
                  className="flex flex-col justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 transition-colors hover:border-[#0A0A0A]/40 dark:border-[#262626] dark:bg-[#141414] dark:hover:border-[#FAFAFA]/40"
                >
                  <div>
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
                          {lecturer?.name ?? 'Faculty Member'} · Syllabus{' '}
                          {course!.syllabusCompletion}%
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-tabular text-4xl font-semibold leading-none ${
                            hasScores
                              ? getMetricTextClass(avg, 'grade', thresholds)
                              : 'text-[#737373]'
                          }`}
                        >
                          {hasScores ? avg : 'IP'}
                        </div>
                        <span
                          className={`mt-1.5 block text-[11px] font-medium ${
                            hasScores
                              ? getMetricTextClass(avg, 'grade', thresholds)
                              : 'text-[#737373]'
                          }`}
                        >
                          {hasScores ? getTierLabel(gradeTier, 'grade') : 'In Progress'}
                        </span>
                      </div>
                    </div>

                    {/* Course Modules */}
                    {publishedModules.length > 0 && (
                      <div className="mt-4 space-y-2 border-t border-[#E5E5E5] pt-3 dark:border-[#262626]">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#737373]">
                          <BookOpen className="h-3 w-3" />
                          <span>Syllabus Modules ({publishedModules.length})</span>
                        </div>
                        {publishedModules.map((mod) => (
                          <div
                            key={mod.id}
                            className="rounded-md border border-[#E5E5E5] bg-white p-2.5 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                                Wk {mod.weekNumber}: {mod.title}
                              </span>
                              {(mod.completed ?? mod.published) && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A] dark:text-[#3B6824]" />
                              )}
                            </div>
                            {mod.resources.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-2">
                                {mod.resources.map((res) => {
                                  const safeUrl = getSafeExternalUrl(res.url);
                                  if (!safeUrl) return null;
                                  return (
                                    <a
                                      key={res.id}
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-[#737373] underline hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                                    >
                                      <span>{res.label}</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#E5E5E5] pt-4 text-xs dark:border-[#262626]">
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
                      {hasScores
                        ? `M ${enrollment.scores.midterm} · L ${enrollment.scores.lab} · P ${enrollment.scores.project} · F ${enrollment.scores.final}`
                        : 'Awaiting scored deliverables'}
                    </span>
                  </div>
                </SwissItem>
              );
            })}
          </SwissGrid>
        )}
      </section>

      {/* Upcoming Deadlines & Submissions */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Upcoming Deadlines &amp; Submissions
          </h2>
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
            Submit work, attach deliverable URLs, or inspect rubric scores
          </span>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          {deadlinesList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#737373]">
              No pending coursework deliverables in your active enrollments.
            </div>
          ) : (
            <SwissGrid className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              {deadlinesList.map((dl) => {
                const isReviewed = dl.status === 'Reviewed';
                const isSubmitted = dl.status === 'Submitted' || isReviewed;

                return (
                  <SwissItem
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
                        {dl.isLate && (
                          <span className="rounded border border-[#DC2626]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
                            Late
                          </span>
                        )}
                        {typeof dl.computedScore === 'number' && (
                          <span className="rounded border border-[#16A34A]/40 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#16A34A] dark:text-[#3B6824]">
                            Rubric Score: {dl.computedScore}%
                          </span>
                        )}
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

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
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
                          <span>Reviewed · Rubric</span>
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
                    </motion.button>
                  </SwissItem>
                );
              })}
            </SwissGrid>
          )}
        </div>
      </section>

      {/* Accessible ModalDialog for Assignment Submission & Rubric Breakdown */}
      <ModalDialog
        open={deliverableModal !== null}
        onClose={() => setDeliverableModal(null)}
        title={deliverableModal?.title ?? 'Course Deliverable'}
        subtitle={
          deliverableModal
            ? `${deliverableModal.courseCode} · ${deliverableModal.type} · Due ${deliverableModal.dueDate} · Attempt ${deliverableModal.attemptCount}/${deliverableModal.maxAttempts}`
            : undefined
        }
      >
        {deliverableModal && (
          <div className="space-y-4">
            {deliverableModal.lecturerFeedback && (
              <div className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 p-4 dark:border-[#3B6824]/40 dark:bg-[#254117]/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#16A34A] dark:text-[#3B6824]">
                    Faculty Feedback
                  </span>
                  {typeof deliverableModal.computedScore === 'number' && (
                    <span className="font-mono-tabular text-xs font-semibold text-[#16A34A] dark:text-[#3B6824]">
                      {deliverableModal.computedScore}%
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {deliverableModal.lecturerFeedback}
                </p>

                {deliverableModal.rubricCriteria && deliverableModal.rubricScores && (
                  <div className="mt-3 space-y-1 border-t border-[#16A34A]/20 pt-2.5 text-xs">
                    {deliverableModal.rubricCriteria.map((rc) => (
                      <div key={rc.id} className="flex items-center justify-between">
                        <span className="text-[#737373] dark:text-[#A3A3A3]">{rc.label}</span>
                        <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {deliverableModal.rubricScores?.[rc.id] ?? 0} / {rc.maxPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmitDeliverable} className="space-y-4">
              <div>
                <label
                  htmlFor="deliverable-notes"
                  className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                >
                  Submission Notes / Abstract
                </label>
                <textarea
                  id="deliverable-notes"
                  rows={4}
                  disabled={deliverableModal.status === 'Reviewed'}
                  value={draftSubmission}
                  onChange={(e) => {
                    setDraftSubmission(e.target.value);
                    if (subError) setSubError(null);
                  }}
                  placeholder="Describe your solution, test metrics, or methodology..."
                  className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none disabled:opacity-60 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="deliverable-att-name"
                    className="mb-1 block text-xs font-medium text-[#737373]"
                  >
                    File / Artifact Label (optional)
                  </label>
                  <input
                    id="deliverable-att-name"
                    type="text"
                    disabled={deliverableModal.status === 'Reviewed'}
                    value={draftAttachmentName}
                    onChange={(e) => setDraftAttachmentName(e.target.value)}
                    placeholder="e.g., raft-report.pdf"
                    className="h-9 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs text-[#0A0A0A] disabled:opacity-60 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="deliverable-att-url"
                    className="mb-1 block text-xs font-medium text-[#737373]"
                  >
                    Artifact URL (https://...)
                  </label>
                  <input
                    id="deliverable-att-url"
                    type="url"
                    disabled={deliverableModal.status === 'Reviewed'}
                    value={draftAttachmentUrl}
                    onChange={(e) => setDraftAttachmentUrl(e.target.value)}
                    placeholder="https://github.com/..."
                    className="h-9 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs text-[#0A0A0A] disabled:opacity-60 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                  />
                </div>
              </div>

              {subError && (
                <p role="alert" className="text-xs text-[#DC2626]">
                  {subError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeliverableModal(null)}
                  className="h-10 rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
                >
                  Close
                </button>
                {deliverableModal.status !== 'Reviewed' && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    {submitting
                      ? 'Submitting…'
                      : deliverableModal.status === 'Pending'
                      ? 'Submit Work'
                      : 'Update Submission'}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </ModalDialog>

      <TranscriptModal open={transcriptOpen} onClose={() => setTranscriptOpen(false)} />
    </div>
  );
}
