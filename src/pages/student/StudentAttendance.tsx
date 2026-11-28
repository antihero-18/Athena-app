import React, { useMemo } from 'react';
import { useAcademic } from '../../context/AcademicContext';
import {
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

export function StudentAttendance() {
  const { currentUser, courses, enrollments, users, thresholds } = useAcademic();

  const records = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(pct, 'attendance', thresholds);
        return { enrollment: e, course, lecturer, pct, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, thresholds]);

  const totalAttended = records.reduce((s, r) => s + r.enrollment.sessionsAttended, 0);
  const totalSessions = records.reduce((s, r) => s + r.enrollment.totalSessions, 0);
  const overallPct = getAttendancePercentage(totalAttended, totalSessions);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Attendance Record
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Course-by-course lecture presence · Live synced with faculty roll call
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2.5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">Aggregate: </span>
          <span
            className={`font-mono-tabular text-base font-semibold ${getMetricTextClass(
              overallPct,
              'attendance',
              thresholds
            )}`}
          >
            {overallPct}%
          </span>
          <span className="ml-2 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
            ({totalAttended}/{totalSessions})
          </span>
        </div>
      </div>

      {/* Course Breakdown List */}
      <div className="space-y-4">
        {records.map(({ enrollment, course, lecturer, pct, tier }) => {
          const barTipColor =
            tier === 'good'
              ? 'bg-[#16A34A] dark:bg-[#254117]'
              : tier === 'average'
              ? 'bg-[#737373]'
              : 'bg-[#DC2626]';

          return (
            <div
              key={enrollment.id}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course!.code}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{lecturer?.name}</span>
                  </div>
                  <h2 className="mt-1 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course!.title}
                  </h2>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div
                      className={`font-mono-tabular text-3xl font-semibold leading-none ${getMetricTextClass(
                        pct,
                        'attendance',
                        thresholds
                      )}`}
                    >
                      {pct}%
                    </div>
                    <p className="mt-1 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {enrollment.sessionsAttended} / {enrollment.totalSessions} sessions
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${getMetricBadgeBgClass(
                      pct,
                      'attendance',
                      thresholds
                    )}`}
                  >
                    {getTierLabel(tier, 'attendance')}
                  </span>
                </div>
              </div>

              {/* Minimalist monochrome bar tipped with semantic color */}
              <div className="mt-5">
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
                  <div
                    className="relative h-full rounded-full bg-[#0A0A0A] transition-all duration-300 dark:bg-[#FAFAFA]"
                    style={{ width: `${pct}%` }}
                  >
                    <span
                      className={`absolute right-0 top-0 bottom-0 w-3 rounded-r-full ${barTipColor}`}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
