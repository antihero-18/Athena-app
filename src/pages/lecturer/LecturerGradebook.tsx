import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Lock, SlidersHorizontal, Unlock } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { AssessmentScores, AssessmentWeights } from '../../types/academic';
import { exportCourseGradebookCsv } from '../../utils/exports';
import { triggerHaptic } from '../../utils/haptics';
import {
  computeCourseAverage,
  DEFAULT_ASSESSMENT_WEIGHTS,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToLetterGrade,
} from '../../utils/metrics';

const ASSESSMENT_FIELDS: { key: keyof AssessmentScores; label: string }[] = [
  { key: 'midterm', label: 'Midterm' },
  { key: 'lab', label: 'Lab' },
  { key: 'project', label: 'Project' },
  { key: 'final', label: 'Final' },
];

export function LecturerGradebook() {
  const {
    currentUser,
    courses,
    enrollments,
    users,
    thresholds,
    pendingGradebookTarget,
    clearPendingGradebookTarget,
    updateEnrollmentScore,
    updateCourseWeights,
    lockCourseGrades,
  } = useAcademic();

  // Strict RBAC scoping
  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => c.lecturerId === currentUser.id);
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => lecturerCourses[0]?.id ?? ''
  );
  const [highlightedStudentId, setHighlightedStudentId] = useState<string | null>(null);

  const [editingCell, setEditingCell] = useState<{
    enrollmentId: string;
    field: keyof AssessmentScores;
  } | null>(null);

  const [weightsOpen, setWeightsOpen] = useState(false);
  const [lockConfirmOpen, setLockConfirmOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const activeCourse = useMemo(
    () =>
      lecturerCourses.find((c) => c.id === selectedCourseId) ?? lecturerCourses[0] ?? null,
    [lecturerCourses, selectedCourseId]
  );

  // Sync cross-page target from Overview / Courses
  useEffect(() => {
    if (!pendingGradebookTarget) return;
    if (lecturerCourses.some((c) => c.id === pendingGradebookTarget.courseId)) {
      setSelectedCourseId(pendingGradebookTarget.courseId);
      setHighlightedStudentId(pendingGradebookTarget.studentId ?? null);
    }
    clearPendingGradebookTarget();
  }, [pendingGradebookTarget, lecturerCourses, clearPendingGradebookTarget]);

  const [draftWeights, setDraftWeights] = useState<AssessmentWeights>(DEFAULT_ASSESSMENT_WEIGHTS);
  const [draftDropLowestLab, setDraftDropLowestLab] = useState(false);

  useEffect(() => {
    if (!activeCourse) return;
    setDraftWeights(activeCourse.weights ?? DEFAULT_ASSESSMENT_WEIGHTS);
    setDraftDropLowestLab(Boolean(activeCourse.dropLowestLab));
  }, [activeCourse]);

  const rows = useMemo(() => {
    if (!activeCourse) return [];
    return enrollments
      .filter(
        (e) =>
          e.courseId === activeCourse.id &&
          (e.status === 'enrolled' || e.status === 'completed')
      )
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const avg = computeCourseAverage(
          e.scores,
          activeCourse.weights,
          activeCourse.dropLowestLab
        );
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(avg, 'grade', thresholds);
        const letter = e.letterGrade ?? scoreToLetterGrade(avg, e.status);
        return { enrollment: e, student, avg, attPct, tier, letter };
      })
      .filter((r) => r.student !== undefined)
      .sort((a, b) => a.student!.name.localeCompare(b.student!.name));
  }, [activeCourse, enrollments, users, thresholds]);

  const handleScoreChange = (
    enrollmentId: string,
    field: keyof AssessmentScores,
    raw: string
  ) => {
    if (raw === '') {
      updateEnrollmentScore(enrollmentId, field, 0);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isNaN(parsed)) {
      updateEnrollmentScore(enrollmentId, field, parsed);
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse) return;
    const res = await updateCourseWeights(activeCourse.id, draftWeights, draftDropLowestLab);
    setActionBanner({
      type: res.ok ? 'ok' : 'error',
      text: res.ok
        ? res.message ?? 'Assessment weights updated.'
        : res.error ?? 'Weights must sum to 100%.',
    });
    if (res.ok) setWeightsOpen(false);
  };

  const handleConfirmLockGrades = async () => {
    if (!activeCourse) return;
    const res = await lockCourseGrades(activeCourse.id);
    setLockConfirmOpen(false);
    setActionBanner({
      type: res.ok ? 'ok' : 'error',
      text: res.ok
        ? res.message ?? 'Grades submitted and locked to Registrar SIS.'
        : res.error ?? 'Could not lock grades.',
    });
  };

  const handleExportCsv = () => {
    if (!activeCourse) return;
    triggerHaptic('medium');
    exportCourseGradebookCsv(
      activeCourse,
      rows.map((r) => ({
        student: r.student!,
        midterm: r.enrollment.scores.midterm,
        lab: r.enrollment.scores.lab,
        project: r.enrollment.scores.project,
        final: r.enrollment.scores.final,
        average: r.avg,
        attendancePct: r.attPct,
      })),
      thresholds
    );
  };

  const currentWeights = activeCourse?.weights ?? DEFAULT_ASSESSMENT_WEIGHTS;
  const weightsSum =
    draftWeights.midterm + draftWeights.lab + draftWeights.project + draftWeights.final;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Interactive Gradebook
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Weighted grading matrix synced directly to student transcripts and SIS standing
          </p>
        </div>

        {lecturerCourses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Course Tabs */}
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
              {lecturerCourses.map((c) => {
                const active = activeCourse?.id === c.id;
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedCourseId(c.id);
                      setEditingCell(null);
                      setHighlightedStudentId(null);
                    }}
                    className={`min-h-[32px] rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                        : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    {c.code}
                  </motion.button>
                );
              })}
            </div>

            {activeCourse && (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => {
                    triggerHaptic('heavy');
                    setWeightsOpen((v) => !v);
                  }}
                  disabled={Boolean(activeCourse.gradesLocked)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] disabled:opacity-50 dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Weights</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={handleExportCsv}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </motion.button>

                {activeCourse.gradesLocked ? (
                  <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#16A34A]/40 bg-[#16A34A]/10 px-3.5 text-xs font-semibold text-[#16A34A] dark:text-[#3B6824]">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Final Grades Locked</span>
                  </span>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={() => {
                      triggerHaptic('heavy');
                      setLockConfirmOpen(true);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Submit & Lock Final Grades</span>
                  </motion.button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {actionBanner && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            actionBanner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          {actionBanner.text}
        </div>
      )}

      {lecturerCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            No Gradebooks Assigned
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#737373] dark:text-[#A3A3A3]">
            Your faculty account currently has no active sections to grade.
          </p>
        </div>
      ) : (
        activeCourse && (
          <>
            {weightsOpen && !activeCourse.gradesLocked && (
              <form
                onSubmit={handleSaveWeights}
                className="rounded-lg border border-[#0A0A0A] bg-[#FAFAFA] p-5 dark:border-[#FAFAFA] dark:bg-[#141414]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Assessment Weighting & Policy ({activeCourse.code})
                    </h2>
                    <p className="text-xs text-[#737373]">
                      Weights must total exactly 100% (currently{' '}
                      <span
                        className={`font-mono-tabular font-semibold ${
                          weightsSum === 100 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {weightsSum}%
                      </span>
                      )
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    <input
                      type="checkbox"
                      checked={draftDropLowestLab}
                      onChange={(e) => setDraftDropLowestLab(e.target.checked)}
                      className="h-4 w-4 accent-[#0A0A0A]"
                    />
                    <span>Apply Drop-Lowest Lab (+4% lab curve)</span>
                  </label>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {ASSESSMENT_FIELDS.map((f) => (
                    <label
                      key={f.key}
                      className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 dark:border-[#262626] dark:bg-[#0A0A0A]"
                    >
                      <span className="block text-[11px] text-[#737373]">{f.label} (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={draftWeights[f.key]}
                        onChange={(e) =>
                          setDraftWeights((prev) => ({
                            ...prev,
                            [f.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        className="mt-1 h-8 w-full font-mono-tabular text-sm font-semibold focus:outline-none"
                      />
                    </label>
                  ))}
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setWeightsOpen(false)}
                    className="min-h-[36px] rounded-lg border border-[#E5E5E5] px-3 text-xs font-medium dark:border-[#262626]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={weightsSum !== 100}
                    className="min-h-[36px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    Save Policy
                  </button>
                </div>
              </form>
            )}

            {rows.length === 0 ? (
              <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-12 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
                No students are currently enrolled in {activeCourse.code}.
              </div>
            ) : (
              <>
                {/* Narrow Viewport Student Grade Cards (< 768px) */}
                <SwissGrid className="space-y-3 md:hidden">
                  {rows.map(({ enrollment, student, avg, attPct, tier, letter }) => {
                    const isLocked = Boolean(activeCourse.gradesLocked || enrollment.gradesLocked);
                    const isHighlighted = highlightedStudentId === student!.id;
                    return (
                      <SwissItem
                        key={enrollment.id}
                        className={`rounded-lg border bg-[#FAFAFA] p-5 dark:bg-[#141414] ${
                          isHighlighted
                            ? 'border-[#0A0A0A] ring-1 ring-[#0A0A0A] dark:border-[#FAFAFA] dark:ring-[#FAFAFA]'
                            : 'border-[#E5E5E5] dark:border-[#262626]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h2 className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                              {student!.name}
                            </h2>
                            <p className="mt-0.5 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                              {student!.academicId} · Att{' '}
                              <span className={getMetricTextClass(attPct, 'attendance', thresholds)}>
                                {attPct}%
                              </span>
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <div
                              className={`font-mono-tabular text-2xl font-semibold leading-none ${getMetricTextClass(
                                avg,
                                'grade',
                                thresholds
                              )}`}
                            >
                              {avg} ({letter})
                            </div>
                            <span
                              className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${getMetricBadgeBgClass(
                                avg,
                                'grade',
                                thresholds
                              )}`}
                            >
                              {getTierLabel(tier, 'grade')}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#E5E5E5] pt-3 dark:border-[#262626]">
                          {ASSESSMENT_FIELDS.map((f) => {
                            const val = enrollment.scores[f.key];
                            return (
                              <label
                                key={f.key}
                                className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 dark:border-[#262626] dark:bg-[#0A0A0A]"
                              >
                                <span className="text-xs text-[#737373]">
                                  {f.label} ({currentWeights[f.key]}%)
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  disabled={isLocked}
                                  value={val}
                                  onChange={(e) =>
                                    handleScoreChange(enrollment.id, f.key, e.target.value)
                                  }
                                  aria-label={`${student!.name} ${f.label} score`}
                                  className={`h-8 w-14 rounded-md border border-transparent bg-transparent text-right font-mono-tabular text-sm font-semibold focus:border-[#0A0A0A] focus:outline-none disabled:opacity-60 dark:focus:border-[#FAFAFA] ${getMetricTextClass(
                                    val,
                                    'grade',
                                    thresholds
                                  )}`}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </SwissItem>
                    );
                  })}
                </SwissGrid>

                {/* Swiss Gradebook Table (>= 768px) */}
                <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
                  <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4 dark:border-[#262626]">
                    <div>
                      <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                        {activeCourse.code} · {activeCourse.department}
                        {activeCourse.dropLowestLab ? ' · Drop-Lowest Lab Active' : ''}
                      </span>
                      <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {activeCourse.title}
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {activeCourse.gradesLocked ? (
                        <span className="inline-flex items-center gap-1 text-[#16A34A] dark:text-[#3B6824]">
                          <Lock className="h-3.5 w-3.5" /> Locked (SIS Override Required)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Unlock className="h-3.5 w-3.5" /> Open for Editing
                        </span>
                      )}
                      <span>· {rows.length} enrolled</span>
                    </div>
                  </div>

                  <table className="w-full min-w-[820px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                        <th className="px-6 py-3.5">Student</th>
                        {ASSESSMENT_FIELDS.map((f) => (
                          <th key={f.key} className="px-4 py-3.5 text-right">
                            {f.label}{' '}
                            <span className="font-mono-tabular text-[10px] opacity-75">
                              ({currentWeights[f.key]}%)
                            </span>
                          </th>
                        ))}
                        <th className="px-4 py-3.5 text-right">Weighted Avg</th>
                        <th className="px-4 py-3.5 text-right">Attendance</th>
                        <th className="px-6 py-3.5 text-right">Standing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                      {rows.map(({ enrollment, student, avg, attPct, tier, letter }) => {
                        const isLocked = Boolean(
                          activeCourse.gradesLocked || enrollment.gradesLocked
                        );
                        const isHighlighted = highlightedStudentId === student!.id;
                        return (
                          <tr
                            key={enrollment.id}
                            className={`transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02] ${
                              isHighlighted ? 'bg-black/[0.04] dark:bg-white/[0.05]' : ''
                            }`}
                          >
                            <td className="px-6 py-3.5">
                              <div className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                                {student!.name}
                              </div>
                              <div className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                                {student!.academicId} · {student!.email}
                              </div>
                            </td>

                            {ASSESSMENT_FIELDS.map((f) => {
                              const val = enrollment.scores[f.key];
                              const isEditing =
                                !isLocked &&
                                editingCell?.enrollmentId === enrollment.id &&
                                editingCell?.field === f.key;

                              return (
                                <td key={f.key} className="px-4 py-3.5 text-right">
                                  {isEditing ? (
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      autoFocus
                                      value={val}
                                      onChange={(e) =>
                                        handleScoreChange(enrollment.id, f.key, e.target.value)
                                      }
                                      onBlur={() => setEditingCell(null)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === 'Escape') {
                                          setEditingCell(null);
                                        }
                                      }}
                                      aria-label={`${student!.name} ${f.label} score`}
                                      className={`h-8 w-16 rounded-md border border-[#0A0A0A] bg-white px-2 text-right font-mono-tabular text-sm font-semibold focus:outline-none dark:border-[#FAFAFA] dark:bg-[#0A0A0A] ${getMetricTextClass(
                                        val,
                                        'grade',
                                        thresholds
                                      )}`}
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isLocked}
                                      onClick={() =>
                                        setEditingCell({
                                          enrollmentId: enrollment.id,
                                          field: f.key,
                                        })
                                      }
                                      title={
                                        isLocked
                                          ? 'Section grades are locked'
                                          : 'Click to edit score'
                                      }
                                      className={`inline-flex min-h-[32px] min-w-[44px] items-center justify-end rounded-md border border-transparent px-2 font-mono-tabular font-medium transition-colors hover:border-[#E5E5E5] hover:bg-white disabled:cursor-not-allowed disabled:opacity-75 dark:hover:border-[#262626] dark:hover:bg-[#0A0A0A] ${getMetricTextClass(
                                        val,
                                        'grade',
                                        thresholds
                                      )}`}
                                    >
                                      {val}
                                    </button>
                                  )}
                                </td>
                              );
                            })}

                            <td
                              className={`px-4 py-3.5 text-right font-mono-tabular text-base font-semibold ${getMetricTextClass(
                                avg,
                                'grade',
                                thresholds
                              )}`}
                            >
                              {avg} <span className="text-xs font-normal">({letter})</span>
                            </td>

                            <td
                              className={`px-4 py-3.5 text-right font-mono-tabular font-medium ${getMetricTextClass(
                                attPct,
                                'attendance',
                                thresholds
                              )}`}
                            >
                              {attPct}%
                            </td>

                            <td className="px-6 py-3.5 text-right">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${getMetricBadgeBgClass(
                                  avg,
                                  'grade',
                                  thresholds
                                )}`}
                              >
                                {getTierLabel(tier, 'grade')}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )
      )}

      {/* Lock Grades Confirmation Modal */}
      <ModalDialog
        open={lockConfirmOpen && activeCourse !== null}
        onClose={() => setLockConfirmOpen(false)}
        title="Submit & Lock Final Term Grades"
        subtitle={activeCourse ? `${activeCourse.code} · ${activeCourse.title}` : undefined}
      >
        <div className="space-y-4">
          <p className="text-sm text-[#0A0A0A] dark:text-[#FAFAFA]">
            Locking final grades pushes official letter grades to the Registrar SIS and prevents further direct gradebook edits. Post-lock changes require an official Administrator Grade Override recorded in the audit log.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLockConfirmOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium dark:border-[#262626]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmLockGrades()}
              className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Confirm & Lock Grades
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
