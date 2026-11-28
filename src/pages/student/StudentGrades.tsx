import React, { useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import { TranscriptModal } from '../../components/TranscriptModal';
import { useAcademic } from '../../context/AcademicContext';
import {
  computeCourseAverage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

type GradeFilter = 'all' | 'good' | 'average' | 'bad';

export function StudentGrades() {
  const { currentUser, courses, enrollments, users, thresholds } = useAcademic();
  const [filter, setFilter] = useState<GradeFilter>('all');
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const rows = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const avg = computeCourseAverage(e.scores);
        const tier = getMetricTier(avg, 'grade', thresholds);
        return { enrollment: e, course, lecturer, avg, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, thresholds]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      good: rows.filter((r) => r.tier === 'good').length,
      average: rows.filter((r) => r.tier === 'average').length,
      bad: rows.filter((r) => r.tier === 'bad').length,
    }),
    [rows]
  );

  const filteredRows = useMemo(() => {
    if (filter === 'all') return rows;
    return rows.filter((r) => r.tier === filter);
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
            Thresholds: ≥{thresholds.goodGrade} Above Average · {thresholds.passGrade}–
            {thresholds.goodGrade - 1} Average · &lt;{thresholds.passGrade} Needs Attention
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTranscriptOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Official Transcript</span>
          </button>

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
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFilter(btn.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? activeClass
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            No courses match this grade bracket.
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-3 rounded-lg border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
          >
            Show All Courses
          </button>
        </div>
      ) : (
        <>
          {/* Narrow Viewport Assessment Cards (< 768px) */}
          <div className="space-y-3 md:hidden">
            {filteredRows.map(({ enrollment, course, lecturer, avg, tier }) => {
              const { midterm, lab, project, final } = enrollment.scores;
              return (
                <div
                  key={enrollment.id}
                  className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                        {course!.code} · {course!.credits} cr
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
                        className={`font-mono-tabular text-3xl font-semibold leading-none ${getMetricTextClass(
                          avg,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {avg}
                      </div>
                      <span
                        className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium ${getMetricBadgeBgClass(
                          avg,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {getTierLabel(tier, 'grade')}
                      </span>
                    </div>
                  </div>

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
                </div>
              );
            })}
          </div>

          {/* Swiss Assessment Table (>= 768px) */}
          <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                  <th className="px-6 py-3.5">Course</th>
                  <th className="px-4 py-3.5 text-right">Midterm</th>
                  <th className="px-4 py-3.5 text-right">Lab</th>
                  <th className="px-4 py-3.5 text-right">Project</th>
                  <th className="px-4 py-3.5 text-right">Final</th>
                  <th className="px-4 py-3.5 text-right">Course Average</th>
                  <th className="px-6 py-3.5 text-right">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                {filteredRows.map(({ enrollment, course, lecturer, avg, tier }) => {
                  const { midterm, lab, project, final } = enrollment.scores;
                  return (
                    <tr
                      key={enrollment.id}
                      className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-6 py-4">
                        <div className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                          {course!.code} · {course!.credits} cr
                        </div>
                        <div className="mt-0.5 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {course!.title}
                        </div>
                        <div className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                          {lecturer?.name}
                        </div>
                      </td>

                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${getMetricTextClass(
                          midterm,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {midterm}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${getMetricTextClass(
                          lab,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {lab}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${getMetricTextClass(
                          project,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {project}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular font-medium ${getMetricTextClass(
                          final,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {final}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono-tabular text-base font-semibold ${getMetricTextClass(
                          avg,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {avg}
                      </td>
                      <td className="px-6 py-4 text-right">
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

      <TranscriptModal open={transcriptOpen} onClose={() => setTranscriptOpen(false)} />
    </div>
  );
}
