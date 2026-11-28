import React, { useMemo } from 'react';
import { Download } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import { Department } from '../../types/academic';
import { exportDepartmentReportCsv } from '../../utils/exports';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

export function AdminOverview() {
  const { users, courses, enrollments, thresholds } = useAcademic();

  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);
  const lecturers = useMemo(() => users.filter((u) => u.role === 'lecturer'), [users]);

  const enrollmentMetrics = useMemo(() => {
    return enrollments.map((e) => {
      const avg = computeCourseAverage(e.scores);
      const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
      const course = courses.find((c) => c.id === e.courseId);
      const student = users.find((u) => u.id === e.studentId);
      return { enrollment: e, avg, attPct, course, student };
    });
  }, [enrollments, courses, users]);

  const institutionMeanGrade = useMemo(() => {
    if (enrollmentMetrics.length === 0) return 0;
    const sum = enrollmentMetrics.reduce((acc, m) => acc + m.avg, 0);
    return Math.round(sum / enrollmentMetrics.length);
  }, [enrollmentMetrics]);

  const probationStats = useMemo(() => {
    if (students.length === 0) return { count: 0, rate: 0 };
    let probationCount = 0;
    for (const s of students) {
      const stuEnrs = enrollmentMetrics.filter((m) => m.enrollment.studentId === s.id);
      if (stuEnrs.length === 0) continue;
      const stuAvg = stuEnrs.reduce((sum, m) => sum + m.avg, 0) / stuEnrs.length;
      const hasRisk =
        stuAvg < thresholds.passGrade ||
        stuEnrs.some(
          (m) => m.avg < thresholds.passGrade || m.attPct < thresholds.passAttendance
        );
      if (hasRisk) probationCount += 1;
    }
    return {
      count: probationCount,
      rate: Math.round((probationCount / students.length) * 100),
    };
  }, [students, enrollmentMetrics, thresholds]);

  const departmentRows = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const deptStudents = students.filter((s) => s.department === dept);
      const deptCourses = courses.filter((c) => c.department === dept);
      const deptCourseIds = new Set(deptCourses.map((c) => c.id));
      const deptMetrics = enrollmentMetrics.filter((m) =>
        deptCourseIds.has(m.enrollment.courseId)
      );

      const meanScore =
        deptMetrics.length > 0
          ? Math.round(
              deptMetrics.reduce((sum, m) => sum + m.avg, 0) / deptMetrics.length
            )
          : 0;
      const meanAttendance =
        deptMetrics.length > 0
          ? Math.round(
              deptMetrics.reduce((sum, m) => sum + m.attPct, 0) / deptMetrics.length
            )
          : 100;
      const atRiskEnrollments = deptMetrics.filter(
        (m) => m.avg < thresholds.passGrade || m.attPct < thresholds.passAttendance
      ).length;

      return {
        department: dept,
        studentCount: deptStudents.length,
        courseCount: deptCourses.length,
        meanScore,
        meanAttendance,
        atRiskEnrollments,
        gradeTier: getMetricTier(meanScore, 'grade', thresholds),
      };
    });
  }, [students, courses, enrollmentMetrics, thresholds]);

  const handleExportReport = () => {
    exportDepartmentReportCsv(departmentRows, thresholds);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Institutional Overview
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            University-wide academic performance · Thresholds ≥{thresholds.goodGrade} / ≥
            {thresholds.passGrade}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportReport}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Report CSV</span>
        </button>
      </div>

      {/* 4 Institution-wide KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
            Total Active Students
          </span>
          <div className="mt-4 font-mono-tabular text-4xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            {students.length}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Across {DEPARTMENTS.length} academic departments
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
            Faculty Count
          </span>
          <div className="mt-4 font-mono-tabular text-4xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            {lecturers.length}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            {courses.length} active courses offered
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Institution Mean Grade
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${getMetricTextClass(
              institutionMeanGrade,
              'grade',
              thresholds
            )}`}
          >
            {institutionMeanGrade}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            {getTierLabel(
              getMetricTier(institutionMeanGrade, 'grade', thresholds),
              'grade'
            )}
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Academic Probation Rate
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${
              probationStats.rate > 0
                ? 'text-[#DC2626]'
                : 'text-[#16A34A] dark:text-[#3B6824]'
            }`}
          >
            {probationStats.rate}%
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            {probationStats.count} of {students.length} students flagged
          </p>
        </div>
      </section>

      {/* Department Performance Comparison */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Department Performance Comparison
          </h2>
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
            Fall Semester 2026
          </span>
        </div>

        {/* Mobile Department Cards (< 768px) */}
        <div className="space-y-3 md:hidden">
          {departmentRows.map((row) => (
            <div
              key={row.department}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {row.department}
                  </h3>
                  <p className="mt-0.5 font-mono-tabular text-xs text-[#737373]">
                    {row.studentCount} students · {row.courseCount} courses
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${getMetricBadgeBgClass(
                    row.meanScore,
                    'grade',
                    thresholds
                  )}`}
                >
                  {getTierLabel(row.gradeTier, 'grade')}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#E5E5E5] pt-3 text-center dark:border-[#262626]">
                <div>
                  <span className="block text-[10px] text-[#737373]">Mean Score</span>
                  <span
                    className={`mt-0.5 block font-mono-tabular text-base font-semibold ${getMetricTextClass(
                      row.meanScore,
                      'grade',
                      thresholds
                    )}`}
                  >
                    {row.meanScore}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#737373]">Attendance</span>
                  <span
                    className={`mt-0.5 block font-mono-tabular text-base font-semibold ${getMetricTextClass(
                      row.meanAttendance,
                      'attendance',
                      thresholds
                    )}`}
                  >
                    {row.meanAttendance}%
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#737373]">At-Risk</span>
                  <span
                    className={`mt-0.5 block font-mono-tabular text-base font-semibold ${
                      row.atRiskEnrollments > 0
                        ? 'text-[#DC2626]'
                        : 'text-[#16A34A] dark:text-[#3B6824]'
                    }`}
                  >
                    {row.atRiskEnrollments}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Department Table (>= 768px) */}
        <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                <th className="px-6 py-3.5">Department</th>
                <th className="px-4 py-3.5 text-right">Students</th>
                <th className="px-4 py-3.5 text-right">Courses</th>
                <th className="px-4 py-3.5 text-right">Mean Score</th>
                <th className="px-4 py-3.5 text-right">Attendance Rate</th>
                <th className="px-4 py-3.5 text-right">At-Risk Flags</th>
                <th className="px-6 py-3.5 text-right">Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
              {departmentRows.map((row) => (
                <tr
                  key={row.department}
                  className="transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
                >
                  <td className="px-6 py-4 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {row.department}
                  </td>
                  <td className="px-4 py-4 text-right font-mono-tabular text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {row.studentCount}
                  </td>
                  <td className="px-4 py-4 text-right font-mono-tabular text-[#737373] dark:text-[#A3A3A3]">
                    {row.courseCount}
                  </td>
                  <td
                    className={`px-4 py-4 text-right font-mono-tabular text-base font-semibold ${getMetricTextClass(
                      row.meanScore,
                      'grade',
                      thresholds
                    )}`}
                  >
                    {row.meanScore}
                  </td>
                  <td
                    className={`px-4 py-4 text-right font-mono-tabular font-medium ${getMetricTextClass(
                      row.meanAttendance,
                      'attendance',
                      thresholds
                    )}`}
                  >
                    {row.meanAttendance}%
                  </td>
                  <td
                    className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                      row.atRiskEnrollments > 0
                        ? 'text-[#DC2626]'
                        : 'text-[#16A34A] dark:text-[#3B6824]'
                    }`}
                  >
                    {row.atRiskEnrollments}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${getMetricBadgeBgClass(
                        row.meanScore,
                        'grade',
                        thresholds
                      )}`}
                    >
                      {getTierLabel(row.gradeTier, 'grade')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
