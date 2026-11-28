import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useAcademic } from '../../context/AcademicContext';
import {
  getAttendancePercentage,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  SWISS_EASE,
} from '../../utils/metrics';

export function LecturerAttendance() {
  const {
    currentUser,
    courses,
    enrollments,
    users,
    thresholds,
    activeSessionNumbers,
    currentRollCall,
    markRollCall,
    startNewSession,
  } = useAcademic();

  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    const owned = courses.filter((c) => c.lecturerId === currentUser.id);
    if (owned.length > 0) return owned;
    const deptMatches = courses.filter((c) => c.department === currentUser.department);
    return deptMatches.length > 0 ? deptMatches : courses;
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => lecturerCourses[0]?.id ?? courses[0]?.id ?? ''
  );

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? lecturerCourses[0],
    [courses, selectedCourseId, lecturerCourses]
  );

  const sessionNum = activeCourse ? activeSessionNumbers[activeCourse.id] ?? 17 : 17;
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const qrPayload = useMemo(() => {
    if (!activeCourse) return '';
    return `athena://checkin?courseId=${encodeURIComponent(activeCourse.id)}&session=${sessionNum}`;
  }, [activeCourse, sessionNum]);

  useEffect(() => {
    if (!qrOpen || !qrPayload) return;
    let active = true;
    void QRCode.toDataURL(qrPayload, {
      margin: 2,
      width: 260,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrOpen, qrPayload]);

  const roster = useMemo(() => {
    if (!activeCourse) return [];
    return enrollments
      .filter((e) => e.courseId === activeCourse.id)
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(pct, 'attendance', thresholds);
        const rollKey = `${activeCourse.id}::${sessionNum}::${e.id}`;
        const status = currentRollCall[rollKey] ?? null;
        return { enrollment: e, student, pct, tier, status };
      })
      .filter((r) => r.student !== undefined)
      .sort((a, b) => a.student!.name.localeCompare(b.student!.name));
  }, [activeCourse, enrollments, users, thresholds, sessionNum, currentRollCall]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Session Attendance Roll Call
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Toggle Present or Absent to dynamically update student attendance standing
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
            {lecturerCourses.map((c) => {
              const active = activeCourse?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCourseId(c.id)}
                  className={`rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                      : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {c.code}
                </button>
              );
            })}
          </div>

          {activeCourse && (
            <>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Session QR</span>
              </button>

              <button
                type="button"
                onClick={() => startNewSession(activeCourse.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Session</span>
              </button>
            </>
          )}
        </div>
      </div>

      {activeCourse && (
        <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex flex-col gap-2 border-b border-[#E5E5E5] px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626]">
            <div>
              <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                {activeCourse.code} · Session #{sessionNum}
              </span>
              <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {activeCourse.title}
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
              Marked: {roster.filter((r) => r.status !== null).length} / {roster.length}
            </span>
          </div>

          <div className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
            {roster.map(({ enrollment, student, pct, tier, status }) => (
              <div
                key={enrollment.id}
                className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {student!.name}
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                    {student!.academicId} · {enrollment.sessionsAttended} /{' '}
                    {enrollment.totalSessions} sessions attended
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right min-w-[96px]">
                    <span
                      className={`font-mono-tabular text-xl font-semibold ${getMetricTextClass(
                        pct,
                        'attendance',
                        thresholds
                      )}`}
                    >
                      {pct}%
                    </span>
                    <span
                      className={`block text-[11px] font-medium ${getMetricTextClass(
                        pct,
                        'attendance',
                        thresholds
                      )}`}
                    >
                      {getTierLabel(tier, 'attendance')}
                    </span>
                  </div>

                  {/* Interactive Present / Absent Toggle */}
                  <div className="inline-flex rounded-lg border border-[#E5E5E5] bg-white p-1 dark:border-[#262626] dark:bg-[#0A0A0A]">
                    <button
                      type="button"
                      onClick={() => markRollCall(activeCourse.id, enrollment.id, 'present')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        status === 'present'
                          ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                          : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                      }`}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => markRollCall(activeCourse.id, enrollment.id, 'absent')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        status === 'absent'
                          ? 'bg-[#DC2626] text-white'
                          : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                      }`}
                    >
                      Absent
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Projectable Session QR Modal */}
      <AnimatePresence>
        {qrOpen && activeCourse && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setQrOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-lg border border-[#E5E5E5] bg-white p-6 text-center dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4 text-left dark:border-[#262626]">
                <div>
                  <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                    {activeCourse.code} · Session #{sessionNum}
                  </span>
                  <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Lecture Check-In QR
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setQrOpen(false)}
                  aria-label="Close session QR"
                  className="rounded-lg p-1.5 text-[#737373] hover:bg-black/5 hover:text-[#0A0A0A] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 flex justify-center">
                <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 dark:border-[#262626]">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`Check-in QR code for ${activeCourse.code} Session ${sessionNum}`}
                      className="h-56 w-56"
                    />
                  ) : (
                    <div className="flex h-56 w-56 items-center justify-center text-xs text-[#737373]">
                      Generating QR...
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-4 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Students scan this code from Attendance → Scan Lecture QR
              </p>
              <div className="mt-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1.5 font-mono-tabular text-[11px] text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
                {activeCourse.code}:{sessionNum}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
