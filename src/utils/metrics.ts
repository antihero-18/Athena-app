import { AssessmentScores, MetricTier, MetricType, ThresholdConfig } from '../types/academic';

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  goodGrade: 80,
  passGrade: 60,
  goodAttendance: 85,
  passAttendance: 75,
};

export const SWISS_EASE = [0.42, 0, 0.58, 1] as const;

export function computeCourseAverage(scores: AssessmentScores): number {
  const raw = (scores.midterm + scores.lab + scores.project + scores.final) / 4;
  return Math.round(raw);
}

export function getAttendancePercentage(attended: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((attended / total) * 100);
}

export function scoreToGpaPoints(avg: number): number {
  if (avg >= 93) return 4.0;
  if (avg >= 90) return 3.85;
  if (avg >= 85) return 3.65;
  if (avg >= 80) return 3.35;
  if (avg >= 75) return 3.0;
  if (avg >= 70) return 2.7;
  if (avg >= 65) return 2.4;
  if (avg >= 60) return 2.0;
  if (avg >= 50) return 1.4;
  return 0.8;
}

export function getMetricTier(
  value: number,
  type: MetricType,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): MetricTier {
  if (type === 'grade') {
    if (value >= thresholds.goodGrade) return 'good';
    if (value >= thresholds.passGrade) return 'average';
    return 'bad';
  }
  if (type === 'attendance') {
    if (value >= thresholds.goodAttendance) return 'good';
    if (value >= thresholds.passAttendance) return 'average';
    return 'bad';
  }
  // GPA 0.0 - 4.0 scale
  if (value >= 3.2) return 'good';
  if (value >= 2.5) return 'average';
  return 'bad';
}

/**
 * Returns strict semantic hex color based on value, metric type, thresholds, and theme mode.
 * Light Mode Good: #16A34A (crisp Emerald Green)
 * Dark Mode Good (thin text): #3B6824 (luminance-adjusted forest green for legibility on #0A0A0A)
 * Dark Mode Good (solid fill): #254117 (when surface === 'fill')
 * Average: #737373
 * Bad: #DC2626
 */
export function getMetricColor(
  value: number,
  type: MetricType,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
  isDark = false,
  surface: 'text' | 'fill' = 'text'
): string {
  const tier = getMetricTier(value, type, thresholds);
  if (tier === 'good') {
    if (!isDark) return '#16A34A';
    return surface === 'fill' ? '#254117' : '#3B6824';
  }
  if (tier === 'average') return '#737373';
  return '#DC2626';
}

export function getTierLabel(tier: MetricTier, type: MetricType): string {
  if (type === 'attendance') {
    if (tier === 'good') return 'Good Standing';
    if (tier === 'average') return 'Monitor';
    return 'Low Attendance';
  }
  if (tier === 'good') return 'Above Average';
  if (tier === 'average') return 'Average';
  return 'Below Average';
}

/**
 * Tailwind text color class matching the exact semantic palette:
 * Good: #16A34A (light) / #3B6824 (dark)
 * Average: #737373
 * Bad: #DC2626
 */
export function getMetricTextClass(
  value: number,
  type: MetricType,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): string {
  const tier = getMetricTier(value, type, thresholds);
  if (tier === 'good') return 'text-[#16A34A] dark:text-[#3B6824]';
  if (tier === 'average') return 'text-[#737373]';
  return 'text-[#DC2626]';
}

/**
 * Tailwind solid badge/pill background class:
 * Good: #16A34A (light) / #254117 (dark) with #FFFFFF text
 * Average: #737373 with #FFFFFF text
 * Bad: #DC2626 with #FFFFFF text
 */
export function getMetricBadgeBgClass(
  value: number,
  type: MetricType,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): string {
  const tier = getMetricTier(value, type, thresholds);
  if (tier === 'good') return 'bg-[#16A34A] dark:bg-[#254117] text-white';
  if (tier === 'average') return 'bg-[#737373] text-white';
  return 'bg-[#DC2626] text-white';
}
