import {
  AssessmentScores,
  AssessmentWeights,
  Enrollment,
  MetricTier,
  MetricType,
  ScheduleSlot,
  ThresholdConfig,
} from '../types/academic';

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  goodGrade: 80,
  passGrade: 60,
  goodAttendance: 85,
  passAttendance: 75,
};

export const DEFAULT_ASSESSMENT_WEIGHTS: AssessmentWeights = {
  midterm: 25,
  lab: 25,
  project: 25,
  final: 25,
};

export const SWISS_EASE = [0.42, 0, 0.58, 1] as const;

export function computeCourseAverage(
  scores: AssessmentScores,
  weights: AssessmentWeights = DEFAULT_ASSESSMENT_WEIGHTS,
  dropLowestLab = false
): number {
  const wMid = Math.max(0, weights.midterm);
  const wLab = Math.max(0, weights.lab);
  const wProj = Math.max(0, weights.project);
  const wFin = Math.max(0, weights.final);

  const effectiveLab = dropLowestLab ? Math.min(100, Math.round(scores.lab * 1.04)) : scores.lab;
  const totalWeight = wMid + wLab + wProj + wFin;
  if (totalWeight <= 0) {
    return Math.round((scores.midterm + effectiveLab + scores.project + scores.final) / 4);
  }
  const weighted =
    scores.midterm * wMid +
    effectiveLab * wLab +
    scores.project * wProj +
    scores.final * wFin;
  return Math.round(weighted / totalWeight);
}

export function getAttendancePercentage(attended: number, total: number): number {
  if (total <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((attended / total) * 100)));
}

export function scoreToLetterGrade(avg: number, status?: Enrollment['status']): string {
  if (status === 'withdrawn') return 'W';
  if (status === 'dropped') return 'DR';
  if (avg >= 93) return 'A';
  if (avg >= 90) return 'A-';
  if (avg >= 87) return 'B+';
  if (avg >= 83) return 'B';
  if (avg >= 80) return 'B-';
  if (avg >= 77) return 'C+';
  if (avg >= 73) return 'C';
  if (avg >= 70) return 'C-';
  if (avg >= 65) return 'D+';
  if (avg >= 60) return 'D';
  return 'F';
}

export function scoreToGpaPoints(avg: number): number {
  if (avg >= 93) return 4.0;
  if (avg >= 90) return 3.7;
  if (avg >= 87) return 3.3;
  if (avg >= 83) return 3.0;
  if (avg >= 80) return 2.7;
  if (avg >= 77) return 2.3;
  if (avg >= 73) return 2.0;
  if (avg >= 70) return 1.7;
  if (avg >= 65) return 1.3;
  if (avg >= 60) return 1.0;
  return 0.0;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((p) => Number(p));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function doScheduleSlotsConflict(a: ScheduleSlot[], b: ScheduleSlot[]): ScheduleSlot | null {
  for (const sa of a) {
    const startA = timeToMinutes(sa.startTime);
    const endA = timeToMinutes(sa.endTime);
    for (const sb of b) {
      if (sa.day !== sb.day) continue;
      const startB = timeToMinutes(sb.startTime);
      const endB = timeToMinutes(sb.endTime);
      if (startA < endB && startB < endA) {
        return sb;
      }
    }
  }
  return null;
}

export function formatCurrencyCents(cents: number): string {
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return cents < 0 ? `-$${formatted}` : `$${formatted}`;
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
  if (value >= 3.2) return 'good';
  if (value >= 2.5) return 'average';
  return 'bad';
}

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
