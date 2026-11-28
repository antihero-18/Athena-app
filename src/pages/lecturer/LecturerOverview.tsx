import React, { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
} from '../../utils/metrics';

export function LecturerOverview() {
  const { currentUser, courses, enrollments, users, thresholds, navigate } = useAcademic();

  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    const owned = courses.filter((c) => c.lecturerId === currentUser.id);
    if (owned.length > 0) return owned;
    const deptMatches = courses.filter((c) => c.department === currentUser.department);
    return deptMatches.length > 0 ? deptMatches : courses;
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');

  const scopedEnrollments = useMemo(() => {
    const allowedIds = new Set(
      selectedCourseId === 'all'
        ? lecturerCourses.map((c) => c.id)
        : [selectedCourseId]
    );

    return enrollments
      .filter((e) => allowedIds.has(e.courseId))
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const course = courses.find((c) => c.id === e.courseId);
        const avg = computeCourseAverage(e.scores);
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const isGradeRisk = avg < thresholds.passGrade;
        const isAttRisk = attPct < thresholds.passAttendance;
        return {
          enrollment: e,
          student,
          course,
          avg,
          attPct,
          isGradeRisk,
          isAttRisk,
          isAtRisk: isGradeRisk || isAttRisk,
        };
      })
      .filter((item) => item.student && item.course);
  }, [lecturerCourses, selectedCourseId, enrollments, users, courses, thresholds]);

  const classAverage = useMemo(() => {
    if (scopedEnrollments.length === 0) return 0;
    const total = scopedEnrollments.reduce((s, r) => s + r.avg, 0);
    return Math.round(total / scopedEnrollments.length);
  }, [scopedEnrollments]);

  const passRate = useMemo(() => {
    if (scopedEnrollments.length === 0) return 100;
    const passing = scopedEnrollments.filter((r) => r.avg >= thresholds.passGrade).length;
    return Math.round((passing / scopedEnrollments.length) * 100);
  }, [scopedEnrollments, thresholds.passGrade]);

  const atRiskList = useMemo(
    () =>
      scopedEnrollments
        .filter((r) => r.isAtRisk)
        .sort((a, b) => a.avg - b.avg),
    [scopedEnrollments]
  );

  const uniqueAtRiskStudents = useMemo(
    () => new Set(atRiskList.map((r) => r.student!.id)).size,
    [atRiskList]
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Faculty Overview
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            {currentUser?.name} · {currentUser?.academicId} · {lecturerCourses.length} assigned courses
          </p>
        </div>

        {/* Course Scope Switcher */}
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
          <button
            type="button"
            onClick={() => setSelectedCourseId('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedCourseId === 'all'
                ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
            }`}
          >
            All Courses
          </button>
          {lecturerCourses.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCourseId(c.id)}
              className={`rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedCourseId === c.id
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {c.code}
            </button>
          ))}
        </div>
      </div>

      {/* 3 KPI Stat Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Class Average Score
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getMetricBadgeBgClass(
                classAverage,
                'grade',
                thresholds
              )}`}
            >
              {getMetricTier(classAverage, 'grade', thresholds) === 'good'
                ? 'Above Target'
                : getMetricTier(classAverage, 'grade', thresholds) === 'average'
                ? 'Nominal'
                : 'Below Target'}
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${getMetricTextClass(
              classAverage,
              'grade',
              thresholds
            )}`}
          >
            {classAverage}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Across {scopedEnrollments.length} active enrollments
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Pass Rate
            </span>
            <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
              Threshold ≥{thresholds.passGrade}
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${
              passRate >= 80
                ? 'text-[#16A34A] dark:text-[#3B6824]'
                : passRate >= 65
                ? 'text-[#737373]'
                : 'text-[#DC2626]'
            }`}
          >
            {passRate}%
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            {scopedEnrollments.filter((r) => r.avg >= thresholds.passGrade).length} of{' '}
            {scopedEnrollments.length} passing
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Students At Risk
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                uniqueAtRiskStudents > 0
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-[#16A34A] dark:bg-[#254117] text-white'
              }`}
            >
              {uniqueAtRiskStudents > 0 ? 'Intervention Needed' : 'All Clear'}
            </span>
          </div>
          <div
            className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${
              uniqueAtRiskStudents > 0
                ? 'text-[#DC2626]'
                : 'text-[#16A34A] dark:text-[#3B6824]'
            }`}
          >
            {uniqueAtRiskStudents}
          </div>
          <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Grade &lt;{thresholds.passGrade} or attendance &lt;{thresholds.passAttendance}%
          </p>
        </div>
      </section>

      {/* At-Risk Alert List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              At-Risk Student Alerts
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/lecturer/gradebook')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0A0A0A] hover:underline dark:text-[#FAFAFA]"
          >
            <span>Open Gradebook</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          {atRiskList.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A3A3A3]">
              No students currently fall below grade ({thresholds.passGrade}) or attendance (
              {thresholds.passAttendance}%) thresholds.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              {atRiskList.map((item) => (
                <div
                  key={item.enrollment.id}
                  className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {item.course!.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.student!.academicId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.student!.email}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {item.student!.name}
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                        Grade Avg
                      </span>
                      <span
                        className={`font-mono-tabular text-lg font-semibold ${getMetricTextClass(
                          item.avg,
                          'grade',
                          thresholds
                        )}`}
                      >
                        {item.avg}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                        Attendance
                      </span>
                      <span
                        className={`font-mono-tabular text-lg font-semibold ${getMetricTextClass(
                          item.attPct,
                          'attendance',
                          thresholds
                        )}`}
                      >
                        {item.attPct}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/lecturer/gradebook')}
                      className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
                    >
                      Adjust Score
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
