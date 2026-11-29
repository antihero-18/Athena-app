import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToGpaPoints,
  scoreToLetterGrade,
} from '../utils/metrics';
import { downloadTranscriptPdf } from '../utils/pdfExport';
import { ModalDialog } from './ModalDialog';
import { SWISS_TAP_TRANSITION } from './SwissMotion';

interface TranscriptModalProps {
  open: boolean;
  onClose: () => void;
}

export function TranscriptModal({ open, onClose }: TranscriptModalProps) {
  const { currentUser, terms, courses, enrollments, holds, thresholds } = useAcademic();

  const transcriptRows = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter(
        (e) =>
          e.studentId === currentUser.id &&
          (e.status === 'enrolled' || e.status === 'completed' || e.status === 'withdrawn')
      )
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const term = terms.find((t) => t.id === (e.termId || course?.termId));
        const hasScores = e.hasScores !== false;
        const avg = hasScores ? computeCourseAverage(e.scores, course?.weights) : 0;
        const gpaPts =
          e.status === 'withdrawn' || !hasScores ? null : scoreToGpaPoints(avg);
        const letter =
          e.status === 'withdrawn'
            ? 'W'
            : hasScores
            ? e.letterGrade || scoreToLetterGrade(avg)
            : 'IP';
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(avg, 'grade', thresholds);
        return { enrollment: e, course, term, hasScores, avg, gpaPts, letter, attPct, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, terms, thresholds]);

  const groupedByTerm = useMemo(() => {
    const map = new Map<string, { termName: string; rows: typeof transcriptRows }>();
    for (const r of transcriptRows) {
      const tId = r.term?.id ?? r.enrollment.termId ?? 'term-2026-fa';
      const tName = r.term?.name ?? 'Fall Semester 2026';
      const existing = map.get(tId);
      if (existing) {
        existing.rows.push(r);
      } else {
        map.set(tId, { termName: tName, rows: [r] });
      }
    }
    return Array.from(map.values());
  }, [transcriptRows]);

  const cumulativeGpa = useMemo(() => {
    let pts = 0;
    let creds = 0;
    for (const r of transcriptRows) {
      if (r.gpaPts !== null) {
        pts += r.gpaPts * r.course!.credits;
        creds += r.course!.credits;
      }
    }
    return creds > 0 ? Number((pts / creds).toFixed(2)) : 0;
  }, [transcriptRows]);

  const termCredits = transcriptRows
    .filter((r) => r.enrollment.status === 'enrolled')
    .reduce((s, r) => s + r.course!.credits, 0);

  const blockingHold = useMemo(
    () =>
      currentUser
        ? holds.find((h) => h.studentId === currentUser.id && h.active && h.blocksTranscript)
        : undefined,
    [holds, currentUser]
  );

  if (!currentUser) return null;

  const handleDownloadPdf = () => {
    downloadTranscriptPdf({
      student: currentUser,
      terms,
      enrollments: transcriptRows.map((r) => r.enrollment),
      courses,
      thresholds,
      cumulativeGpa,
      earnedCredits: currentUser.creditsCompleted ?? 64,
    });
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Official Academic Transcript"
      subtitle="Multi-Term Cumulative Record · ATHENA SIS"
      maxWidthClass="max-w-3xl"
      headerActions={
        !blockingHold && (
          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={handleDownloadPdf}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download PDF</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => window.print()}
              aria-label="Print transcript"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] px-3 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Print</span>
            </motion.button>
          </div>
        )
      }
    >
      {blockingHold && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Official Transcript Export Restricted: {blockingHold.title}</p>
            <p className="mt-1 text-[#737373] dark:text-[#A3A3A3]">
              {blockingHold.reason} Visit Billing &amp; Holds to clear this block before exporting certified documents.
            </p>
          </div>
        </div>
      )}

      {/* Institutional Header Summary */}
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 sm:grid-cols-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
        <div>
          <span className="block text-[11px] text-[#737373]">Student Name</span>
          <span className="mt-0.5 block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            {currentUser.name}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-[#737373]">Institutional ID</span>
          <span className="mt-0.5 block font-mono-tabular text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            {currentUser.academicId}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-[#737373]">Credits (Earned / Term)</span>
          <span className="mt-0.5 block font-mono-tabular text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            {currentUser.creditsCompleted ?? 64} / +{termCredits}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-[#737373]">Cumulative GPA</span>
          <span
            className={`mt-0.5 block font-mono-tabular text-lg font-semibold ${getMetricTextClass(
              cumulativeGpa,
              'gpa',
              thresholds
            )}`}
          >
            {cumulativeGpa.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Term-Grouped Records */}
      <div className="mt-6 space-y-6">
        {groupedByTerm.map((group) => (
          <div key={group.termName} className="space-y-2">
            <h3 className="font-display text-xs font-semibold tracking-wide text-[#737373] uppercase dark:text-[#A3A3A3]">
              {group.termName}
            </h3>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] sm:block dark:border-[#262626] dark:bg-[#0A0A0A]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626]">
                    <th className="px-4 py-3">Course</th>
                    <th className="px-3 py-3 text-right">Credits</th>
                    <th className="px-3 py-3 text-right">Letter</th>
                    <th className="px-3 py-3 text-right">Score</th>
                    <th className="px-3 py-3 text-right">GPA Pts</th>
                    <th className="px-4 py-3 text-right">Standing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                  {group.rows.map((row) => (
                    <tr key={row.enrollment.id}>
                      <td className="px-4 py-3">
                        <div className="font-mono-tabular text-xs font-medium text-[#737373]">
                          {row.course!.code}
                        </div>
                        <div className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {row.course!.title}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular">
                        {row.course!.credits}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular font-semibold">
                        {row.letter}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono-tabular font-semibold ${
                          row.hasScores
                            ? getMetricTextClass(row.avg, 'grade', thresholds)
                            : 'text-[#737373]'
                        }`}
                      >
                        {row.hasScores && row.enrollment.status !== 'withdrawn' ? row.avg : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular">
                        {row.gpaPts !== null ? row.gpaPts.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right text-xs font-medium ${
                          row.hasScores
                            ? getMetricTextClass(row.avg, 'grade', thresholds)
                            : 'text-[#737373]'
                        }`}
                      >
                        {row.enrollment.status === 'withdrawn'
                          ? 'Withdrawn'
                          : row.hasScores
                          ? getTierLabel(row.tier, 'grade')
                          : 'In Progress'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (< 640px) */}
            <div className="space-y-2 sm:hidden">
              {group.rows.map((row) => (
                <div
                  key={row.enrollment.id}
                  className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono-tabular text-[11px] text-[#737373]">
                        {row.course!.code} · {row.course!.credits} cr
                      </span>
                      <div className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {row.course!.title}
                      </div>
                    </div>
                    <span className="font-mono-tabular text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {row.letter}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-[#737373]">
                    <span>Score: {row.hasScores ? `${row.avg}%` : 'In Progress'}</span>
                    <span>GPA: {row.gpaPts !== null ? row.gpaPts.toFixed(2) : '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-[#E5E5E5] pt-4 text-xs text-[#737373] dark:border-[#262626]">
        <span>ATHENA Academic Registrar · Verified Electronic Record</span>
        <span className="font-mono-tabular">Issued {new Date().toISOString().slice(0, 10)}</span>
      </div>
    </ModalDialog>
  );
}
