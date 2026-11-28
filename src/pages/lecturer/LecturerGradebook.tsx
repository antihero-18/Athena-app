import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import { AssessmentScores } from '../../types/academic';
import { exportCourseGradebookCsv } from '../../utils/exports';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

const ASSESSMENT_FIELDS: { key: keyof AssessmentScores; label: string }[] = [
  { key: 'midterm', label: 'Midterm' },
  { key: 'lab', label: 'Lab' },
  { key: 'project', label: 'Project' },
  { key: 'final', label: 'Final' },
];

export function LecturerGradebook() {
  const { currentUser, courses, enrollments, users, thresholds, updateEnrollmentScore } =
    useAcademic();

  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    const owned = courses.filter((c) => c.lecturerId === currentUser.id);
    if (owned.length > 0) return owned;
    const deptMatches = courses.filter((c) => c.department === currentUser.department);
    return deptMatches.length > 0 ? deptMatches : courses;
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => lecturerCourses[0]?.id ?? courses[0]?.id ?? ''
  );

  const [editingCell, setEditingCell] = useState<{
    enrollmentId: string;
    field: keyof AssessmentScores;
  } | null>(null);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? lecturerCourses[0],
    [courses, selectedCourseId, lecturerCourses]
  );

  const rows = useMemo(() => {
    if (!activeCourse) return [];
    return enrollments
      .filter((e) => e.courseId === activeCourse.id)
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const avg = computeCourseAverage(e.scores);
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(avg, 'grade', thresholds);
        return { enrollment: e, student, avg, attPct, tier };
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

  const handleExportCsv = () => {
    if (!activeCourse) return;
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

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Interactive Gradebook
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Click any numerical score (0–100) to edit · Changes sync immediately to student records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Course Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
            {lecturerCourses.map((c) => {
              const active = activeCourse?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(c.id);
                    setEditingCell(null);
                  }}
                  className={`rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {c.code}
                </button>
              );
            })}
          </div>

          {activeCourse && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {activeCourse && (
        <>
          {/* Narrow Viewport Student Grade Cards (< 768px) */}
          <div className="space-y-3 md:hidden">
            {rows.map(({ enrollment, student, avg, attPct, tier }) => (
              <div
                key={enrollment.id}
                className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {student!.name}
                    </h2>
                    <p className="mt-0.5 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {student!.academicId} · Attendance{' '}
                      <span className={getMetricTextClass(attPct, 'attendance', thresholds)}>
                        {attPct}%
                      </span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono-tabular text-2xl font-semibold leading-none ${getMetricTextClass(
                        avg,
                        'grade',
                        thresholds
                      )}`}
                    >
                      {avg}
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
                        <span className="text-xs text-[#737373]">{f.label}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) =>
                            handleScoreChange(enrollment.id, f.key, e.target.value)
                          }
                          aria-label={`${student!.name} ${f.label} score`}
                          className={`h-8 w-14 rounded-md border border-transparent bg-transparent text-right font-mono-tabular text-sm font-semibold focus:border-[#0A0A0A] focus:outline-none dark:focus:border-[#FAFAFA] ${getMetricTextClass(
                            val,
                            'grade',
                            thresholds
                          )}`}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Swiss Gradebook Table (>= 768px) */}
          <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4 dark:border-[#262626]">
              <div>
                <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                  {activeCourse.code} · {activeCourse.department}
                </span>
                <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {activeCourse.title}
                </h2>
              </div>
              <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                {rows.length} enrolled
              </span>
            </div>

            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                  <th className="px-6 py-3.5">Student</th>
                  {ASSESSMENT_FIELDS.map((f) => (
                    <th key={f.key} className="px-4 py-3.5 text-right">
                      {f.label}
                    </th>
                  ))}
                  <th className="px-4 py-3.5 text-right">Final Avg</th>
                  <th className="px-4 py-3.5 text-right">Attendance</th>
                  <th className="px-6 py-3.5 text-right">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                {rows.map(({ enrollment, student, avg, attPct, tier }) => (
                  <tr
                    key={enrollment.id}
                    className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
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
                              onClick={() =>
                                setEditingCell({ enrollmentId: enrollment.id, field: f.key })
                              }
                              title="Click to edit score"
                              className={`inline-flex h-8 min-w-[44px] items-center justify-end rounded-md border border-transparent px-2 font-mono-tabular font-medium transition-colors hover:border-[#E5E5E5] hover:bg-white dark:hover:border-[#262626] dark:hover:bg-[#0A0A0A] ${getMetricTextClass(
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
                      {avg}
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
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
