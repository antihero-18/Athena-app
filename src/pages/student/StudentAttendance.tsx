import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, QrCode, RefreshCw, X } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import {
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
  SWISS_EASE,
} from '../../utils/metrics';

type CameraState = 'idle' | 'initializing' | 'scanning' | 'error';

export function StudentAttendance() {
  const { currentUser, courses, enrollments, users, thresholds, checkInWithQr } = useAcademic();

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [pageBanner, setPageBanner] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const processingRef = useRef(false);

  const records = useMemo(() => {
    if (!currentUser) return [];
    return enrollments
      .filter((e) => e.studentId === currentUser.id)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        const lecturer = users.find((u) => u.id === course?.lecturerId);
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(pct, 'attendance', thresholds);
        return { enrollment: e, course, lecturer, pct, tier };
      })
      .filter((r) => r.course !== undefined);
  }, [currentUser, enrollments, courses, users, thresholds]);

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
      const res = await checkInWithQr(raw);
      if (res.ok) {
        stopCamera();
        setScannerOpen(false);
        setManualCode('');
        setScanFeedback(null);
        setPageBanner({
          type: 'ok',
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
        'Camera capture is unavailable in this browser context. Use manual session code check-in below.'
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
          ? 'Camera permission denied. Allow camera access or enter the lecture code below.'
          : 'Unable to access device camera. Use the manual session code check-in below.';
      setCameraError(msg);
    }
  }, [handleDecodedPayload, stopCamera]);

  useEffect(() => {
    if (scannerOpen) {
      void startCamera();
    } else {
      stopCamera();
      setCameraState('idle');
    }
    return () => {
      stopCamera();
    };
  }, [scannerOpen, startCamera, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processingRef.current = false;
    await handleDecodedPayload(manualCode);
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
          <button
            type="button"
            onClick={() => {
              setPageBanner(null);
              setScannerOpen(true);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4" />
            <span>Scan Lecture QR</span>
          </button>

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

      {pageBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
            pageBanner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{pageBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageBanner(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Course Breakdown List */}
      <div className="space-y-4">
        {records.map(({ enrollment, course, lecturer, pct, tier }) => {
          const barTipColor =
            tier === 'good'
              ? 'bg-[#16A34A] dark:bg-[#254117]'
              : tier === 'average'
              ? 'bg-[#737373]'
              : 'bg-[#DC2626]';

          return (
            <div
              key={enrollment.id}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course!.code}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{lecturer?.name}</span>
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
            </div>
          );
        })}
      </div>

      {/* Camera QR Check-In Modal */}
      <AnimatePresence>
        {scannerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => setScannerOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Lecture QR Check-In
                  </h2>
                  <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    Point your camera at the lecturer&apos;s session QR code
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScannerOpen(false)}
                  aria-label="Close scanner"
                  className="rounded-lg p-1.5 text-[#737373] hover:bg-black/5 hover:text-[#0A0A0A] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Camera Viewfinder */}
              <div className="relative mt-5 aspect-square w-full overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#0A0A0A] dark:border-[#262626]">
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

                {/* Architectural Corner Target Reticle */}
                {cameraState === 'scanning' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
                    <div className="relative h-full w-full">
                      <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white" />
                      <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white" />
                      <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white" />
                      <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white" />
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-0.5 font-mono-tabular text-[10px] font-medium text-white backdrop-blur-sm">
                        SCANNING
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
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/25 px-3 text-xs font-medium text-white hover:border-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retry Camera</span>
                    </button>
                  </div>
                )}
              </div>

              {scanFeedback && (
                <div
                  role="alert"
                  className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                    scanFeedback.type === 'ok'
                      ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
                      : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
                  }`}
                >
                  {scanFeedback.text}
                </div>
              )}

              {/* Manual Session Code Fallback */}
              <form onSubmit={handleManualSubmit} className="mt-4 border-t border-[#E5E5E5] pt-4 dark:border-[#262626]">
                <label
                  htmlFor="manual-qr-code"
                  className="mb-1.5 block text-xs font-medium text-[#737373] dark:text-[#A3A3A3]"
                >
                  Or enter course / session code manually
                </label>
                <div className="flex gap-2">
                  <input
                    id="manual-qr-code"
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder={records[0]?.course ? `e.g. ${records[0].course.code}` : 'e.g. CS-301'}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-xs text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
                  />
                  <button
                    type="submit"
                    className="h-9 shrink-0 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    Check In
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
