import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Lock } from 'lucide-react';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { TranscriptModal } from '../../components/TranscriptModal';
import { useAcademic } from '../../context/AcademicContext';
import {
  computeCourseAverage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToLetterGrade,
} from '../../utils/metrics';

type GradeFilter = 'all' | 'good' | 'average' | 'bad';

export function StudentGrades() {
  const { currentUser, terms, courses, enrollments, users, thresholds } = useAcademic();
  const [filter, setFilter] = useState<GradeFilter>('all');
  const [termFilter, setTermFilter] = useState<string>('all');
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const rows = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter(
        (e) =>
          e.studentId === currentUser.id &&
          (e.status === 'enrolled' || e.status === 'completed' || e.status === 'withdrawn') &&
          (termFilter === 'all' || (e.termId ?? 'term-2026-fa') === termFilter)
      )
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const term = terms.find((t) => t.id === (e.termId ?? course?.termId));
        const hasScores = e.hasScores !== false && e.status !== 'withdrawn';
        const avg = hasScores
          ? computeCourseAverage(e.scores, course?.weights, course?.dropLowestLab)
          : 0;
        const letter =
          e.status === 'withdrawn'
            ? 'W'
            : hasScores
            ? e.letterGrade || scoreToLetterGrade(avg, e.status)
            : 'IP';
        const tier = getMetricTier(avg, 'grade', thresholds);
        return { enrollment: e, course, lecturer, term, hasScores, avg, letter, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, terms, thresholds, termFilter]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      good: rows.filter((r) => r.hasScores && r.tier === 'good').length,
      average: rows.filter((r) => r.hasScores && r.tier === 'average').length,
      bad: rows.filter((r) => r.hasScores && r.tier === 'bad').length,
    }),
    [rows]
  );

  const filteredRows = useMemo(() => {
    if (filter === 'all') return rows;
    return rows.filter((r) => r.hasScores && r.tier === filter);
  }, [rows, filter]);

  const filterButtons: { id: GradeFilter; label: string }[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'good', label: `Above Average (${counts.good})` },
    { id: 'average', label: `Average (${counts.average})` },
    { id: 'bad', label: `Needs Attention (${counts.bad})` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Itemized Grades
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Weighted averages · ≥{thresholds.goodGrade} Above Average · {thresholds.passGrade}–
            {thresholds.goodGrade - 1} Average · &lt;{thresholds.passGrade} Needs Attention
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter grades by term"
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="h-10 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
          >
            <option value="all">All Terms</option>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setTranscriptOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Official Transcript</span>
          </motion.button>

          {/* Segmented Filter Control */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
            {filterButtons.map((btn) => {
              const active = filter === btn.id;
              const activeClass =
                btn.id === 'good'
                  ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                  : btn.id === 'average'
                  ? 'bg-[#737373] text-white'
                  : btn.id === 'bad'
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]';
              return (
                <motion.button
                  key={btn.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => setFilter(btn.id)}
                  className={`min-h-[30px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? activeClass
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {btn.label}
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            No courses match this term or grade bracket.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setTermFilter('all');
            }}
            className="mt-3 rounded-lg border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
          >
            Show All Courses
          </button>
        </div>
      ) : (
        <>
          {/* Narrow Viewport Assessment Cards (< 768px) */}
          <SwissGrid className="space-y-3 md:hidden">
            {filteredRows.map(({ enrollment, course, lecturer, term, hasScores, avg, letter, tier }) => {
              const { midterm, lab, project, final } = enrollment.scores;
              return (
                <SwissItem
                  key={enrollment.id}
                  className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                        {course!.code} · {course!.credits} cr · {term?.code ?? '2026-FA'}
                      </span>
                      <h2 className="mt-1 font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course!.title}
                      </h2>
                      <p className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                        {lecturer?.name}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono-tabular text-3xl font-semibold leading-none ${
                          hasScores ? getMetricTextClass(avg, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? `${avg} (${letter})` : letter}
                      </div>
                      <span
                        className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          hasScores
                            ? getMetricBadgeBgClass(avg, 'grade', thresholds)
                            : 'bg-[#737373] text-white'
                        }`}
                      >
                        {enrollment.status === 'withdrawn'
                          ? 'Withdrawn'
                          : hasScores
                          ? getTierLabel(tier, 'grade')
                          : 'In Progress'}
                      </span>
                    </div>
                  </div>

                  {hasScores && (
                    <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[#E5E5E5] pt-3 text-center dark:border-[#262626]">
                      {[
                        { label: 'Midterm', val: midterm },
                        { label: 'Lab', val: lab },
                        { label: 'Project', val: project },
                        { label: 'Final', val: final },
                      ].map((s) => (
                        <div key={s.label}>
                          <span className="block text-[10px] text-[#737373]">{s.label}</span>
                          <span
                            className={`mt-0.5 block font-mono-tabular text-sm font-semibold ${getMetricTextClass(
                              s.val,
                              'grade',
                              thresholds
                            )}`}
                          >
                            {s.val}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SwissItem>
              );
            })}
          </SwissGrid>

          {/* Swiss Assessment Table (>= 768px) */}
          <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                  <th className="px-6 py-3.5">Course</th>
                  <th className="px-4 py-3.5 text-right">Midterm</th>
                  <th className="px-4 py-3.5 text-right">Lab</th>
                  <th className="px-4 py-3.5 text-right">Project</th>
                  <th className="px-4 py-3.5 text-right">Final</th>
                  <th className="px-4 py-3.5 text-right">Weighted Avg</th>
                  <th className="px-4 py-3.5 text-right">Grade</th>
                  <th className="px-6 py-3.5 text-right">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                {filteredRows.map(({ enrollment, course, lecturer, term, hasScores, avg, letter, tier }) => {
                  const { midterm, lab, project, final } = enrollment.scores;
                  return (
                    <tr
                      key={enrollment.id}
                      className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                          <span>
                            {course!.code} · {course!.credits} cr · {term?.code ?? '2026-FA'}
                          </span>
                          {(enrollment.gradesLocked || course?.gradesLocked) && (
                            <Lock className="h-3 w-3 text-[#737373]" aria-label="Final grade locked" />
                          )}
                        </div>
                        <div className="mt-0.5 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {course!.title}
                        </div>
                        <div className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                          {lecturer?.name}
                        </div>
                      </td>

                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                          hasScores ? getMetricTextClass(midterm, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? midterm : '—'}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                          hasScores ? getMetricTextClass(lab, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? lab : '—'}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                          hasScores ? getMetricTextClass(project, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? project : '—'}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                          hasScores ? getMetricTextClass(final, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? final : '—'}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular text-base font-semibold ${
                          hasScores ? getMetricTextClass(avg, 'grade', thresholds) : 'text-[#737373]'
                        }`}
                      >
                        {hasScores ? avg : '—'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {letter}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                            hasScores
                              ? getMetricBadgeBgClass(avg, 'grade', thresholds)
                              : 'bg-[#737373] text-white'
                          }`}
                        >
                          {enrollment.status === 'withdrawn'
                            ? 'Withdrawn'
                            : hasScores
                            ? getTierLabel(tier, 'grade')
                            : 'In Progress'}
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

      <TranscriptModal open={transcriptOpen} onClose={() => setTranscriptOpen(false)} />
    </div>
  );
}
