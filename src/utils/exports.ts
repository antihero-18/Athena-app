import { Course, ThresholdConfig, User } from '../types/academic';
import { getMetricTier, getTierLabel } from './metrics';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface GradebookExportRow {
  student: User;
  midterm: number;
  lab: number;
  project: number;
  final: number;
  average: number;
  attendancePct: number;
}

export function exportCourseGradebookCsv(
  course: Course,
  rows: GradebookExportRow[],
  thresholds: ThresholdConfig
) {
  const headers = [
    'Course Code',
    'Student ID',
    'Student Name',
    'Email',
    'Midterm',
    'Lab',
    'Project',
    'Final',
    'Course Average',
    'Attendance %',
    'Standing',
  ];

  const lines = rows.map((row) => {
    const tier = getMetricTier(row.average, 'grade', thresholds);
    return [
      course.code,
      row.student.academicId,
      row.student.name,
      row.student.email,
      row.midterm,
      row.lab,
      row.project,
      row.final,
      row.average,
      `${row.attendancePct}%`,
      getTierLabel(tier, 'grade'),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csv = [headers.map(escapeCsvCell).join(','), ...lines].join('\n');
  const safeCode = course.code.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  triggerCsvDownload(`athena-${safeCode}-gradebook.csv`, csv);
}

export interface DepartmentExportRow {
  department: string;
  studentCount: number;
  courseCount: number;
  meanScore: number;
  meanAttendance: number;
  atRiskEnrollments: number;
}

export function exportDepartmentReportCsv(
  rows: DepartmentExportRow[],
  thresholds: ThresholdConfig
) {
  const headers = [
    'Department',
    'Active Students',
    'Active Courses',
    'Mean Score',
    'Attendance Rate %',
    'At-Risk Flags',
    'Standing',
  ];

  const lines = rows.map((r) => {
    const tier = getMetricTier(r.meanScore, 'grade', thresholds);
    return [
      r.department,
      r.studentCount,
      r.courseCount,
      r.meanScore,
      `${r.meanAttendance}%`,
      r.atRiskEnrollments,
      getTierLabel(tier, 'grade'),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csv = [headers.map(escapeCsvCell).join(','), ...lines].join('\n');
  triggerCsvDownload('athena-institution-report.csv', csv);
}
