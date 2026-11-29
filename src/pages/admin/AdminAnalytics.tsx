import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus } from 'lucide-react';
import { SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { Department } from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricColor,
  getMetricTier,
} from '../../utils/metrics';

interface Bucket {
  label: string;
  min: number;
  max: number;
}

const GRADE_BUCKETS: Bucket[] = [
  { label: '0–49', min: 0, max: 49 },
  { label: '50–59', min: 50, max: 59 },
  { label: '60–69', min: 60, max: 69 },
  { label: '70–79', min: 70, max: 79 },
  { label: '80–89', min: 80, max: 89 },
  { label: '90–100', min: 90, max: 100 },
];

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

export function AdminAnalytics() {
  const { enrollments, courses, users, thresholds, darkMode } = useAcademic();
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);

  const activeEnrollments = useMemo(
    () =>
      enrollments.filter((e) => e.status === 'enrolled' || e.status === 'completed'),
    [enrollments]
  );

  const funnelStats = useMemo(() => {
    const enrolled = enrollments.filter((e) => e.status === 'enrolled').length;
    const waitlisted = enrollments.filter((e) => e.status === 'waitlisted').length;
    const completed = enrollments.filter((e) => e.status === 'completed').length;
    const droppedOrWithdrawn = enrollments.filter(
      (e) => e.status === 'dropped' || e.status === 'withdrawn'
    ).length;
    return { enrolled, waitlisted, completed, droppedOrWithdrawn };
  }, [enrollments]);

  const allAverages = useMemo(
    () =>
      activeEnrollments.map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        return computeCourseAverage(e.scores, course?.weights, course?.dropLowestLab);
      }),
    [activeEnrollments, courses]
  );

  const bucketData = useMemo(() => {
    return GRADE_BUCKETS.map((b) => {
      const count = allAverages.filter((v) => v >= b.min && v <= b.max).length;
      const midpoint = Math.round((b.min + b.max) / 2);
      const tier = getMetricTier(midpoint, 'grade', thresholds);
      const fill = getMetricColor(midpoint, 'grade', thresholds, darkMode, 'fill');
      return { ...b, count, fill, tier };
    });
  }, [allAverages, thresholds, darkMode]);

  const maxBucketCount = useMemo(
    () => Math.max(1, ...bucketData.map((b) => b.count)),
    [bucketData]
  );

  const tierSummary = useMemo(() => {
    const total = Math.max(1, allAverages.length);
    const good = allAverages.filter((v) => v >= thresholds.goodGrade).length;
    const avg = allAverages.filter(
      (v) => v >= thresholds.passGrade && v < thresholds.goodGrade
    ).length;
    const bad = allAverages.filter((v) => v < thresholds.passGrade).length;
    return {
      good,
      avg,
      bad,
      goodPct: Math.round((good / total) * 100),
      avgPct: Math.round((avg / total) * 100),
      badPct: Math.round((bad / total) * 100),
    };
  }, [allAverages, thresholds]);

  const departmentStats = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const ids = new Set(courses.filter((c) => c.department === dept).map((c) => c.id));
      const deptEnrs = activeEnrollments.filter((e) => ids.has(e.courseId));
      const meanGrade =
        deptEnrs.length > 0
          ? Math.round(
              deptEnrs.reduce((s, e) => {
                const c = courses.find((cr) => cr.id === e.courseId);
                return s + computeCourseAverage(e.scores, c?.weights, c?.dropLowestLab);
              }, 0) / deptEnrs.length
            )
          : 0;
      const meanAtt =
        deptEnrs.length > 0
          ? Math.round(
              deptEnrs.reduce(
                (s, e) => s + getAttendancePercentage(e.sessionsAttended, e.totalSessions),
                0
              ) / deptEnrs.length
            )
          : 0;
      return {
        department: dept,
        short: dept === 'Computer Science' ? 'Comp Sci' : dept,
        meanGrade,
        meanAtt,
        gradeColor: getMetricColor(meanGrade, 'grade', thresholds, darkMode),
      };
    });
  }, [courses, activeEnrollments, thresholds, darkMode]);

  const chronicAbsenteeism = useMemo(() => {
    return activeEnrollments
      .map((e) => {
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const student = users.find((u) => u.id === e.studentId);
        const course = courses.find((c) => c.id === e.courseId);
        return { enrollment: e, pct, student, course };
      })
      .filter((r) => r.pct < thresholds.passAttendance && r.student && r.course)
      .sort((a, b) => a.pct - b.pct);
  }, [activeEnrollments, users, courses, thresholds.passAttendance]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Institutional Analytics
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Enrollment funnel, grade distribution, departmental parity, and chronic absenteeism across{' '}
          {activeEnrollments.length} academic records
        </p>
      </div>

      {/* Enrollment Funnel Strip */}
      <SwissGrid className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Active Enrolled</span>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            {funnelStats.enrolled}
          </div>
        </SwissItem>
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Waitlisted Queue</span>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            {funnelStats.waitlisted}
          </div>
        </SwissItem>
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Completed Terms</span>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-[#16A34A] dark:text-[#3B6824]">
            {funnelStats.completed}
          </div>
        </SwissItem>
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]">
          <span className="text-xs font-medium text-[#737373]">Dropped / Withdrawn</span>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-[#737373]">
            {funnelStats.droppedOrWithdrawn}
          </div>
        </SwissItem>
      </SwissGrid>

      {/* Tier Summary Strip with Non-Color Status Icons */}
      <SwissGrid className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#3B6824]" />
              <span>Above Average (≥{thresholds.goodGrade})</span>
            </span>
            <span className="rounded-full bg-[#16A34A] dark:bg-[#254117] px-2.5 py-0.5 font-mono-tabular text-[11px] font-medium text-white">
              {tierSummary.goodPct}%
            </span>
          </div>
          <div className="mt-3 font-mono-tabular text-3xl font-semibold text-[#16A34A] dark:text-[#3B6824]">
            {tierSummary.good}
          </div>
          <p className="mt-1 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Enrollments meeting honors standard
          </p>
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              <Minus className="h-3.5 w-3.5 text-[#737373]" />
              <span>
                Average ({thresholds.passGrade}–{thresholds.goodGrade - 1})
              </span>
            </span>
            <span className="rounded-full bg-[#737373] px-2.5 py-0.5 font-mono-tabular text-[11px] font-medium text-white">
              {tierSummary.avgPct}%
            </span>
          </div>
          <div className="mt-3 font-mono-tabular text-3xl font-semibold text-[#737373]">
            {tierSummary.avg}
          </div>
          <p className="mt-1 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Enrollments in nominal passing range
          </p>
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
              <span>Needs Attention (&lt;{thresholds.passGrade})</span>
            </span>
            <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 font-mono-tabular text-[11px] font-medium text-white">
              {tierSummary.badPct}%
            </span>
          </div>
          <div className="mt-3 font-mono-tabular text-3xl font-semibold text-[#DC2626]">
            {tierSummary.bad}
          </div>
          <p className="mt-1 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Enrollments below passing threshold
          </p>
        </SwissItem>
      </SwissGrid>

      {/* Custom SVG Charts Grid */}
      <SwissGrid className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Chart 1: Grade Distribution SVG Bar Chart */}
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Grade Distribution Histogram
              </h2>
              <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Enrollment count per 10-point interval
              </p>
            </div>
            {hoveredBucket && (
              <span className="font-mono-tabular text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                {hoveredBucket}
              </span>
            )}
          </div>

          <svg
            viewBox="0 0 540 240"
            className="w-full overflow-visible"
            role="img"
            aria-label="Institution Grade Distribution Bar Chart"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
              const y = 190 - ratio * 155;
              return (
                <g key={idx}>
                  <line
                    x1={32}
                    y1={y}
                    x2={520}
                    y2={y}
                    stroke={darkMode ? '#262626' : '#E5E5E5'}
                    strokeWidth={1}
                  />
                  <text
                    x={22}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#737373] font-mono text-[10px]"
                  >
                    {Math.round(ratio * maxBucketCount)}
                  </text>
                </g>
              );
            })}

            {bucketData.map((b, i) => {
              const barWidth = 52;
              const gap = 26;
              const x = 48 + i * (barWidth + gap);
              const barHeight = Math.max(4, (b.count / maxBucketCount) * 155);
              const y = 190 - barHeight;

              return (
                <g
                  key={b.label}
                  onMouseEnter={() => setHoveredBucket(`${b.label}: ${b.count} enrollments`)}
                  onMouseLeave={() => setHoveredBucket(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    rx={2}
                    fill={b.fill}
                    className="transition-all duration-300 hover:opacity-85"
                  />
                  <text
                    x={x + barWidth / 2}
                    y={y - 8}
                    textAnchor="middle"
                    className="fill-[#0A0A0A] font-mono text-[11px] font-semibold dark:fill-[#FAFAFA]"
                  >
                    {b.count}
                  </text>
                  <text
                    x={x + barWidth / 2}
                    y={214}
                    textAnchor="middle"
                    className="fill-[#737373] font-mono text-[11px]"
                  >
                    {b.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </SwissItem>

        {/* Chart 2: Department Mean Grade & Attendance Comparison SVG */}
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Department Mean vs. Attendance
              </h2>
              <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Left Bar: Mean Score · Right Bar: Attendance %
              </p>
            </div>
          </div>

          <svg
            viewBox="0 0 540 240"
            className="w-full overflow-visible"
            role="img"
            aria-label="Department Mean Grade and Attendance Comparison Chart"
          >
            {[0, 25, 50, 75, 100].map((tick) => {
              const y = 190 - (tick / 100) * 155;
              return (
                <g key={tick}>
                  <line
                    x1={36}
                    y1={y}
                    x2={520}
                    y2={y}
                    stroke={darkMode ? '#262626' : '#E5E5E5'}
                    strokeWidth={1}
                  />
                  <text
                    x={28}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#737373] font-mono text-[10px]"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {departmentStats.map((d, idx) => {
              const groupX = 64 + idx * 114;
              const gradeH = (d.meanGrade / 100) * 155;
              const attH = (d.meanAtt / 100) * 155;

              return (
                <g key={d.department}>
                  <rect
                    x={groupX}
                    y={190 - gradeH}
                    width={30}
                    height={gradeH}
                    rx={2}
                    fill={getMetricColor(d.meanGrade, 'grade', thresholds, darkMode, 'fill')}
                    className="transition-all duration-300"
                  />
                  <text
                    x={groupX + 15}
                    y={190 - gradeH - 7}
                    textAnchor="middle"
                    className="fill-[#0A0A0A] font-mono text-[10px] font-semibold dark:fill-[#FAFAFA]"
                  >
                    {d.meanGrade}
                  </text>

                  <rect
                    x={groupX + 36}
                    y={190 - attH}
                    width={30}
                    height={attH}
                    rx={2}
                    fill={darkMode ? '#FAFAFA' : '#0A0A0A'}
                    className="transition-all duration-300"
                  />
                  <text
                    x={groupX + 51}
                    y={190 - attH - 7}
                    textAnchor="middle"
                    className="fill-[#737373] font-mono text-[10px] font-medium"
                  >
                    {d.meanAtt}%
                  </text>

                  <text
                    x={groupX + 33}
                    y={214}
                    textAnchor="middle"
                    className="fill-[#737373] font-sans text-[11px] font-medium"
                  >
                    {d.short}
                  </text>
                </g>
              );
            })}
          </svg>
        </SwissItem>
      </SwissGrid>

      {/* Chronic Absenteeism Watchlist */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Chronic Absenteeism Watchlist (&lt;{thresholds.passAttendance}%)
            </h2>
          </div>
          <span className="font-mono-tabular text-xs text-[#737373]">
            {chronicAbsenteeism.length} flagged enrollment
            {chronicAbsenteeism.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          {chronicAbsenteeism.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#737373]">
              No active enrollments currently fall below the {thresholds.passAttendance}% attendance floor.
            </div>
          ) : (
            <SwissGrid className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              {chronicAbsenteeism.map((item) => (
                <SwissItem
                  key={item.enrollment.id}
                  className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-mono-tabular text-xs text-[#737373]">
                      {item.course!.code} · {item.student!.academicId} · {item.student!.department}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {item.student!.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs text-[#737373]">
                      {item.enrollment.sessionsAttended}/{item.enrollment.totalSessions} sessions
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-white">
                      <AlertTriangle className="h-3 w-3" />
                      {item.pct}%
                    </span>
                  </div>
                </SwissItem>
              ))}
            </SwissGrid>
          )}
        </div>
      </section>
    </div>
  );
}
