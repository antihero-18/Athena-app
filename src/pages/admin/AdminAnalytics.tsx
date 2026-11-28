import React, { useMemo, useState } from 'react';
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
  const { enrollments, courses, thresholds, darkMode } = useAcademic();
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);

  const allAverages = useMemo(
    () => enrollments.map((e) => computeCourseAverage(e.scores)),
    [enrollments]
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
      const deptEnrs = enrollments.filter((e) => ids.has(e.courseId));
      const meanGrade =
        deptEnrs.length > 0
          ? Math.round(
              deptEnrs.reduce((s, e) => s + computeCourseAverage(e.scores), 0) /
                deptEnrs.length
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
  }, [courses, enrollments, thresholds, darkMode]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Institutional Analytics
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Grade distribution and departmental parity across {enrollments.length} course enrollments
        </p>
      </div>

      {/* Tier Summary Strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Above Average (≥{thresholds.goodGrade})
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
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Average ({thresholds.passGrade}–{thresholds.goodGrade - 1})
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
        </div>

        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
              Needs Attention (&lt;{thresholds.passGrade})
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
        </div>
      </section>

      {/* Custom SVG Charts Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Chart 1: Grade Distribution SVG Bar Chart */}
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
            {/* Horizontal grid lines */}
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
        </div>

        {/* Chart 2: Department Mean Grade & Attendance Comparison SVG */}
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Department Mean vs. Attendance
              </h2>
              <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Mean Score (semantic bar) & Attendance % (monochrome bar)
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
                  {/* Grade Bar (Semantic) */}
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

                  {/* Attendance Bar (Strict Monochrome #0A0A0A / #FAFAFA) */}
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
        </div>
      </section>
    </div>
  );
}
