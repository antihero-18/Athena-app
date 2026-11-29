import { AcademicTerm, Course, Enrollment, ThresholdConfig, User } from '../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  scoreToGpaPoints,
  scoreToLetterGrade,
} from './metrics';

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a clean single-page PDF 1.4 transcript binary in browser/WebView memory
 * without requiring external PDF packages or window.print() dialogs.
 */
export function downloadTranscriptPdf(params: {
  student: User;
  terms: AcademicTerm[];
  enrollments: Enrollment[];
  courses: Course[];
  thresholds: ThresholdConfig;
  cumulativeGpa: number;
  earnedCredits: number;
}) {
  const { student, terms, enrollments, courses, cumulativeGpa, earnedCredits } = params;

  const lines: string[] = [];
  const pushLine = (text: string, x: number, y: number, size = 10, bold = false) => {
    const font = bold ? '/F2' : '/F1';
    lines.push(`BT ${font} ${size} Tf ${x} ${y} Td (${escapePdfText(text)}) Tj ET`);
  };

  // Header
  pushLine('ATHENA ACADEMIC INSTITUTIONAL PORTAL', 48, 748, 13, true);
  pushLine('OFFICIAL ACADEMIC TRANSCRIPT RECORD', 48, 730, 10, false);
  lines.push('0.8 w 48 720 m 564 720 l S');

  pushLine(`Student: ${student.name}`, 48, 700, 10, true);
  pushLine(`Academic ID: ${student.academicId}`, 340, 700, 10, false);
  pushLine(`Department: ${student.department}`, 48, 684, 10, false);
  pushLine(`Email: ${student.email}`, 340, 684, 10, false);
  pushLine(`Cumulative GPA: ${cumulativeGpa.toFixed(2)}`, 48, 668, 10, true);
  pushLine(`Earned Credits: ${earnedCredits} / 120`, 340, 668, 10, false);
  lines.push('0.4 w 48 656 m 564 656 l S');

  let y = 636;
  const termIds = Array.from(
    new Set(enrollments.map((e) => e.termId || 'term-2026-fa'))
  );

  for (const tId of termIds) {
    if (y < 90) break;
    const termObj = terms.find((t) => t.id === tId);
    const termLabel = termObj ? `${termObj.name} (${termObj.code})` : 'Fall Semester 2026';
    pushLine(termLabel.toUpperCase(), 48, y, 9, true);
    y -= 16;

    pushLine('CODE', 48, y, 8, true);
    pushLine('COURSE TITLE', 112, y, 8, true);
    pushLine('CR', 350, y, 8, true);
    pushLine('SCORE', 385, y, 8, true);
    pushLine('GRADE', 432, y, 8, true);
    pushLine('ATT%', 476, y, 8, true);
    pushLine('STATUS', 515, y, 8, true);
    y -= 6;
    lines.push(`0.3 w 48 ${y} m 564 ${y} l S`);
    y -= 14;

    const termRows = enrollments.filter((e) => (e.termId || 'term-2026-fa') === tId);
    for (const enr of termRows) {
      if (y < 76) break;
      const course = courses.find((c) => c.id === enr.courseId);
      if (!course) continue;
      const avg = computeCourseAverage(enr.scores, course.weights, course.dropLowestLab);
      const letter = enr.letterGrade || scoreToLetterGrade(avg, enr.status);
      const attPct = getAttendancePercentage(enr.sessionsAttended, enr.totalSessions);
      const titleTrunc = course.title.length > 38 ? `${course.title.slice(0, 35)}...` : course.title;

      pushLine(course.code, 48, y, 9, false);
      pushLine(titleTrunc, 112, y, 9, false);
      pushLine(String(course.credits), 352, y, 9, false);
      pushLine(enr.status === 'dropped' || enr.status === 'withdrawn' ? '--' : String(avg), 390, y, 9, false);
      pushLine(`${letter} (${scoreToGpaPoints(avg).toFixed(1)})`, 432, y, 9, true);
      pushLine(`${attPct}%`, 478, y, 9, false);
      pushLine(enr.status.toUpperCase(), 515, y, 8, false);
      y -= 15;
    }
    y -= 10;
  }

  lines.push('0.4 w 48 64 m 564 64 l S');
  pushLine(
    `Issued ${new Date().toISOString().slice(0, 10)} · ATHENA Academic Office of the Registrar · Verified Electronic Transcript`,
    48,
    48,
    8,
    false
  );

  const streamContent = lines.join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj',
    `6 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute(
    'download',
    `athena-transcript-${student.academicId.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.pdf`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
