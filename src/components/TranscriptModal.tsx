import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Printer, X } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  scoreToGpaPoints,
  SWISS_EASE,
} from '../utils/metrics';

interface TranscriptModalProps {
  open: boolean;
  onClose: () => void;
}

export function TranscriptModal({ open, onClose }: TranscriptModalProps) {
  const { currentUser, courses, enrollments, users, thresholds } = useAcademic();

  const transcriptRows = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const avg = computeCourseAverage(e.scores);
        const gpaPts = scoreToGpaPoints(avg);
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(avg, 'grade', thresholds);
        return { enrollment: e, course, lecturer, avg, gpaPts, attPct, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, thresholds]);

  const cumulativeGpa = useMemo(() => {
    if (transcriptRows.length === 0) return 0;
    let pts = 0;
    let creds = 0;
    for (const r of transcriptRows) {
      pts += r.gpaPts * r.course!.credits;
      creds += r.course!.credits;
    }
    return creds > 0 ? Number((pts / creds).toFixed(2)) : 0;
  }, [transcriptRows]);

  const termCredits = transcriptRows.reduce((s, r) => s + r.course!.credits, 0);

  if (!currentUser) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.42, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.42, ease: SWISS_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[#E5E5E5] bg-white p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]"
          >
            {/* Controls Header (hidden in print) */}
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4 print:hidden dark:border-[#262626]">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Official Academic Transcript
                </h2>
                <p className="text-xs text-[#737373]">
                  Interim Term Record · Fall Semester 2026
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close transcript"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] text-[#737373] hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#262626] dark:hover:border-[#FAFAFA] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Institutional Transcript Document */}
            <div className="mt-6 space-y-6">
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
                  <span className="block text-[11px] text-[#737373]">Term GPA</span>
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

              <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#0A0A0A]">
                <table className="w-full min-w-[560px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626]">
                      <th className="px-4 py-3">Course</th>
                      <th className="px-3 py-3 text-right">Credits</th>
                      <th className="px-3 py-3 text-right">Score</th>
                      <th className="px-3 py-3 text-right">Grade Pts</th>
                      <th className="px-3 py-3 text-right">Attendance</th>
                      <th className="px-4 py-3 text-right">Standing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                    {transcriptRows.map((row) => (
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
                        <td
                          className={`px-3 py-3 text-right font-mono-tabular font-semibold ${getMetricTextClass(
                            row.avg,
                            'grade',
                            thresholds
                          )}`}
                        >
                          {row.avg}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular">
                          {row.gpaPts.toFixed(2)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono-tabular ${getMetricTextClass(
                            row.attPct,
                            'attendance',
                            thresholds
                          )}`}
                        >
                          {row.attPct}%
                        </td>
                        <td
                          className={`px-4 py-3 text-right text-xs font-medium ${getMetricTextClass(
                            row.avg,
                            'grade',
                            thresholds
                          )}`}
                        >
                          {getTierLabel(row.tier, 'grade')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs text-[#737373]">
                <span>ATHENA Academic Registrar · Verified Electronic Record</span>
                <span className="font-mono-tabular">
                  Issued {new Date().toISOString().slice(0, 10)}
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
