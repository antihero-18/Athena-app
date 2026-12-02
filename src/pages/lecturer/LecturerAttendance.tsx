import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCheck,
  CheckCircle2,
  Clock,
  MapPin,
  Play,
  QrCode,
  Square,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { RollCallStatus, useAcademic } from '../../context/AcademicContext';
import { db } from '../../firebase';
import { triggerHaptic } from '../../utils/haptics';
import {
  getAttendancePercentage,
  getMetricTextClass,
  getMetricTier,
  getTierLabel,
} from '../../utils/metrics';
import {
  buildApiUrl,
  buildRollingCodeVerifier,
  cacheLecturerPrivateKey,
  getCachedLecturerPrivateKey,
  getStepProgress,
  RollingWindowProgress,
  signEcdsaRollingStep,
  SignedRollingStep,
  syncServerClockOffset,
} from '../../utils/rollingQr';

const STATUS_OPTIONS: { value: RollCallStatus; label: string; activeClass: string }[] = [
  {
    value: 'present',
    label: 'Present',
    activeClass: 'bg-[#16A34A] dark:bg-[#254117] text-white',
  },
  {
    value: 'late',
    label: 'Late',
    activeClass: 'bg-[#737373] text-white',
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

const GRACE_OPTIONS = [5, 10, 15] as const;

function formatCode6(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export function LecturerAttendance() {
  const {
    currentUser,
    firebaseUser,
    courses,
    enrollments,
    excusedRequests,
    liveSessions,
    sessionCheckIns,
    users,
    thresholds,
    activeSessionNumbers,
    currentRollCall,
    markRollCall,
    markAllPresent,
    startLiveSession,
    endLiveSession,
    overrideSessionAttendance,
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

  // Inline session configuration controls
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState<number>(10);
  const [requireCampusLocation, setRequireCampusLocation] = useState<boolean>(false);
  const [startingSession, setStartingSession] = useState<boolean>(false);
  const [endingSession, setEndingSession] = useState<boolean>(false);

  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [stepProgress, setStepProgress] = useState<RollingWindowProgress>(() =>
    getStepProgress()
  );
  const [rollingStep, setRollingStep] = useState<SignedRollingStep | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});

  const activeLiveSession = useMemo(() => {
    if (!activeCourse) return null;
    return (
      liveSessions.find((s) => s.courseId === activeCourse.id && s.isActive) ?? null
    );
  }, [activeCourse, liveSessions]);

  const latestLiveSession = useMemo(() => {
    if (!activeCourse) return null;
    if (activeLiveSession) return activeLiveSession;
    return liveSessions.find((s) => s.courseId === activeCourse.id) ?? null;
  }, [activeCourse, activeLiveSession, liveSessions]);

  const sessionNum = activeCourse
    ? latestLiveSession?.sessionNumber ?? activeSessionNumbers[activeCourse.id] ?? 17
    : 17;

  const prefetchedStepsRef = useRef<Record<string, SignedRollingStep>>({});
  const lastVerifierStepRef = useRef<string>('');

  // 15-second rolling window ticker while an active live session is running + lifecycle resync
  useEffect(() => {
    if (!activeLiveSession) {
      return;
    }
    const tick = () => {
      setStepProgress(getStepProgress());
    };
    tick();
    const id = window.setInterval(tick, 200);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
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
          if (state.isActive) tick();
        })
        .then((handle) => {
          capAppHandle = handle;
        })
        .catch(() => undefined);
    }

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (capAppHandle?.remove) {
        void capAppHandle.remove().catch(() => undefined);
      }
    };
  }, [activeLiveSession]);

  // Sign rolling QR payload & 6-digit code via Express (with prefetch), falling back to ECDSA + codeVerifier
  useEffect(() => {
    if (!activeLiveSession) {
      setRollingStep(null);
      setQrDataUrl('');
      return;
    }

    let cancelled = false;
    const sessionId = activeLiveSession.id;
    const courseId = activeLiveSession.courseId;
    const step = stepProgress.step;
    const cacheKey = `${sessionId}:${step}`;

    const applySignedStep = async (signed: SignedRollingStep) => {
      if (cancelled) return;
      setRollingStep(signed);
      const url = await QRCode.toDataURL(signed.uri, {
        margin: 2,
        width: 260,
        color: { dark: '#0A0A0A', light: '#FFFFFF' },
      });
      if (!cancelled) setQrDataUrl(url);
    };

    const resolveStaticFallback = async (): Promise<SignedRollingStep | null> => {
      let privateKey = getCachedLecturerPrivateKey(sessionId);
      if (!privateKey && firebaseUser) {
        try {
          const privSnap = await getDoc(doc(db, 'sessions', sessionId, 'private', 'signing'));
          const privData = privSnap.data();
          if (privSnap.exists() && privData?.privateSigningKey) {
            privateKey = privData.privateSigningKey as JsonWebKey;
            cacheLecturerPrivateKey(sessionId, privateKey);
          }
        } catch {
          // Ignore lookup error
        }
      }
      if (!privateKey) return null;

      const signed = await signEcdsaRollingStep({
        sessionId,
        privateSigningKey: privateKey,
        step,
      });

      const verifierTag = `${sessionId}:${step}`;
      if (firebaseUser && lastVerifierStepRef.current !== verifierTag) {
        lastVerifierStepRef.current = verifierTag;
        void buildRollingCodeVerifier({
          sessionId,
          privateSigningKey: privateKey,
          step,
        })
          .then((codeVerifier) =>
            updateDoc(doc(db, 'sessions', sessionId), {
              codeVerifier,
              updatedAt: serverTimestamp(),
            })
          )
          .catch(() => undefined);
      }
      return signed;
    };

    const run = async () => {
      const cached = prefetchedStepsRef.current[cacheKey];
      if (cached) {
        await applySignedStep(cached);
      }

      if (firebaseUser) {
        try {
          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch(buildApiUrl('/api/attendance/qr/sign'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ sessionId, courseId, step }),
          });
          const contentType = resp.headers.get('content-type') ?? '';
          if (resp.ok && contentType.includes('application/json')) {
            const json = (await resp.json()) as {
              ok?: boolean;
              serverTimeMs?: number;
              current?: SignedRollingStep;
              next?: SignedRollingStep;
            };
            if (typeof json.serverTimeMs === 'number') {
              syncServerClockOffset(json.serverTimeMs);
            }
            if (json.ok && json.current) {
              prefetchedStepsRef.current[`${sessionId}:${json.current.step}`] = json.current;
              if (json.next) {
                prefetchedStepsRef.current[`${sessionId}:${json.next.step}`] = json.next;
              }
              if (!cached) {
                await applySignedStep(json.current);
              }
              return;
            }
          }
        } catch {
          // Express unreachable on static Cloudflare Pages / Capacitor APK — fall through cleanly
        }
      }

      if (!cached) {
        const staticSigned = await resolveStaticFallback();
        if (staticSigned) {
          await applySignedStep(staticSigned);
        } else if (!cancelled) {
          setQrDataUrl('');
        }
      }
    };

    void run().catch(() => {
      if (!cancelled) setQrDataUrl('');
    });

    return () => {
      cancelled = true;
    };
  }, [activeLiveSession, stepProgress.step, firebaseUser]);

  const activeSessionCheckIns = useMemo(() => {
    if (!latestLiveSession) return [];
    return sessionCheckIns.filter((r) => r.sessionId === latestLiveSession.id);
  }, [latestLiveSession, sessionCheckIns]);

  const roster = useMemo(() => {
    if (!activeCourse) return [];
    return enrollments
      .filter((e) => e.courseId === activeCourse.id && e.status === 'enrolled')
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const pct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const tier = getMetricTier(pct, 'attendance', thresholds);
        const sessionRecord = latestLiveSession
          ? activeSessionCheckIns.find(
              (r) => r.enrollmentId === e.id || r.studentId === e.studentId
            ) ?? null
          : null;
        const rollKey = `${activeCourse.id}::${sessionNum}::${e.id}`;
        const status: RollCallStatus | null =
          sessionRecord?.status ?? currentRollCall[rollKey] ?? null;
        return { enrollment: e, student, pct, tier, status, sessionRecord };
      })
      .filter((r) => r.student !== undefined)
      .sort((a, b) => a.student!.name.localeCompare(b.student!.name));
  }, [
    activeCourse,
    enrollments,
    users,
    thresholds,
    latestLiveSession,
    activeSessionCheckIns,
    sessionNum,
    currentRollCall,
  ]);

  const rosterCounts = useMemo(() => {
    let present = 0;
    let late = 0;
    let excused = 0;
    let absent = 0;
    let checkedIn = 0;

    for (const row of roster) {
      if (row.sessionRecord && row.sessionRecord.status !== 'absent') {
        checkedIn += 1;
      } else if (row.status === 'present' || row.status === 'late') {
        checkedIn += 1;
      }

      if (row.status === 'present') present += 1;
      else if (row.status === 'late') late += 1;
      else if (row.status === 'excused') excused += 1;
      else absent += 1;
    }

    return { present, late, excused, absent, checkedIn };
  }, [roster]);

  const pendingExcused = useMemo(() => {
    if (!activeCourse) return [];
    return excusedRequests
      .filter((r) => r.courseId === activeCourse.id && r.status === 'pending')
      .map((r) => ({
        request: r,
        student: users.find((u) => u.id === r.studentId),
      }));
  }, [activeCourse, excusedRequests, users]);

  const handleStartLiveSession = async () => {
    if (!activeCourse || startingSession) return;
    setStartingSession(true);
    triggerHaptic('medium');
    const res = await startLiveSession(activeCourse.id, {
      gracePeriodMinutes,
      requireCampusLocation,
    });
    setStartingSession(false);

    if (res.ok && res.session) {
      setQrOpen(true);
      setBanner({
        type: 'ok',
        text: res.message ?? `Live Session #${res.session.sessionNumber} started.`,
      });
    } else {
      setBanner({
        type: 'error',
        text: res.error ?? 'Failed to start live attendance session.',
      });
    }
  };

  const handleEndLiveSession = async () => {
    if (!activeLiveSession || endingSession) return;
    setEndingSession(true);
    const res = await endLiveSession(activeLiveSession.id);
    setEndingSession(false);
    if (res.ok) {
      setQrOpen(false);
      setBanner({
        type: 'ok',
        text: res.message ?? 'Live session closed.',
      });
    } else {
      setBanner({
        type: 'error',
        text: res.error ?? 'Could not close live session.',
      });
    }
  };

  const handleRowStatusClick = async (enrollmentId: string, nextStatus: RollCallStatus) => {
    if (!activeCourse) return;
    if (latestLiveSession) {
      const res = await overrideSessionAttendance(
        latestLiveSession.id,
        enrollmentId,
        nextStatus
      );
      if (!res.ok && res.error) {
        setBanner({ type: 'error', text: res.error });
      }
      return;
    }
    markRollCall(activeCourse.id, enrollmentId, nextStatus);
  };

  const handleMarkAllPresent = async () => {
    if (!activeCourse) return;
    if (latestLiveSession) {
      let updated = 0;
      for (const row of roster) {
        if (row.status !== 'present' && row.status !== 'excused') {
          const res = await overrideSessionAttendance(
            latestLiveSession.id,
            row.enrollment.id,
            'present'
          );
          if (res.ok) updated += 1;
        }
      }
      triggerHaptic('success');
      setBanner({
        type: 'ok',
        text:
          updated > 0
            ? `Marked ${updated} student${updated === 1 ? '' : 's'} present for Session #${latestLiveSession.sessionNumber}.`
            : 'All enrolled students are already marked present or excused.',
      });
      return;
    }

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
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Session Attendance & Roll Call
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Launch rotating 15-second QR check-ins, monitor live check-ins, and override roster statuses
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

                {!activeLiveSession ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Inline Grace Period Selector */}
                    <div
                      role="group"
                      aria-label="Grace period minutes"
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 py-1 dark:border-[#262626] dark:bg-[#141414]"
                    >
                      <Clock className="ml-1 h-3.5 w-3.5 text-[#737373]" />
                      <span className="mr-1 text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3]">
                        Grace
                      </span>
                      {GRACE_OPTIONS.map((mins) => {
                        const selected = gracePeriodMinutes === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setGracePeriodMinutes(mins);
                            }}
                            className={`rounded-md px-2 py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                              selected
                                ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                                : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                            }`}
                          >
                            {mins}m
                          </button>
                        );
                      })}
                    </div>

                    {/* Inline Campus Location (150m) Toggle */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      aria-pressed={requireCampusLocation}
                      onClick={() => {
                        triggerHaptic('light');
                        setRequireCampusLocation((prev) => !prev);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        requireCampusLocation
                          ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#16A34A] dark:border-[#3B6824] dark:bg-[#254117]/30 dark:text-[#3B6824]'
                          : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#737373] hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#A3A3A3]'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{requireCampusLocation ? 'Campus 150m' : 'GPS Off'}</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      disabled={startingSession}
                      onClick={() => void handleStartLiveSession()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{startingSession ? 'Starting...' : 'Start Live Session'}</span>
                    </motion.button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      onClick={() => {
                        triggerHaptic('heavy');
                        setQrOpen(true);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#254117] whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>Live QR</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      disabled={endingSession}
                      onClick={() => void handleEndLiveSession()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>{endingSession ? 'Closing...' : 'End Session'}</span>
                    </motion.button>
                  </div>
                )}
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
            {/* Live Session Summary Strip */}
            {latestLiveSession && (
              <section
                aria-label="Live Attendance Session Status"
                className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-xs">
                      <span
                        className={`font-semibold uppercase tracking-wide ${
                          activeLiveSession
                            ? 'text-[#16A34A] dark:text-[#3B6824]'
                            : 'text-[#737373] dark:text-[#A3A3A3]'
                        }`}
                      >
                        {activeLiveSession ? 'Live Session Active' : 'Latest Session Closed'}
                      </span>
                      <span className="text-[#737373]">·</span>
                      <span className="text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {activeCourse.code} · Session #{latestLiveSession.sessionNumber}
                      </span>
                      <span className="text-[#737373]">·</span>
                      <span className="text-[#737373] dark:text-[#A3A3A3]">
                        {latestLiveSession.gracePeriodMinutes}m grace
                      </span>
                      {latestLiveSession.requireCampusLocation && (
                        <>
                          <span className="text-[#737373]">·</span>
                          <span className="text-[#16A34A] dark:text-[#3B6824]">
                            Campus {latestLiveSession.radiusMeters ?? 150}m lock
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1 font-mono-tabular text-xs">
                      <span className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {rosterCounts.checkedIn} / {roster.length} checked in
                      </span>
                      <span className="text-[#16A34A] dark:text-[#3B6824]">
                        Present: {rosterCounts.present}
                      </span>
                      <span className="text-[#737373] dark:text-[#A3A3A3]">
                        Late: {rosterCounts.late}
                      </span>
                      <span className="text-[#DC2626]">
                        Absent: {rosterCounts.absent}
                      </span>
                    </div>
                  </div>

                  {activeLiveSession && rollingStep && (
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="min-w-[190px] rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-2.5 dark:border-[#262626] dark:bg-[#0A0A0A]">
                        <div className="flex items-center justify-between text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                          <span>Rolling Code</span>
                          <span className="font-mono-tabular">
                            {stepProgress.remainingSeconds}s
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-xl font-semibold tracking-widest text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {formatCode6(rollingStep.code6)}
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
                          <div
                            className="h-full bg-[#16A34A] transition-[width] duration-200 ease-linear"
                            style={{ width: `${stepProgress.progressPct}%` }}
                          />
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        transition={SWISS_TAP_TRANSITION}
                        onClick={() => setQrOpen(true)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Project QR</span>
                      </motion.button>
                    </div>
                  )}
                </div>
              </section>
            )}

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
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#16A34A] px-3 text-xs font-medium text-white dark:bg-[#254117]"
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
                  Checked in: {rosterCounts.checkedIn} / {roster.length}
                </span>
              </div>

              {roster.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[#737373]">
                  No actively enrolled students in {activeCourse.code}.
                </div>
              ) : (
                <SwissGrid className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
                  {roster.map(({ enrollment, student, pct, tier, status, sessionRecord }) => {
                    const effectiveStatus: RollCallStatus | null =
                      status ?? (latestLiveSession ? 'absent' : null);

                    const statusBadgeClass =
                      effectiveStatus === 'present'
                        ? 'text-[#16A34A] dark:text-[#3B6824]'
                        : effectiveStatus === 'late' || effectiveStatus === 'excused'
                        ? 'text-[#737373] dark:text-[#A3A3A3]'
                        : 'text-[#DC2626]';

                    const statusBadgeText =
                      effectiveStatus === 'present'
                        ? 'Present'
                        : effectiveStatus === 'late'
                        ? 'Late'
                        : effectiveStatus === 'excused'
                        ? 'Excused'
                        : 'Absent';

                    return (
                      <SwissItem
                        key={enrollment.id}
                        className="flex flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                              {student!.name}
                            </span>
                            {effectiveStatus !== null && (
                              <span
                                className={`font-mono-tabular text-[11px] font-semibold uppercase ${statusBadgeClass}`}
                              >
                                · {statusBadgeText}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                            {student!.academicId} · {enrollment.sessionsAttended} /{' '}
                            {enrollment.totalSessions} sessions attended
                            {sessionRecord && (
                              <span>
                                {' '}
                                ·{' '}
                                {sessionRecord.method === 'qr'
                                  ? 'QR Scan'
                                  : sessionRecord.method === 'code'
                                  ? '6-Digit Code'
                                  : 'Manual Override'}
                                {typeof sessionRecord.distanceMeters === 'number'
                                  ? ` (${sessionRecord.distanceMeters}m)`
                                  : ''}
                              </span>
                            )}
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

                          {/* 4-State Interactive Attendance Toggle / Manual Override */}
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
                                onClick={() => void handleRowStatusClick(enrollment.id, opt.value)}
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
                    );
                  })}
                </SwissGrid>
              )}
            </div>
          </>
        )
      )}

      {/* Projectable Live Rotating QR Modal */}
      <ModalDialog
        open={qrOpen && activeCourse !== null && activeLiveSession !== null}
        onClose={() => setQrOpen(false)}
        title="Live Attendance QR"
        subtitle={
          activeCourse && activeLiveSession
            ? `${activeCourse.code} · Session #${activeLiveSession.sessionNumber} · ${activeLiveSession.gracePeriodMinutes}m grace`
            : undefined
        }
        maxWidthClass="max-w-sm"
      >
        {activeCourse && activeLiveSession && (
          <div className="space-y-4 text-center">
            <div className="flex justify-center">
              <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 dark:border-[#262626]">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Live rotating check-in QR for ${activeCourse.code} Session ${activeLiveSession.sessionNumber}`}
                    className="h-56 w-56"
                  />
                ) : (
                  <div className="flex h-56 w-56 items-center justify-center text-xs text-[#737373]">
                    Generating QR...
                  </div>
                )}
              </div>
            </div>

            {/* 15-Second Forest Green Countdown Bar */}
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
                <div
                  className="h-full bg-[#16A34A] transition-[width] duration-200 ease-linear"
                  style={{ width: `${stepProgress.progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono-tabular text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                <span>15s anti-screenshot rotation</span>
                <span className="font-semibold text-[#16A34A] dark:text-[#3B6824]">
                  {stepProgress.remainingSeconds}s
                </span>
              </div>
            </div>

            {/* Synced 6-Digit Rolling Code */}
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <div className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3]">
                6-Digit Rolling Code (Camera Fallback)
              </div>
              <div className="mt-1 font-mono-tabular text-3xl font-semibold tracking-[0.22em] text-[#0A0A0A] dark:text-[#FAFAFA]">
                {rollingStep ? formatCode6(rollingStep.code6) : '--- ---'}
              </div>
            </div>

            {/* Live Checked-In Counter */}
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-2.5 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]">
              <div className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {rosterCounts.checkedIn} / {roster.length} students checked in
              </div>
              <div className="mt-1 flex items-center justify-center gap-3 font-mono-tabular text-[11px]">
                <span className="text-[#16A34A] dark:text-[#3B6824]">
                  Present {rosterCounts.present}
                </span>
                <span className="text-[#737373]">Late {rosterCounts.late}</span>
                <span className="text-[#DC2626]">Absent {rosterCounts.absent}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                {activeLiveSession.requireCampusLocation
                  ? `Campus ${activeLiveSession.radiusMeters ?? 150}m lock active`
                  : 'Campus GPS lock off'}
              </span>
              <button
                type="button"
                disabled={endingSession}
                onClick={() => void handleEndLiveSession()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Square className="h-3 w-3" />
                <span>{endingSession ? 'Closing...' : 'End Session'}</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

