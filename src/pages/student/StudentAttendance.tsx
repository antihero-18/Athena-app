import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  FilePlus2,
  MapPin,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { triggerHaptic } from '../../utils/haptics';
import {
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';

type CameraState = 'idle' | 'initializing' | 'scanning' | 'error';
type FeedbackTone = 'ok' | 'late' | 'error';

export function StudentAttendance() {
  const {
    currentUser,
    courses,
    enrollments,
    excusedRequests,
    liveSessions,
    sessionCheckIns,
    users,
    thresholds,
    checkInWithQr,
    submitExcusedRequest,
  } = useAcademic();

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [verifyingCheckIn, setVerifyingCheckIn] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: FeedbackTone;
    text: string;
  } | null>(null);
  const [pageBanner, setPageBanner] = useState<{
    type: FeedbackTone;
    text: string;
  } | null>(null);
  const [warningDismissed, setWarningDismissed] = useState(false);

  // Excused Absence Modal state
  const [excusedOpen, setExcusedOpen] = useState(false);
  const [excEnrId, setExcEnrId] = useState('');
  const [excDate, setExcDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [excReason, setExcReason] = useState('');
  const [excAttachment, setExcAttachment] = useState('');
  const [submittingExcused, setSubmittingExcused] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const processingRef = useRef(false);

  const records = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id && e.status === 'enrolled')
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(pct, 'attendance', thresholds);
        const activeSession =
          liveSessions.find((s) => s.courseId === e.courseId && s.isActive) ?? null;
        const checkedInRecord = activeSession
          ? sessionCheckIns.find(
              (r) =>
                r.sessionId === activeSession.id &&
                (r.enrollmentId === e.id || r.studentId === currentUser.id)
            ) ?? null
          : null;
        return {
          enrollment: e,
          course,
          lecturer,
          pct,
          tier,
          activeSession,
          checkedInRecord,
        };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, thresholds, liveSessions, sessionCheckIns]);

  const activeEnrolledSessions = useMemo(
    () => records.map((r) => r.activeSession).filter((s): s is NonNullable<typeof s> => s !== null),
    [records]
  );

  const hasLocationLockedSession = useMemo(
    () => activeEnrolledSessions.some((s) => s.requireCampusLocation),
    [activeEnrolledSessions]
  );

  const myExcusedRequests = useMemo(
    () => (currentUser ? excusedRequests.filter((r) => r.studentId === currentUser.id) : []),
    [excusedRequests, currentUser]
  );

  const lowAttendanceCourses = useMemo(
    () => records.filter((r) => r.pct < thresholds.passAttendance),
    [records, thresholds.passAttendance]
  );

  const totalAttended = records.reduce((s, r) => s + r.enrollment.sessionsAttended, 0);
  const totalSessions = records.reduce((s, r) => s + r.enrollment.totalSessions, 0);
  const overallPct = getAttendancePercentage(totalAttended, totalSessions);

  const stopCamera = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    processingRef.current = false;
  }, []);

  const handleDecodedPayload = useCallback(
    async (raw: string) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setVerifyingCheckIn(true);
      const res = await checkInWithQr(raw);
      setVerifyingCheckIn(false);

      if (res.ok) {
        stopCamera();
        setScannerOpen(false);
        setManualCode('');
        setScanFeedback(null);
        setPageBanner({
          type: res.status === 'late' ? 'late' : 'ok',
          text: res.message ?? 'Lecture check-in recorded.',
        });
      } else {
        setScanFeedback({
          type: 'error',
          text: res.error ?? 'Could not validate QR check-in.',
        });
        window.setTimeout(() => {
          processingRef.current = false;
        }, 1200);
      }
    },
    [checkInWithQr, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    setScanFeedback(null);
    setCameraState('initializing');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraState('error');
      setCameraError(
        'Camera capture is unavailable in this browser context. Enter the 6-digit rolling code below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (!videoRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraState('scanning');

      intervalRef.current = window.setInterval(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) {
          return;
        }
        if (processingRef.current) return;

        const width = video.videoWidth;
        const height = video.videoHeight;
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.drawImage(video, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(imageData.data, width, height, {
          inversionAttempts: 'dontInvert',
        });

        if (decoded?.data) {
          void handleDecodedPayload(decoded.data);
        }
      }, 150);
    } catch (err) {
      setCameraState('error');
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or enter the 6-digit rolling code below.'
          : 'Unable to access device camera. Enter the 6-digit rolling code below.';
      setCameraError(msg);
    }
  }, [handleDecodedPayload, stopCamera]);

  useEffect(() => {
    if (scannerOpen) {
      void startCamera();
    } else {
      stopCamera();
      setCameraState('idle');
      setVerifyingCheckIn(false);
    }
    return () => {
      stopCamera();
    };
  }, [scannerOpen, startCamera, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || verifyingCheckIn) return;
    processingRef.current = false;
    await handleDecodedPayload(manualCode);
  };

  const handleExcusedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEnrId = excEnrId || records[0]?.enrollment.id;
    if (!targetEnrId || submittingExcused) return;
    setSubmittingExcused(true);
    const res = await submitExcusedRequest({
      enrollmentId: targetEnrId,
      sessionDate: excDate,
      reason: excReason,
      attachmentName: excAttachment.trim() || undefined,
    });
    setSubmittingExcused(false);
    if (res.ok) {
      setExcusedOpen(false);
      setExcReason('');
      setExcAttachment('');
      setPageBanner({ type: 'ok', text: res.message ?? 'Excused absence request submitted.' });
    } else {
      setPageBanner({ type: 'error', text: res.error ?? 'Failed to submit excused request.' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Attendance Record
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Course-by-course lecture presence · Live synced with faculty roll call
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            disabled={records.length === 0}
            onClick={() => {
              triggerHaptic('heavy');
              setExcEnrId(records[0]?.enrollment.id ?? '');
              setExcusedOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] disabled:opacity-40 dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Request Excused Absence</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => {
              triggerHaptic('heavy');
              setPageBanner(null);
              setScannerOpen(true);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4" />
            <span>Scan Lecture QR</span>
          </motion.button>

          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2 dark:border-[#262626] dark:bg-[#141414]">
            <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">Aggregate: </span>
            <span
              className={`font-mono-tabular text-base font-semibold ${getMetricTextClass(
                overallPct,
                'attendance',
                thresholds
              )}`}
            >
              {overallPct}%
            </span>
            <span className="ml-2 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
              ({totalAttended}/{totalSessions})
            </span>
          </div>
        </div>
      </div>

      {/* Early-Warning Low Attendance Banner */}
      {!warningDismissed && lowAttendanceCourses.length > 0 && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                Attendance Early-Warning Alert ({lowAttendanceCourses.length} course
                {lowAttendanceCourses.length === 1 ? '' : 's'} below {thresholds.passAttendance}%)
              </p>
              <p className="mt-0.5 text-[#737373] dark:text-[#A3A3A3]">
                {lowAttendanceCourses.map((r) => `${r.course!.code} (${r.pct}%)`).join(', ')}. Submit documentation for excused absences or check in promptly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWarningDismissed(true)}
            aria-label="Dismiss early warning alert"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-[#DC2626]/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {pageBanner && (
        <div
          role={pageBanner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
            pageBanner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : pageBanner.type === 'late'
              ? 'border-[#737373]/40 bg-[#737373]/10 text-[#737373] dark:text-[#A3A3A3]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2">
            {pageBanner.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : pageBanner.type === 'late' ? (
              <Clock className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{pageBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageBanner(null)}
            aria-label="Dismiss notification"
            className="flex h-7 w-7 items-center justify-center rounded opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Course Breakdown List */}
      <SwissGrid className="space-y-4">
        {records.length === 0 ? (
          <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-10 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            No active enrolled courses found.
          </SwissItem>
        ) : (
          records.map(({ enrollment, course, lecturer, pct, tier, activeSession, checkedInRecord }) => {
            const barTipColor =
              tier === 'good'
                ? 'bg-[#16A34A] dark:bg-[#254117]'
                : tier === 'average'
                ? 'bg-[#737373]'
                : 'bg-[#DC2626]';

            return (
              <SwissItem
                key={enrollment.id}
                className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course!.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lecturer?.name}</span>
                      {activeSession && (
                        <>
                          <span aria-hidden="true">·</span>
                          {checkedInRecord ? (
                            <span
                              className={`font-mono-tabular font-semibold ${
                                checkedInRecord.status === 'present'
                                  ? 'text-[#16A34A] dark:text-[#3B6824]'
                                  : checkedInRecord.status === 'late' ||
                                    checkedInRecord.status === 'excused'
                                  ? 'text-[#737373]'
                                  : 'text-[#DC2626]'
                              }`}
                            >
                              Session #{activeSession.sessionNumber}:{' '}
                              {checkedInRecord.status === 'present'
                                ? 'Present'
                                : checkedInRecord.status === 'late'
                                ? 'Late'
                                : checkedInRecord.status === 'excused'
                                ? 'Excused'
                                : 'Absent'}
                            </span>
                          ) : (
                            <span className="font-mono-tabular font-semibold text-[#16A34A] dark:text-[#3B6824]">
                              Session #{activeSession.sessionNumber} Live
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course!.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div
                        className={`font-mono-tabular text-3xl font-semibold leading-none ${getMetricTextClass(
                          pct,
                          'attendance',
                          thresholds
                        )}`}
                      >
                        {pct}%
                      </div>
                      <p className="mt-1 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                        {enrollment.sessionsAttended} / {enrollment.totalSessions} sessions
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${getMetricBadgeBgClass(
                        pct,
                        'attendance',
                        thresholds
                      )}`}
                    >
                      {getTierLabel(tier, 'attendance')}
                    </span>
                  </div>
                </div>

                {/* Minimalist monochrome bar tipped with semantic color */}
                <div className="mt-5">
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
                    <div
                      className="relative h-full rounded-full bg-[#0A0A0A] transition-all duration-300 dark:bg-[#FAFAFA]"
                      style={{ width: `${pct}%` }}
                    >
                      <span
                        className={`absolute right-0 top-0 bottom-0 w-3 rounded-r-full ${barTipColor}`}
                      />
                    </div>
                  </div>
                </div>
              </SwissItem>
            );
          })
        )}
      </SwissGrid>

      {/* Excused Absence Requests Status */}
      {myExcusedRequests.length > 0 && (
        <section aria-label="Excused Absence Requests" className="space-y-3">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Excused Absence Requests ({myExcusedRequests.length})
          </h2>
          <SwissGrid className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {myExcusedRequests.map((req) => (
              <SwissItem
                key={req.id}
                className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 text-xs dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {req.courseCode} · {req.sessionDate}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      req.status === 'approved'
                        ? 'border-[#16A34A]/40 text-[#16A34A] dark:text-[#3B6824]'
                        : req.status === 'denied'
                        ? 'border-[#DC2626]/40 text-[#DC2626]'
                        : 'border-[#737373]/40 text-[#737373]'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="mt-1.5 text-[#737373] dark:text-[#A3A3A3]">{req.reason}</p>
                {req.reviewerNote && (
                  <p className="mt-2 border-t border-[#E5E5E5] pt-2 text-[11px] text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]">
                    Instructor Decision: {req.reviewerNote}
                  </p>
                )}
              </SwissItem>
            ))}
          </SwissGrid>
        </section>
      )}

      {/* Camera QR Check-In ModalDialog */}
      <ModalDialog
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Lecture QR Check-In"
        subtitle="Scan the live 15s rotating QR screen or enter the 6-digit rolling code"
        maxWidthClass="max-w-md"
      >
        <div>
          <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#0A0A0A] dark:border-[#262626]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${
                cameraState === 'scanning' ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraState === 'scanning' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
                <div className="relative h-full w-full">
                  <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white" />
                  <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white" />
                  <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white" />
                  <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white" />
                  <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-0.5 font-mono-tabular text-[10px] font-medium text-white backdrop-blur-sm">
                    {verifyingCheckIn ? 'VERIFYING...' : 'SCANNING'}
                  </span>
                </div>
              </div>
            )}

            {cameraState === 'initializing' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-[#A3A3A3]">
                <Camera className="h-6 w-6 animate-pulse text-white" />
                <span>Initializing device camera...</span>
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Camera className="h-6 w-6 text-[#DC2626]" />
                <p className="text-xs text-[#FAFAFA]">{cameraError}</p>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => void startCamera()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/25 px-3 text-xs font-medium text-white hover:border-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Camera</span>
                </motion.button>
              </div>
            )}
          </div>

          {hasLocationLockedSession && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#737373] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0A0A0A] dark:text-[#FAFAFA]" />
              <span>
                Campus location verification (150m radius) is active — GPS will be checked on submit.
              </span>
            </div>
          )}

          {scanFeedback && (
            <div
              role="alert"
              className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                scanFeedback.type === 'ok'
                  ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
                  : scanFeedback.type === 'late'
                  ? 'border-[#737373]/40 bg-[#737373]/10 text-[#737373] dark:text-[#A3A3A3]'
                  : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
              }`}
            >
              {scanFeedback.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : scanFeedback.type === 'late' ? (
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{scanFeedback.text}</span>
            </div>
          )}

          <form
            onSubmit={handleManualSubmit}
            className="mt-4 border-t border-[#E5E5E5] pt-4 dark:border-[#262626]"
          >
            <label
              htmlFor="manual-qr-code"
              className="mb-1.5 block text-xs font-medium text-[#737373] dark:text-[#A3A3A3]"
            >
              Or enter 6-digit rolling code / paste signed QR link
            </label>
            <div className="flex gap-2">
              <input
                id="manual-qr-code"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 482910 or athena://checkin?..."
                className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-xs text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
              />
              <motion.button
                type="submit"
                disabled={verifyingCheckIn}
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                className="h-9 shrink-0 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
              >
                {verifyingCheckIn ? 'Verifying...' : 'Check In'}
              </motion.button>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* Excused Absence Request ModalDialog */}
      <ModalDialog
        open={excusedOpen}
        onClose={() => setExcusedOpen(false)}
        title="Request Excused Absence"
        subtitle="Submit medical or institutional documentation to your course lecturer"
      >
        <form onSubmit={handleExcusedSubmit} className="space-y-4">
          <div>
            <label htmlFor="exc-course" className="block text-xs font-medium text-[#737373]">
              Enrolled Course
            </label>
            <select
              id="exc-course"
              value={excEnrId || records[0]?.enrollment.id || ''}
              onChange={(e) => setExcEnrId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              {records.map((r) => (
                <option key={r.enrollment.id} value={r.enrollment.id}>
                  {r.course!.code} — {r.course!.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exc-date" className="block text-xs font-medium text-[#737373]">
              Lecture Date
            </label>
            <input
              id="exc-date"
              type="date"
              required
              value={excDate}
              onChange={(e) => setExcDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="exc-reason" className="block text-xs font-medium text-[#737373]">
              Reason for Absence
            </label>
            <textarea
              id="exc-reason"
              rows={3}
              required
              minLength={5}
              value={excReason}
              onChange={(e) => setExcReason(e.target.value)}
              placeholder="Medical, athletic travel, or approved academic conference details..."
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="exc-doc" className="block text-xs font-medium text-[#737373]">
              Supporting Document Reference (optional)
            </label>
            <input
              id="exc-doc"
              type="text"
              value={excAttachment}
              onChange={(e) => setExcAttachment(e.target.value)}
              placeholder="e.g., medical-note-2026-11.pdf"
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExcusedOpen(false)}
              className="min-h-[36px] rounded-lg border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#737373] dark:border-[#262626]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingExcused}
              className="min-h-[36px] rounded-lg bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              {submittingExcused ? 'Submitting…' : 'Submit Request'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
