import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { ActionResult } from '../context/AcademicContext';
import { ModalDialog } from './ModalDialog';
import { SWISS_TAP_TRANSITION } from './SwissMotion';

type CameraState = 'idle' | 'initializing' | 'scanning' | 'error';
type FeedbackTone = 'ok' | 'late' | 'error';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const SCAN_INTERVAL_MS = 250;
const MAX_SCAN_DIMENSION_PX = 480;

interface QrCheckInModalProps {
  open: boolean;
  onClose: () => void;
  hasLocationLockedSession: boolean;
  checkInWithQr: (
    rawPayload: string,
    options?: { coords?: { lat: number; lng: number } | null }
  ) => Promise<ActionResult & { status?: 'present' | 'late'; distanceMeters?: number }>;
  onSuccess: (result: { type: 'ok' | 'late'; text: string }) => void;
}

export const QrCheckInModal = memo(function QrCheckInModal({
  open,
  onClose,
  hasLocationLockedSession,
  checkInWithQr,
  onSuccess,
}: QrCheckInModalProps) {
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [verifyingCheckIn, setVerifyingCheckIn] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: FeedbackTone;
    text: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const processingRef = useRef(false);
  const isOpenRef = useRef(open);
  const isInputFocusedRef = useRef(false);
  const cameraStateRef = useRef<CameraState>('idle');

  isOpenRef.current = open;
  cameraStateRef.current = cameraState;

  const clearScanTimer = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    clearScanTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    ctxRef.current = null;
    detectorRef.current = null;
    processingRef.current = false;
  }, [clearScanTimer]);

  const handleDecodedPayload = useCallback(
    async (raw: string) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setVerifyingCheckIn(true);
      const res = await checkInWithQr(raw);
      setVerifyingCheckIn(false);

      if (res.ok) {
        stopCamera();
        setManualCode('');
        setScanFeedback(null);
        onSuccess({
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
    [checkInWithQr, onSuccess, stopCamera]
  );

  const runScanTickRef = useRef<() => void>(() => {});

  const scheduleNextScan = useCallback(() => {
    clearScanTimer();
    if (!isOpenRef.current || isInputFocusedRef.current) return;
    scanTimerRef.current = window.setTimeout(() => {
      runScanTickRef.current();
    }, SCAN_INTERVAL_MS);
  }, [clearScanTimer]);

  runScanTickRef.current = () => {
    if (!isOpenRef.current || isInputFocusedRef.current) return;

    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || processingRef.current) {
      scheduleNextScan();
      return;
    }

    const detector = detectorRef.current;
    if (detector) {
      void detector
        .detect(video)
        .then((barcodes) => {
          if (!isOpenRef.current || isInputFocusedRef.current) return;
          const rawValue = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue)?.rawValue;
          if (rawValue) {
            void handleDecodedPayload(rawValue);
          }
        })
        .catch(() => {
          // Disable native detector on runtime error and fall back to downscaled jsQR
          detectorRef.current = null;
        })
        .finally(() => {
          if (isOpenRef.current && !isInputFocusedRef.current) {
            scheduleNextScan();
          }
        });
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      scheduleNextScan();
      return;
    }

    const scale = Math.min(
      1,
      MAX_SCAN_DIMENSION_PX / Math.max(video.videoWidth, video.videoHeight)
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    if (!ctxRef.current) {
      ctxRef.current = canvas.getContext('2d', { willReadFrequently: true });
    }
    const ctx = ctxRef.current;
    if (!ctx) {
      scheduleNextScan();
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const decoded = jsQR(imageData.data, width, height, {
      inversionAttempts: 'dontInvert',
    });

    if (decoded?.data) {
      void handleDecodedPayload(decoded.data);
    }

    scheduleNextScan();
  };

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
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      if (!isOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      if (!videoRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      if (!isOpenRef.current) {
        stopCamera();
        return;
      }

      try {
        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
        ).BarcodeDetector;
        if (typeof DetectorCtor === 'function') {
          detectorRef.current = new DetectorCtor({ formats: ['qr_code'] });
        }
      } catch {
        detectorRef.current = null;
      }

      setCameraState('scanning');
      cameraStateRef.current = 'scanning';
      if (!isInputFocusedRef.current) {
        scheduleNextScan();
      }
    } catch (err) {
      setCameraState('error');
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or enter the 6-digit rolling code below.'
          : 'Unable to access device camera. Enter the 6-digit rolling code below.';
      setCameraError(msg);
    }
  }, [scheduleNextScan, stopCamera]);

  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopCamera();
      setCameraState('idle');
      setVerifyingCheckIn(false);
      isInputFocusedRef.current = false;
      setIsInputFocused(false);
    }

    if (!open) {
      return () => {
        stopCamera();
      };
    }

    const resyncScannerOnResume = () => {
      if (!isOpenRef.current) return;
      const tracks = streamRef.current?.getVideoTracks() ?? [];
      const hasLiveTrack = tracks.some((t) => t.readyState === 'live');
      if (!hasLiveTrack || cameraStateRef.current === 'error') {
        void startCamera();
      } else if (!isInputFocusedRef.current) {
        scheduleNextScan();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        resyncScannerOnResume();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let capAppHandle: { remove?: () => Promise<void> } | null = null;
    const capApp = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            App?: {
              addListener?: (
                event: string,
                cb: (state: { isActive: boolean }) => void
              ) => Promise<{ remove?: () => Promise<void> }>;
            };
          };
        };
      }
    ).Capacitor?.Plugins?.App;
    if (capApp?.addListener) {
      void capApp
        .addListener('appStateChange', (state) => {
          if (state.isActive) resyncScannerOnResume();
        })
        .then((handle) => {
          capAppHandle = handle;
        })
        .catch(() => undefined);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (capAppHandle?.remove) {
        void capAppHandle.remove().catch(() => undefined);
      }
      stopCamera();
    };
  }, [open, scheduleNextScan, startCamera, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || verifyingCheckIn) return;
    processingRef.current = false;
    await handleDecodedPayload(manualCode);
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Lecture QR Check-In"
      subtitle="Scan the live 15s rotating QR screen or enter the 6-digit rolling code"
      maxWidthClass="max-w-md"
    >
      <div>
        <div className="relative aspect-[4/3] max-h-[38dvh] w-full overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#0A0A0A] sm:aspect-square sm:max-h-[360px] dark:border-[#262626]">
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
                <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-0.5 font-mono-tabular text-[10px] font-medium text-white">
                  {verifyingCheckIn
                    ? 'VERIFYING...'
                    : isInputFocused
                    ? 'PAUSED WHILE TYPING'
                    : 'SCANNING'}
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
              autoComplete="off"
              spellCheck={false}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onFocus={() => {
                isInputFocusedRef.current = true;
                setIsInputFocused(true);
                clearScanTimer();
              }}
              onBlur={() => {
                isInputFocusedRef.current = false;
                setIsInputFocused(false);
                if (isOpenRef.current && cameraStateRef.current === 'scanning') {
                  scheduleNextScan();
                }
              }}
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
  );
});
