import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCheck, CheckCircle2, Clock, Plus, QrCode, XCircle } from 'lucide-react';
import QRCode from 'qrcode';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { RollCallStatus, useAcademic } from '../../context/AcademicContext';
import { triggerHaptic } from '../../utils/haptics';
import {
  getAttendancePercentage,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

const STATUS_OPTIONS: { value: RollCallStatus; label: string; activeClass: string }[] = [
  {
    value: 'present',
    label: 'Present',
    activeClass: 'bg-[#16A34A] dark:bg-[#254117] text-white',
  },
  {
    value: 'late',
    label: 'Late',
    activeClass: 'bg-[#0A0A0A] dark:bg-[#FAFAFA] text-white dark:text-[#0A0A0A]',
  },
  {
    value: 'excused',
    label: 'Excused',
    activeClass: 'bg-[#737373] text-white',
  },
  {
    value: 'absent',
    label: 'Absent',
    activeClass: 'bg-[#DC2626] text-white',
  },
];

export function LecturerAttendance() {
  const {
    currentUser,
    courses,
    enrollments,
    excusedRequests,
    attendanceSessions,
    users,
    thresholds,
    activeSessionNumbers,
    currentRollCall,
    markRollCall,
    markAllPresent,
    startNewSession,
    reviewExcusedRequest,
  } = useAcademic();

  // Strict RBAC scoping
  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => c.lecturerId === currentUser.id);
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => lecturerCourses[0]?.id ?? ''
  );

  const activeCourse = useMemo(
    () =>
      lecturerCourses.find((c) => c.id === selectedCourseId) ?? lecturerCourses[0] ?? null,
    [lecturerCourses, selectedCourseId]
  );

  const sessionNum = activeCourse ? activeSessionNumbers[activeCourse.id] ?? 17 : 17;
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [signedQrByCourse, setSignedQrByCourse] = useState<
    Record<string, { payload: string; expiresAt: string }>
  >({});
  const [countdownLabel, setCountdownLabel] = useState<string>('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});

  const activeSession = useMemo(() => {
    if (!activeCourse) return null;
    return (
      attendanceSessions.find(
        (s) => s.courseId === activeCourse.id && s.status === 'open'
      ) ?? null
    );
  }, [activeCourse, attendanceSessions]);

  const qrPayload = useMemo(() => {
    if (!activeCourse) return '';
    const signed = signedQrByCourse[activeCourse.id];
    if (signed?.payload) return signed.payload;
    if (activeSession) {
      return JSON.stringify({
        type: 'athena-attendance-v2',
        sessionId: activeSession.id,
        courseId: activeCourse.id,
        courseCode: activeCourse.code,
        session: activeSession.sessionNumber,
        nonce: activeSession.tokenNonce,
        expiresAt: new Date(activeSession.expiresAt).getTime(),
      });
    }
    return `athena://checkin?courseId=${encodeURIComponent(activeCourse.id)}&session=${sessionNum}`;
  }, [activeCourse, activeSession, sessionNum, signedQrByCourse]);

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

  // Live expiry countdown for open session QR
  useEffect(() => {
    if (!qrOpen || !activeCourse) {
      setCountdownLabel('');
      return;
    }
    const expIso =
      signedQrByCourse[activeCourse.id]?.expiresAt ?? activeSession?.expiresAt;
    if (!expIso) {
      setCountdownLabel('Static Session Code');
      return;
    }
    const updateTimer = () => {
      const diffSec = Math.max(0, Math.floor((new Date(expIso).getTime() - Date.now()) / 1000));
      if (diffSec <= 0) {
        setCountdownLabel('Expired — click New Session to rotate QR');
      } else {
        const mins = Math.floor(diffSec / 60);
        const secs = diffSec % 60;
        setCountdownLabel(`Expires in ${mins}:${secs.toString().padStart(2, '0')}`);
      }
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [qrOpen, activeCourse, activeSession, signedQrByCourse]);

  const roster = useMemo(() => {
    if (!activeCourse) return [];
    return enrollments
      .filter((e) => e.courseId === activeCourse.id && e.status === 'enrolled')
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

  const pendingExcused = useMemo(() => {
    if (!activeCourse) return [];
    return excusedRequests
      .filter((r) => r.courseId === activeCourse.id && r.status === 'pending')
      .map((r) => ({
        request: r,
        student: users.find((u) => u.id === r.studentId),
      }));
  }, [activeCourse, excusedRequests, users]);

  const handleStartNewSession = async () => {
    if (!activeCourse) return;
    triggerHaptic('medium');
    const { session, encodedQr } = await startNewSession(activeCourse.id);
    setSignedQrByCourse((prev) => ({
      ...prev,
      [activeCourse.id]: { payload: encodedQr, expiresAt: session.expiresAt },
    }));
    setQrOpen(true);
    triggerHaptic('success');
    setBanner({
      type: 'ok',
      text: `Started Session #${session.sessionNumber} with a 3-minute rotating QR check-in code.`,
    });
  };

  const handleMarkAllPresent = async () => {
    if (!activeCourse) return;
    const res = await markAllPresent(activeCourse.id);
    setBanner({
      type: res.ok ? 'ok' : 'error',
      text: res.ok ? res.message ?? 'Marked all present.' : res.error ?? 'Failed.',
    });
  };

  const handleExcusedDecision = async (requestId: string, decision: 'approved' | 'denied') => {
    const note = reviewerNotes[requestId] ?? '';
    const res = await reviewExcusedRequest(requestId, decision, note);
    setBanner({
      type: res.ok ? 'ok' : 'error',
      text: res.ok ? res.message ?? 'Excused request updated.' : res.error ?? 'Update failed.',
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Session Attendance & Roll Call
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Launch rotating QR check-ins, capture 4-state attendance, and adjudicate excused requests
          </p>
        </div>

        {lecturerCourses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
              {lecturerCourses.map((c) => {
                const active = activeCourse?.id === c.id;
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedCourseId(c.id);
                    }}
                    className={`min-h-[32px] rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                        : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    {c.code}
                  </motion.button>
                );
              })}
            </div>

            {activeCourse && (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => void handleMarkAllPresent()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark All Present</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => {
                    triggerHaptic('heavy');
                    setQrOpen(true);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Session QR</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => void handleStartNewSession()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Session</span>
                </motion.button>
              </>
            )}
          </div>
        )}
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            banner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          {banner.text}
        </div>
      )}

      {lecturerCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            No Attendance Sections Assigned
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#737373] dark:text-[#A3A3A3]">
            Courses assigned to your faculty record will appear here for roll call and QR check-in.
          </p>
        </div>
      ) : (
        activeCourse && (
          <>
            {/* Pending Excused Absence Requests */}
            {pendingExcused.length > 0 && (
              <section className="space-y-3 rounded-lg border border-[#0A0A0A] bg-[#FAFAFA] p-5 dark:border-[#FAFAFA] dark:bg-[#141414]">
                <h2 className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Pending Excused Absence Requests ({pendingExcused.length})
                </h2>
                <div className="space-y-3">
                  {pendingExcused.map(({ request, student }) => (
                    <div
                      key={request.id}
                      className="flex flex-col gap-3 rounded-lg border border-[#E5E5E5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626] dark:bg-[#0A0A0A]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-mono-tabular text-xs text-[#737373]">
                          {request.courseCode} · Absence Date: {request.sessionDate} ·{' '}
                          {student?.academicId ?? request.studentId}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {student?.name ?? request.studentId}
                        </div>
                        <p className="mt-1 text-xs text-[#737373]">{request.reason}</p>
                        {request.attachmentName && (
                          <p className="mt-1 font-mono-tabular text-[11px] text-[#0A0A0A] dark:text-[#FAFAFA]">
                            Documentation: {request.attachmentName}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 sm:w-72">
                        <input
                          type="text"
                          value={reviewerNotes[request.id] ?? ''}
                          onChange={(e) =>
                            setReviewerNotes((prev) => ({
                              ...prev,
                              [request.id]: e.target.value,
                            }))
                          }
                          placeholder="Reviewer note (optional)"
                          aria-label={`Reviewer note for ${student?.name ?? request.studentId}`}
                          className="h-9 rounded border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 text-xs dark:border-[#262626] dark:bg-[#141414]"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleExcusedDecision(request.id, 'approved')}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#16A34A] dark:bg-[#254117] px-3 text-xs font-medium text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExcusedDecision(request.id, 'denied')}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#DC2626] px-3 text-xs font-medium text-white"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Deny</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Attendance Roster */}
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

              {roster.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[#737373]">
                  No actively enrolled students in {activeCourse.code}.
                </div>
              ) : (
                <SwissGrid className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
                  {roster.map(({ enrollment, student, pct, tier, status }) => (
                    <SwissItem
                      key={enrollment.id}
                      className="flex flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between"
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
                        <div className="min-w-[96px] text-right">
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

                        {/* 4-State Interactive Attendance Toggle */}
                        <div
                          role="group"
                          aria-label={`Attendance status for ${student!.name}`}
                          className="inline-flex flex-wrap rounded-lg border border-[#E5E5E5] bg-white p-1 dark:border-[#262626] dark:bg-[#0A0A0A]"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <motion.button
                              key={opt.value}
                              type="button"
                              whileTap={{ scale: 0.98 }}
                              transition={SWISS_TAP_TRANSITION}
                              onClick={() =>
                                markRollCall(activeCourse.id, enrollment.id, opt.value)
                              }
                              className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                status === opt.value
                                  ? opt.activeClass
                                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                              }`}
                            >
                              {opt.label}
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    </SwissItem>
                  ))}
                </SwissGrid>
              )}
            </div>
          </>
        )
      )}

      {/* Projectable Signed Session QR Modal */}
      <ModalDialog
        open={qrOpen && activeCourse !== null}
        onClose={() => setQrOpen(false)}
        title="Lecture Check-In QR"
        subtitle={
          activeCourse ? `${activeCourse.code} · Session #${sessionNum}` : undefined
        }
        maxWidthClass="max-w-sm"
      >
        {activeCourse && (
          <div className="text-center">
            <div className="flex justify-center">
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

            {countdownLabel && (
              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1 font-mono-tabular text-[11px] font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
                <Clock className="h-3 w-3" />
                <span>{countdownLabel}</span>
              </div>
            )}

            <p className="mt-3 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Students scan this code from Attendance → Scan Lecture QR
            </p>
            <div className="mt-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1.5 font-mono-tabular text-[11px] text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
              {activeCourse.code}:{sessionNum}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
