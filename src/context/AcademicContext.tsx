import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword as firebaseUpdatePassword,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  SEED_ADMISSIONS,
  SEED_ANNOUNCEMENTS,
  SEED_APPLICATIONS,
  SEED_COURSES,
  SEED_ENROLLMENTS,
  SEED_EXCUSED_REQUESTS,
  SEED_HOLDS,
  SEED_INVOICES,
  SEED_SUBMISSIONS,
  SEED_TERMS,
  SEED_USERS,
} from '../data/seedData';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  reportFirestoreError,
  testFirestoreConnection,
} from '../firebase';
import {
  AcademicTerm,
  AdmissionsApplication,
  AdmissionStatus,
  Announcement,
  AnnouncementPriority,
  AnnouncementScope,
  AssessmentScores,
  AssessmentWeights,
  AttendanceMethod,
  AttendanceReceipt,
  AttendanceSession,
  AttendanceStatus,
  AuditLog,
  CheckInMethod,
  Course,
  CourseDeadline,
  CourseModule,
  Department,
  Enrollment,
  ExcusedAbsenceRequest,
  FinancialInvoice,
  GradeOverride,
  Hold,
  HoldType,
  LiveAttendanceSession,
  Role,
  ScheduleSlot,
  SessionAttendanceRecord,
  Submission,
  ThresholdConfig,
  User,
} from '../types/academic';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  emailToClaimKey,
  formatNameFromEmail,
  getDefaultRouteForRole,
  hasCanonicalSandboxData,
  isRouteAllowedForRole,
  loadLocalState,
  loadUiPreferences,
  parseAttendanceQrPayload,
  parseRoleFromEmail,
  resolveInitialFirebaseRole,
  sanitizeId,
  saveLocalState,
  saveUiPreferences,
} from '../utils/academicHelpers';
import { setHapticsEnabled as setGlobalHapticsEnabled, triggerHaptic } from '../utils/haptics';
import { ParsedCourseRow, ParsedUserRow } from '../utils/imports';
import {
  buildApiUrl,
  buildRollingCodeVerifier,
  cacheLecturerPrivateKey,
  DEFAULT_CAMPUS_RADIUS_METERS,
  deriveStaticStepCode,
  generateSessionSecret,
  generateSessionSigningKeyPair,
  getAdjustedNowMs,
  getCachedLecturerPrivateKey,
  getTimeStep,
  haversineDistanceMeters,
  parseRollingInput,
  requestBrowserCoordinates,
  syncServerClockOffset,
  verifyEcdsaRollingQrToken,
  verifyRollingCodeVerifier,
} from '../utils/rollingQr';
import {
  computeCourseAverage,
  DEFAULT_THRESHOLDS,
  doScheduleSlotsConflict,
  scoreToLetterGrade,
} from '../utils/metrics';

export type RollCallStatus = AttendanceStatus;
export type CloudSyncStatus = 'local' | 'syncing' | 'connected';

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

const STANDARD_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatFirebaseAuthError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : '';

  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password authentication is not enabled in Firebase Authentication yet. Use "Continue with Google (Cloud Sync)" below, or ask the administrator to enable Email/Password in the Firebase Console.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In or use Continue with Google.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 8 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many authentication attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google Sign-In was closed before completion.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in pop-up was blocked by your browser. Please allow pop-ups and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not yet authorized in Firebase Authentication settings.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while reaching Firebase Authentication. Check your connection and try again.';
  }
  return msg || fallback;
}

interface AddUserInput {
  name: string;
  email: string;
  department: Department;
}

interface AddUserResult extends ActionResult {
  user?: User;
}

interface AddCourseInput {
  code: string;
  title: string;
  department: Department;
  termId?: string;
  sectionCode?: string;
  credits: number;
  maxSeats: number;
  lecturerId: string;
  prerequisites?: string[];
  schedule: ScheduleSlot[];
  deadlines: CourseDeadline[];
}

interface EditCourseInput {
  courseId: string;
  title: string;
  department: Department;
  credits: number;
  maxSeats: number;
  lecturerId: string;
  sectionCode: string;
  archived?: boolean;
  schedule: ScheduleSlot[];
}

interface UpdateProfileInput {
  name: string;
  department: Department;
  phone: string;
  bio: string;
}

interface PostAnnouncementInput {
  title: string;
  body: string;
  scope: AnnouncementScope;
  targetId: string;
  priority: AnnouncementPriority;
}

interface RegisterEmailInput {
  name: string;
  email: string;
  password: string;
  department: Department;
}

interface SubmitAssignmentInput {
  attachmentUrl?: string;
  attachmentName?: string;
}

interface PlaceHoldInput {
  studentId: string;
  type: HoldType;
  title: string;
  reason: string;
  blocksRegistration: boolean;
  blocksTranscript: boolean;
}

interface BulkImportSummary extends ActionResult {
  importedCount: number;
}

interface AcademicContextValue {
  currentUser: User | null;
  firebaseUser: FirebaseUser | null;
  cloudSyncStatus: CloudSyncStatus;
  isLoadingData: boolean;
  activeRoute: string;
  darkMode: boolean;
  hapticsEnabled: boolean;
  lastErrorBanner: string | null;
  clearErrorBanner: () => void;
  pendingGradebookTarget: { courseId: string; studentId?: string } | null;
  clearPendingGradebookTarget: () => void;
  openGradebookFor: (courseId: string, studentId?: string) => void;
  terms: AcademicTerm[];
  users: User[];
  courses: Course[];
  enrollments: Enrollment[];
  submissions: Submission[];
  attendanceSessions: AttendanceSession[];
  attendanceReceipts: AttendanceReceipt[];
  liveSessions: LiveAttendanceSession[];
  sessionCheckIns: SessionAttendanceRecord[];
  excusedRequests: ExcusedAbsenceRequest[];
  invoices: FinancialInvoice[];
  holds: Hold[];
  admissions: AdmissionsApplication[];
  gradeOverrides: GradeOverride[];
  auditLogs: AuditLog[];
  announcements: Announcement[];
  readAnnouncementIds: Set<string>;
  thresholds: ThresholdConfig;
  activeSessionNumbers: Record<string, number>;
  currentRollCall: Record<string, RollCallStatus>;
  signInWithEmail: (email: string, password: string) => Promise<ActionResult>;
  registerWithEmail: (input: RegisterEmailInput) => Promise<ActionResult>;
  resetPassword: (email: string) => Promise<ActionResult>;
  signInWithGoogle: () => Promise<ActionResult>;
  enterSandbox: (email: string) => ActionResult;
  switchPersona: (email: string) => void;
  logout: () => Promise<void>;
  navigate: (route: string) => void;
  toggleDarkMode: (event?: React.MouseEvent<HTMLElement>) => void;
  toggleHaptics: () => void;
  createTerm: (term: Omit<AcademicTerm, 'id'>) => Promise<ActionResult>;
  updateTerm: (term: AcademicTerm) => Promise<ActionResult>;
  updateEnrollmentScore: (
    enrollmentId: string,
    field: keyof AssessmentScores,
    value: number
  ) => void;
  lockCourseGrades: (courseId: string) => Promise<ActionResult>;
  updateCourseWeights: (
    courseId: string,
    weights: AssessmentWeights,
    dropLowestLab: boolean
  ) => Promise<ActionResult>;
  markRollCall: (courseId: string, enrollmentId: string, status: RollCallStatus) => void;
  markAllPresent: (courseId: string) => Promise<ActionResult>;
  checkInWithQr: (
    rawPayload: string,
    options?: { coords?: { lat: number; lng: number } | null }
  ) => Promise<ActionResult & { status?: 'present' | 'late'; distanceMeters?: number }>;
  startNewSession: (courseId: string) => Promise<{ session: AttendanceSession; encodedQr: string }>;
  startLiveSession: (
    courseId: string,
    options?: {
      gracePeriodMinutes?: number;
      requireCampusLocation?: boolean;
      campusLat?: number;
      campusLng?: number;
    }
  ) => Promise<ActionResult & { session?: LiveAttendanceSession }>;
  endLiveSession: (sessionId: string) => Promise<ActionResult>;
  overrideSessionAttendance: (
    sessionId: string,
    enrollmentId: string,
    status: RollCallStatus
  ) => Promise<ActionResult>;
  updateSyllabusCompletion: (courseId: string, value: number) => void;
  updateCourseModules: (courseId: string, modules: CourseModule[]) => Promise<ActionResult>;
  addCourseDeadline: (courseId: string, deadline: Omit<CourseDeadline, 'id'>) => Promise<ActionResult>;
  submitAssignment: (
    enrollmentId: string,
    deadlineId: string,
    submissionText: string,
    extra?: SubmitAssignmentInput
  ) => Promise<ActionResult>;
  reviewSubmission: (
    submissionId: string,
    lecturerFeedback: string,
    rubricScores?: Record<string, number>
  ) => Promise<ActionResult>;
  submitExcusedRequest: (input: {
    enrollmentId: string;
    sessionDate: string;
    reason: string;
    attachmentName?: string;
  }) => Promise<ActionResult>;
  reviewExcusedRequest: (
    requestId: string,
    decision: 'approved' | 'denied',
    reviewerNote: string
  ) => Promise<ActionResult>;
  enrollInCourse: (courseId: string) => Promise<ActionResult>;
  dropCourse: (enrollmentId: string) => Promise<ActionResult>;
  addCourse: (input: AddCourseInput) => Promise<ActionResult>;
  editCourse: (input: EditCourseInput) => Promise<ActionResult>;
  postAnnouncement: (input: PostAnnouncementInput) => Promise<ActionResult>;
  markAnnouncementRead: (announcementId: string) => Promise<void>;
  updateProfile: (input: UpdateProfileInput) => Promise<ActionResult>;
  updateUserPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<ActionResult>;
  addUser: (input: AddUserInput) => Promise<AddUserResult>;
  updateUserRole: (userId: string, role: Role) => Promise<ActionResult>;
  bulkImportUsers: (rows: ParsedUserRow[]) => Promise<BulkImportSummary>;
  bulkImportCourses: (rows: ParsedCourseRow[]) => Promise<BulkImportSummary>;
  payInvoice: (invoiceId: string) => Promise<ActionResult>;
  placeHold: (input: PlaceHoldInput) => Promise<ActionResult>;
  resolveHold: (holdId: string, resolutionNote: string) => Promise<ActionResult>;
  overrideGrade: (
    enrollmentId: string,
    newScores: AssessmentScores,
    reason: string
  ) => Promise<ActionResult>;
  advanceApplication: (
    applicationId: string,
    nextStatus: AdmissionStatus,
    notes?: string
  ) => Promise<ActionResult>;
  updateThresholds: (partial: Partial<ThresholdConfig>) => void;
  resetThresholds: () => void;
}

export interface AcademicDockContextValue {
  userRole: Role | null;
  activeRoute: string;
  navigate: (route: string) => void;
}

const AcademicContext = createContext<AcademicContextValue | null>(null);
const AcademicDockContext = createContext<AcademicDockContextValue | null>(null);

export { parseRoleFromEmail };

export function AcademicProvider({ children }: { children: React.ReactNode }) {
  const rawInitialLocal = typeof window !== 'undefined' ? loadLocalState() : null;
  const initialUiPrefs =
    typeof window !== 'undefined'
      ? loadUiPreferences(rawInitialLocal)
      : { darkMode: false, hapticsEnabled: false };
  const initialLocal = hasCanonicalSandboxData(rawInitialLocal) ? rawInitialLocal : null;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authRoleFromDb, setAuthRoleFromDb] = useState<Role | null>(null);
  const [linkedIdFromDb, setLinkedIdFromDb] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local');
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [activeRoute, setActiveRoute] = useState<string>('/');
  const [darkMode, setDarkMode] = useState<boolean>(initialUiPrefs.darkMode);
  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(() => {
    const initial = initialUiPrefs.hapticsEnabled;
    setGlobalHapticsEnabled(initial);
    return initial;
  });

  const currentUserRef = useRef<User | null>(currentUser);
  currentUserRef.current = currentUser;
  const activeRouteRef = useRef<string>(activeRoute);
  activeRouteRef.current = activeRoute;
  const darkModeRef = useRef<boolean>(darkMode);
  darkModeRef.current = darkMode;
  const hapticsEnabledRef = useRef<boolean>(hapticsEnabled);
  hapticsEnabledRef.current = hapticsEnabled;
  const wasSignedInRef = useRef<boolean>(false);
  const pendingSignupMetaRef = useRef<{ name: string; department: Department } | null>(null);
  const ensureRoleInFlightRef = useRef<{
    uid: string;
    promise: Promise<{ role: Role; linkedId: string | null; userRecord: User }>;
  } | null>(null);
  const [lastErrorBanner, setLastErrorBanner] = useState<string | null>(null);
  const [pendingGradebookTarget, setPendingGradebookTarget] = useState<{
    courseId: string;
    studentId?: string;
  } | null>(null);

  const [users, setUsers] = useState<User[]>(initialLocal?.users ?? SEED_USERS);
  const [terms, setTerms] = useState<AcademicTerm[]>(initialLocal?.terms ?? SEED_TERMS);
  const [courses, setCourses] = useState<Course[]>(initialLocal?.courses ?? SEED_COURSES);
  const [enrollments, setEnrollments] = useState<Enrollment[]>(
    initialLocal?.enrollments ?? SEED_ENROLLMENTS
  );
  const [submissions, setSubmissions] = useState<Submission[]>(
    initialLocal?.submissions ?? SEED_SUBMISSIONS
  );
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSession[]>(
    initialLocal?.attendanceSessions ?? []
  );
  const [attendanceReceipts, setAttendanceReceipts] = useState<AttendanceReceipt[]>(
    initialLocal?.attendanceReceipts ?? []
  );
  const [liveSessions, setLiveSessions] = useState<LiveAttendanceSession[]>(
    initialLocal?.liveSessions ?? []
  );
  const [sessionCheckIns, setSessionCheckIns] = useState<SessionAttendanceRecord[]>(
    initialLocal?.sessionCheckIns ?? []
  );
  const [excusedRequests, setExcusedRequests] = useState<ExcusedAbsenceRequest[]>(
    initialLocal?.excusedRequests ?? SEED_EXCUSED_REQUESTS
  );
  const [invoices, setInvoices] = useState<FinancialInvoice[]>(
    initialLocal?.invoices ?? SEED_INVOICES
  );
  const [holds, setHolds] = useState<Hold[]>(initialLocal?.holds ?? SEED_HOLDS);
  const [admissions, setAdmissions] = useState<AdmissionsApplication[]>(
    initialLocal?.admissions ?? SEED_APPLICATIONS ?? SEED_ADMISSIONS
  );
  const [gradeOverrides, setGradeOverrides] = useState<GradeOverride[]>(
    initialLocal?.gradeOverrides ?? []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialLocal?.auditLogs ?? []);
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    initialLocal?.announcements ?? SEED_ANNOUNCEMENTS
  );
  const [readIdsList, setReadIdsList] = useState<string[]>(initialLocal?.readIds ?? []);
  const [thresholds, setThresholds] = useState<ThresholdConfig>(
    initialLocal?.thresholds ?? DEFAULT_THRESHOLDS
  );

  const [activeSessionNumbers, setActiveSessionNumbers] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    (initialLocal?.courses ?? SEED_COURSES).forEach((c) => {
      initial[c.id] = 17;
    });
    return initial;
  });

  const [currentRollCall, setCurrentRollCall] = useState<Record<string, RollCallStatus>>({});

  const clearErrorBanner = useCallback(() => setLastErrorBanner(null), []);
  const clearPendingGradebookTarget = useCallback(() => setPendingGradebookTarget(null), []);

  const resetToSandboxState = useCallback(() => {
    const nextSessionNumbers: Record<string, number> = {};
    SEED_COURSES.forEach((c) => {
      nextSessionNumbers[c.id] = 17;
    });
    const seedAdmissions = SEED_APPLICATIONS ?? SEED_ADMISSIONS;

    setUsers(SEED_USERS);
    setTerms(SEED_TERMS);
    setCourses(SEED_COURSES);
    setEnrollments(SEED_ENROLLMENTS);
    setSubmissions(SEED_SUBMISSIONS);
    setAttendanceSessions([]);
    setAttendanceReceipts([]);
    setLiveSessions([]);
    setSessionCheckIns([]);
    setExcusedRequests(SEED_EXCUSED_REQUESTS);
    setInvoices(SEED_INVOICES);
    setHolds(SEED_HOLDS);
    setAdmissions(seedAdmissions);
    setGradeOverrides([]);
    setAuditLogs([]);
    setAnnouncements(SEED_ANNOUNCEMENTS);
    setReadIdsList([]);
    setThresholds(DEFAULT_THRESHOLDS);
    setActiveSessionNumbers(nextSessionNumbers);
    setCurrentRollCall({});
    setPendingGradebookTarget(null);
    setLastErrorBanner(null);

    saveLocalState({
      users: SEED_USERS,
      terms: SEED_TERMS,
      courses: SEED_COURSES,
      enrollments: SEED_ENROLLMENTS,
      submissions: SEED_SUBMISSIONS,
      attendanceSessions: [],
      attendanceReceipts: [],
      liveSessions: [],
      sessionCheckIns: [],
      excusedRequests: SEED_EXCUSED_REQUESTS,
      invoices: SEED_INVOICES,
      holds: SEED_HOLDS,
      admissions: seedAdmissions,
      gradeOverrides: [],
      auditLogs: [],
      announcements: SEED_ANNOUNCEMENTS,
      readIds: [],
      thresholds: DEFAULT_THRESHOLDS,
      darkMode: darkModeRef.current,
      hapticsEnabled: hapticsEnabledRef.current,
    });
  }, []);

  const surfaceFirestoreFailure = useCallback(
    (err: unknown, op: OperationType, path: string, friendlyFallback: string) => {
      const detail = reportFirestoreError(err, op, path);
      setLastErrorBanner(`${friendlyFallback} (${detail})`);
    },
    []
  );

  const appendAuditEntry = useCallback(
    async (
      action: string,
      targetId: string,
      targetLabel: string,
      previousValue: string,
      newValue: string,
      reason: string
    ) => {
      if (!currentUser) return;
      const logId = sanitizeId(`log-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
      const nowIso = new Date().toISOString();
      const actorUid = firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id;
      const entry: AuditLog = {
        id: logId,
        actorId: currentUser.id,
        actorUid,
        actorName: currentUser.name,
        action: action.slice(0, 64),
        targetId: sanitizeId(targetId),
        targetLabel: targetLabel.slice(0, 160),
        previousValue: previousValue.slice(0, 500),
        newValue: newValue.slice(0, 500),
        reason: reason.slice(0, 1000),
        createdAt: nowIso,
      };
      setAuditLogs((prev) => [entry, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'audit_logs', logId), {
            ...entry,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          surfaceFirestoreFailure(err, OperationType.CREATE, `audit_logs/${logId}`, 'Audit log write failed');
        }
      }
    },
    [currentUser, firebaseUser, surfaceFirestoreFailure]
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Sync global haptics preference flag
  useEffect(() => {
    setGlobalHapticsEnabled(hapticsEnabled);
  }, [hapticsEnabled]);

  // Persist UI preferences independently from academic Cloud Sync / Sandbox state
  useEffect(() => {
    saveUiPreferences({ darkMode, hapticsEnabled });
  }, [darkMode, hapticsEnabled]);

  // Persist local Sandbox fallback only when signed out of Firebase and data is canonical
  useEffect(() => {
    if (firebaseUser || isLoadingData) return;
    if (!hasCanonicalSandboxData({ users, terms, courses })) return;

    saveLocalState({
      users,
      terms,
      courses,
      enrollments,
      submissions,
      attendanceSessions,
      attendanceReceipts,
      liveSessions,
      sessionCheckIns,
      excusedRequests,
      invoices,
      holds,
      admissions,
      gradeOverrides,
      auditLogs,
      announcements,
      readIds: readIdsList,
      thresholds,
      darkMode,
      hapticsEnabled,
    });
  }, [
    firebaseUser,
    isLoadingData,
    users,
    terms,
    courses,
    enrollments,
    submissions,
    attendanceSessions,
    attendanceReceipts,
    liveSessions,
    sessionCheckIns,
    excusedRequests,
    invoices,
    holds,
    admissions,
    gradeOverrides,
    auditLogs,
    announcements,
    readIdsList,
    thresholds,
    darkMode,
    hapticsEnabled,
  ]);

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Ensure users/{uid} exists on sign-in, resolving pending_claims when available
  const ensureUserRoleDoc = useCallback(
    async (
      fbUser: FirebaseUser,
      overrideMeta?: { name?: string; department?: Department }
    ): Promise<{ role: Role; linkedId: string | null; userRecord: User }> => {
      const uid = sanitizeId(fbUser.uid);

      if (ensureRoleInFlightRef.current && ensureRoleInFlightRef.current.uid === uid) {
        return ensureRoleInFlightRef.current.promise;
      }

      const run = (async (): Promise<{ role: Role; linkedId: string | null; userRecord: User }> => {
        const effectiveMeta = overrideMeta ?? pendingSignupMetaRef.current ?? undefined;
        const email = (fbUser.email || `${uid}@student.edu`).trim().toLowerCase();
        const userRef = doc(db, 'users', uid);

        try {
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const data = userSnap.data();
            const dbRole: Role =
              data.role === 'admin' || data.role === 'lecturer' || data.role === 'student'
                ? data.role
                : 'student';
            const linkedId =
              typeof data.linkedId === 'string' && data.linkedId ? data.linkedId : null;
            const canonicalId = linkedId || uid;
            const record: User = {
              id: canonicalId,
              uid,
              linkedId: linkedId ?? undefined,
              name:
                typeof data.name === 'string' && data.name.trim()
                  ? data.name
                  : fbUser.displayName || formatNameFromEmail(email),
              email: typeof data.email === 'string' && data.email ? data.email : email,
              role: dbRole,
              department: (data.department as Department) || 'Computer Science',
              academicId:
                typeof data.academicId === 'string' && data.academicId
                  ? data.academicId
                  : dbRole === 'admin'
                  ? 'ADM-001'
                  : dbRole === 'lecturer'
                  ? 'FAC-201'
                  : 'STU-2501',
              creditsCompleted:
                typeof data.creditsCompleted === 'number'
                  ? data.creditsCompleted
                  : dbRole === 'student'
                  ? 64
                  : undefined,
            };
            return { role: dbRole, linkedId, userRecord: record };
          }

          // Check pre-provisioned institutional claim for this email
          const claimKey = emailToClaimKey(email);
          let claimData: Record<string, unknown> | null = null;
          try {
            const claimSnap = await getDoc(doc(db, 'pending_claims', claimKey));
            if (claimSnap.exists()) {
              claimData = claimSnap.data();
            }
          } catch {
            claimData = null;
          }

          const initialRole: Role =
            claimData &&
            (claimData.role === 'admin' ||
              claimData.role === 'lecturer' ||
              claimData.role === 'student')
              ? claimData.role
              : resolveInitialFirebaseRole(email, fbUser.emailVerified);
          const linkedId =
            claimData && typeof claimData.userId === 'string' ? claimData.userId : null;
          const displayName = (
            effectiveMeta?.name ||
            (typeof claimData?.name === 'string' ? claimData.name : '') ||
            fbUser.displayName ||
            formatNameFromEmail(email)
          ).slice(0, 120);
          const department: Department =
            effectiveMeta?.department ||
            (claimData?.department as Department) ||
            'Computer Science';
          const academicId =
            typeof claimData?.academicId === 'string'
              ? claimData.academicId
              : initialRole === 'admin'
              ? 'ADM-001'
              : initialRole === 'lecturer'
              ? `FAC-${Math.floor(200 + Math.random() * 90)}`
              : `STU-${Math.floor(2500 + Math.random() * 400)}`;
          const creditsCompleted =
            typeof claimData?.creditsCompleted === 'number'
              ? claimData.creditsCompleted
              : initialRole === 'student'
              ? 0
              : undefined;

          const userDocPayload: Record<string, unknown> = {
            uid,
            email,
            name: displayName,
            role: initialRole,
            department,
            academicId,
            updatedAt: serverTimestamp(),
          };
          if (linkedId) {
            userDocPayload.linkedId = linkedId;
            userDocPayload.claimKey = claimKey;
          }
          if (creditsCompleted !== undefined) {
            userDocPayload.creditsCompleted = creditsCompleted;
          }

          await setDoc(userRef, userDocPayload);

          const pubSnap = await getDoc(doc(db, 'users_public', uid));
          if (!pubSnap.exists()) {
            await setDoc(doc(db, 'users_public', uid), {
              id: uid,
              uid,
              name: displayName,
              role: initialRole,
              department,
              academicId,
              creditsCompleted: creditsCompleted ?? 0,
              bio: `ATHENA Academic ${initialRole}.`,
              updatedAt: serverTimestamp(),
            });
          }

          const privSnap = await getDoc(doc(db, 'users_private', uid));
          if (!privSnap.exists()) {
            await setDoc(doc(db, 'users_private', uid), {
              id: uid,
              ownerUid: uid,
              email,
              phone: '',
              updatedAt: serverTimestamp(),
            });
          }

          const canonicalId = linkedId || uid;
          return {
            role: initialRole,
            linkedId,
            userRecord: {
              id: canonicalId,
              uid,
              linkedId: linkedId ?? undefined,
              name: displayName,
              email,
              role: initialRole,
              department,
              academicId,
              creditsCompleted,
            },
          };
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
        } finally {
          if (ensureRoleInFlightRef.current?.uid === uid) {
            ensureRoleInFlightRef.current = null;
          }
        }
      })();

      ensureRoleInFlightRef.current = { uid, promise: run };
      return run;
    },
    []
  );

  // Seed Firestore once as Admin if empty, preserving canonical student/lecturer IDs & pending_claims
  const seedFirestoreIfEmpty = useCallback(async (fbUser: FirebaseUser, dbRole: Role) => {
    if (dbRole !== 'admin') return;

    try {
      const coursesSnap = await getDocs(collection(db, 'courses'));
      if (!coursesSnap.empty) return;

      const ownerUid = sanitizeId(fbUser.uid);
      const batch1 = writeBatch(db);

      for (const t of SEED_TERMS) {
        batch1.set(doc(db, 'academic_terms', t.id), {
          ...t,
          updatedAt: serverTimestamp(),
        });
      }

      for (const u of SEED_USERS) {
        const cKey = emailToClaimKey(u.email);
        batch1.set(doc(db, 'pending_claims', cKey), {
          id: cKey,
          email: u.email.toLowerCase(),
          userId: u.id,
          name: u.name,
          role: u.role,
          department: u.department,
          academicId: u.academicId,
          creditsCompleted: u.creditsCompleted ?? 0,
          updatedAt: serverTimestamp(),
        });
        batch1.set(doc(db, 'users_public', u.id), {
          id: u.id,
          uid: u.id,
          name: u.name,
          role: u.role,
          department: u.department,
          academicId: u.academicId,
          creditsCompleted: u.creditsCompleted ?? 0,
          bio: u.bio ?? '',
          updatedAt: serverTimestamp(),
        });
        batch1.set(doc(db, 'users_private', u.id), {
          id: u.id,
          ownerUid,
          email: u.email,
          phone: u.phone ?? '',
          updatedAt: serverTimestamp(),
        });
      }

      for (const c of SEED_COURSES) {
        batch1.set(doc(db, 'courses', c.id), {
          id: c.id,
          code: c.code,
          title: c.title,
          department: c.department,
          termId: c.termId,
          sectionCode: c.sectionCode,
          credits: c.credits,
          maxSeats: c.maxSeats,
          lecturerId: c.lecturerId,
          lecturerUid: c.lecturerId,
          syllabusCompletion: c.syllabusCompletion,
          prerequisites: c.prerequisites ?? [],
          weights: c.weights ?? { midterm: 25, lab: 20, project: 25, final: 30 },
          dropLowestLab: Boolean(c.dropLowestLab),
          gradesLocked: Boolean(c.gradesLocked),
          archived: Boolean(c.archived),
          modules: c.modules ?? [],
          schedule: c.schedule,
          deadlines: c.deadlines,
          updatedAt: serverTimestamp(),
        });
      }

      await batch1.commit();

      const batch2 = writeBatch(db);
      for (const e of SEED_ENROLLMENTS) {
        const courseRef = SEED_COURSES.find((c) => c.id === e.courseId);
        const lecUid = courseRef?.lecturerId ?? ownerUid;
        batch2.set(doc(db, 'enrollments', e.id), {
          id: e.id,
          studentId: e.studentId,
          studentUid: e.studentId,
          courseId: e.courseId,
          lecturerUid: lecUid,
          termId: e.termId,
          sectionCode: e.sectionCode,
          status: e.status,
          waitlistPosition: e.waitlistPosition ?? 0,
          scores: e.scores,
          hasScores: Boolean(e.hasScores),
          letterGrade: e.letterGrade ?? '',
          gradesLocked: Boolean(e.gradesLocked),
          sessionsAttended: e.sessionsAttended,
          totalSessions: e.totalSessions,
          updatedAt: serverTimestamp(),
        });
        batch2.set(doc(db, 'grades', `grd-${e.id}`), {
          id: `grd-${e.id}`,
          enrollmentId: e.id,
          studentId: e.studentId,
          studentUid: e.studentId,
          courseId: e.courseId,
          lecturerUid: lecUid,
          scores: e.scores,
          average: computeCourseAverage(e.scores, courseRef?.weights),
          letterGrade: e.letterGrade ?? scoreToLetterGrade(computeCourseAverage(e.scores)),
          locked: Boolean(e.gradesLocked),
          updatedAt: serverTimestamp(),
        });
        batch2.set(doc(db, 'attendance', `att-${e.id}`), {
          id: `att-${e.id}`,
          enrollmentId: e.id,
          studentId: e.studentId,
          studentUid: e.studentId,
          courseId: e.courseId,
          lecturerUid: lecUid,
          sessionsAttended: e.sessionsAttended,
          totalSessions: e.totalSessions,
          updatedAt: serverTimestamp(),
        });
      }

      for (const s of SEED_SUBMISSIONS) {
        const courseRef = SEED_COURSES.find((c) => c.id === s.courseId);
        batch2.set(doc(db, 'submissions', s.id), {
          id: s.id,
          enrollmentId: s.enrollmentId,
          studentId: s.studentId,
          studentUid: s.studentId,
          courseId: s.courseId,
          lecturerUid: courseRef?.lecturerId ?? ownerUid,
          deadlineId: s.deadlineId,
          status: s.status,
          submissionText: s.submissionText,
          lecturerFeedback: s.lecturerFeedback,
          attemptCount: s.attemptCount ?? 1,
          isLate: Boolean(s.isLate),
          ...(s.rubricScores ? { rubricScores: s.rubricScores } : {}),
          ...(typeof s.computedScore === 'number' ? { computedScore: s.computedScore } : {}),
          submittedAt: s.submittedAt ?? '',
          reviewedAt: s.reviewedAt ?? '',
          updatedAt: serverTimestamp(),
        });
      }

      for (const inv of SEED_INVOICES) {
        batch2.set(doc(db, 'financial_invoices', inv.id), {
          ...inv,
          studentUid: inv.studentId,
          updatedAt: serverTimestamp(),
        });
      }

      for (const h of SEED_HOLDS) {
        batch2.set(doc(db, 'holds', h.id), {
          ...h,
          studentUid: h.studentId,
          updatedAt: serverTimestamp(),
        });
      }

      for (const app of SEED_APPLICATIONS) {
        batch2.set(doc(db, 'admissions', app.id), {
          ...app,
          updatedAt: serverTimestamp(),
        });
      }

      for (const exc of SEED_EXCUSED_REQUESTS) {
        batch2.set(doc(db, 'excused_requests', exc.id), {
          ...exc,
          updatedAt: serverTimestamp(),
        });
      }

      for (const a of SEED_ANNOUNCEMENTS) {
        batch2.set(doc(db, 'announcements', a.id), {
          id: a.id,
          title: a.title,
          body: a.body,
          authorId: a.authorId,
          authorUid: ownerUid,
          authorName: a.authorName,
          authorRole: a.authorRole,
          scope: a.scope,
          targetId: a.targetId,
          priority: a.priority,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch2.set(doc(db, 'settings', 'thresholds'), {
        ...DEFAULT_THRESHOLDS,
        updatedAt: serverTimestamp(),
      });

      await batch2.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'courses/seed');
    }
  }, []);

  // Listen to Firebase Auth & resolve authoritative role + linkedId
  useEffect(() => {
    let unsubOwnRole: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubOwnRole) {
        unsubOwnRole();
        unsubOwnRole = null;
      }

      setFirebaseUser(fbUser);

      if (!fbUser) {
        setAuthRoleFromDb(null);
        setLinkedIdFromDb(null);
        setCloudSyncStatus('local');
        setIsLoadingData(false);
        if (wasSignedInRef.current) {
          wasSignedInRef.current = false;
          setCurrentUser(null);
          setActiveRoute('/');
          resetToSandboxState();
        }
        return;
      }

      wasSignedInRef.current = true;
      setCloudSyncStatus('syncing');
      setIsLoadingData(true);

      try {
        const { role, linkedId, userRecord } = await ensureUserRoleDoc(fbUser);
        setAuthRoleFromDb(role);
        setLinkedIdFromDb(linkedId);
        setCurrentUser((prev) => ({
          ...prev,
          ...userRecord,
          role,
        }));
        setActiveRoute((prevRoute) =>
          isRouteAllowedForRole(prevRoute, role) ? prevRoute : getDefaultRouteForRole(role)
        );
      } catch {
        // Error surfaced via handleFirestoreError
      }

      const uid = sanitizeId(fbUser.uid);
      unsubOwnRole = onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const liveRole: Role =
            data.role === 'admin' || data.role === 'lecturer' || data.role === 'student'
              ? data.role
              : 'student';
          const liveLinkedId =
            typeof data.linkedId === 'string' && data.linkedId ? data.linkedId : null;

          setAuthRoleFromDb(liveRole);
          setLinkedIdFromDb(liveLinkedId);
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  id: liveLinkedId || uid,
                  uid,
                  linkedId: liveLinkedId ?? undefined,
                  name: typeof data.name === 'string' && data.name ? data.name : prev.name,
                  email: typeof data.email === 'string' && data.email ? data.email : prev.email,
                  role: liveRole,
                  department: (data.department as Department) || prev.department,
                  academicId:
                    typeof data.academicId === 'string' && data.academicId
                      ? data.academicId
                      : prev.academicId,
                }
              : {
                  id: liveLinkedId || uid,
                  uid,
                  linkedId: liveLinkedId ?? undefined,
                  name: data.name || 'ATHENA Member',
                  email: data.email || fbUser.email || `${uid}@student.edu`,
                  role: liveRole,
                  department: (data.department as Department) || 'Computer Science',
                  academicId: data.academicId || 'STU-2501',
                }
          );
          setActiveRoute((prevRoute) =>
            isRouteAllowedForRole(prevRoute, liveRole)
              ? prevRoute
              : getDefaultRouteForRole(liveRole)
          );
        },
        (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
      );
    });

    return () => {
      if (unsubOwnRole) unsubOwnRole();
      unsubAuth();
    };
  }, [ensureUserRoleDoc, resetToSandboxState]);

  // Attach role-scoped Firestore listeners when signed in
  useEffect(() => {
    if (!firebaseUser || !authRoleFromDb) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const uid = sanitizeId(firebaseUser.uid);
    const idKeys = linkedIdFromDb && linkedIdFromDb !== uid ? [uid, linkedIdFromDb] : [uid];
    const isDbAdmin = authRoleFromDb === 'admin';
    const isDbLecturer = authRoleFromDb === 'lecturer';

    let publicMap: Record<string, User> = {};
    let privateMap: Record<string, { email?: string; phone?: string; passwordUpdatedAt?: string }> = {};
    let roleUsersMap: Record<string, Partial<User>> = {};

    const mergeAndSetUsers = () => {
      const mergedMap: Record<string, User> = {};

      Object.values(publicMap).forEach((pub) => {
        const priv = privateMap[pub.id];
        const roleOverride = roleUsersMap[pub.id] ?? (pub.uid ? roleUsersMap[pub.uid] : undefined);
        mergedMap[pub.id] = {
          ...pub,
          name: roleOverride?.name || pub.name,
          role: roleOverride?.role ?? pub.role,
          department: roleOverride?.department || pub.department,
          academicId: roleOverride?.academicId || pub.academicId,
          email: roleOverride?.email || priv?.email || `${pub.id}@athena.edu`,
          phone: priv?.phone || '',
          passwordUpdatedAt: priv?.passwordUpdatedAt,
        };
      });

      Object.entries(roleUsersMap).forEach(([userUid, rec]) => {
        const alreadyIncluded = Object.values(mergedMap).some(
          (u) => u.id === userUid || u.uid === userUid || (rec.linkedId && u.id === rec.linkedId)
        );
        if (!alreadyIncluded && rec.email && rec.role) {
          mergedMap[userUid] = {
            id: rec.linkedId || userUid,
            uid: userUid,
            linkedId: rec.linkedId,
            name: rec.name || formatNameFromEmail(rec.email),
            email: rec.email,
            role: rec.role,
            department: rec.department || 'Computer Science',
            academicId: rec.academicId || 'ATHENA-USR',
          };
        }
      });

      const merged = Object.values(mergedMap);
      if (merged.length > 0) setUsers(merged);
    };

    const init = async () => {
      try {
        await seedFirestoreIfEmpty(firebaseUser, authRoleFromDb);
      } catch {
        // Error surfaced via handleFirestoreError
      }
      if (cancelled) return;

      if (isDbAdmin) {
        unsubs.push(
          onSnapshot(
            collection(db, 'users'),
            (snap) => {
              const next: Record<string, Partial<User>> = {};
              snap.forEach((d) => {
                const data = d.data();
                next[d.id] = {
                  id: d.id,
                  uid: data.uid ?? d.id,
                  linkedId: data.linkedId,
                  name: data.name,
                  email: data.email,
                  role: data.role,
                  department: data.department,
                  academicId: data.academicId,
                };
              });
              roleUsersMap = next;
              mergeAndSetUsers();
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'users')
          )
        );
      }

      unsubs.push(
        onSnapshot(
          collection(db, 'users_public'),
          (snap) => {
            const next: Record<string, User> = {};
            snap.forEach((d) => {
              const data = d.data();
              next[d.id] = {
                id: d.id,
                uid: data.uid,
                name: data.name,
                email: `${d.id}@athena.edu`,
                role: data.role,
                department: data.department,
                academicId: data.academicId,
                creditsCompleted: data.creditsCompleted,
                bio: data.bio || '',
              };
            });
            publicMap = next;
            mergeAndSetUsers();
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'users_public')
        )
      );

      const privRef = isDbAdmin
        ? collection(db, 'users_private')
        : query(collection(db, 'users_private'), where('ownerUid', '==', uid));

      unsubs.push(
        onSnapshot(
          privRef,
          (snap) => {
            const next: Record<string, { email?: string; phone?: string; passwordUpdatedAt?: string }> = {};
            snap.forEach((d) => {
              const data = d.data();
              next[d.id] = {
                email: data.email,
                phone: data.phone,
                passwordUpdatedAt: data.passwordUpdatedAt,
              };
            });
            privateMap = next;
            mergeAndSetUsers();
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'users_private')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'academic_terms'),
          (snap) => {
            const list: AcademicTerm[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                code: data.code,
                name: data.name,
                status: data.status,
                startDate: data.startDate,
                endDate: data.endDate,
                registrationOpen: data.registrationOpen,
                addDropDeadline: data.addDropDeadline,
                withdrawDeadline: data.withdrawDeadline,
                gradeLockDeadline: data.gradeLockDeadline,
              });
            });
            if (list.length > 0) setTerms(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'academic_terms')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'courses'),
          (snap) => {
            const list: Course[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                code: data.code,
                title: data.title,
                department: data.department,
                termId: data.termId ?? 'term-2026-fa',
                sectionCode: data.sectionCode ?? 'SEC-01',
                credits: data.credits,
                maxSeats: data.maxSeats ?? 30,
                lecturerId: data.lecturerId,
                lecturerUid: data.lecturerUid,
                syllabusCompletion: data.syllabusCompletion,
                prerequisites: data.prerequisites ?? [],
                weights: data.weights,
                dropLowestLab: Boolean(data.dropLowestLab),
                gradesLocked: Boolean(data.gradesLocked),
                archived: Boolean(data.archived),
                modules: data.modules ?? [],
                schedule: data.schedule ?? [],
                deadlines: data.deadlines ?? [],
              });
            });
            if (list.length > 0) setCourses(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'courses')
        )
      );

      const enrRef = isDbAdmin
        ? collection(db, 'enrollments')
        : isDbLecturer
        ? query(collection(db, 'enrollments'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'enrollments'), where('studentId', 'in', idKeys));

      unsubs.push(
        onSnapshot(
          enrRef,
          (snap) => {
            const list: Enrollment[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                studentId: data.studentId,
                studentUid: data.studentUid,
                courseId: data.courseId,
                lecturerUid: data.lecturerUid,
                termId: data.termId ?? 'term-2026-fa',
                sectionCode: data.sectionCode ?? 'SEC-01',
                status: data.status ?? 'enrolled',
                waitlistPosition: data.waitlistPosition || undefined,
                scores: data.scores,
                hasScores: data.hasScores ?? true,
                letterGrade: data.letterGrade || undefined,
                gradesLocked: Boolean(data.gradesLocked),
                sessionsAttended: data.sessionsAttended,
                totalSessions: data.totalSessions,
                submissionStatus: {},
              });
            });
            setEnrollments(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'enrollments')
        )
      );

      const subRef = isDbAdmin
        ? collection(db, 'submissions')
        : isDbLecturer
        ? query(collection(db, 'submissions'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'submissions'), where('studentId', 'in', idKeys));

      unsubs.push(
        onSnapshot(
          subRef,
          (snap) => {
            const list: Submission[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                enrollmentId: data.enrollmentId,
                studentId: data.studentId,
                studentUid: data.studentUid,
                courseId: data.courseId,
                lecturerUid: data.lecturerUid,
                deadlineId: data.deadlineId,
                status: data.status,
                submissionText: data.submissionText ?? '',
                attachmentUrl: data.attachmentUrl,
                attachmentName: data.attachmentName,
                attemptCount: data.attemptCount ?? 1,
                isLate: Boolean(data.isLate),
                rubricScores: data.rubricScores,
                computedScore: data.computedScore,
                lecturerFeedback: data.lecturerFeedback ?? '',
                submittedAt: data.submittedAt,
                reviewedAt: data.reviewedAt,
              });
            });
            setSubmissions(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'submissions')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'attendance_sessions'),
          (snap) => {
            const list: AttendanceSession[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                courseId: data.courseId,
                lecturerUid: data.lecturerUid,
                termId: data.termId,
                sessionNumber: data.sessionNumber,
                date: data.date,
                status: data.status,
                tokenNonce: data.tokenNonce,
                expiresAt: data.expiresAt,
                createdAt: data.createdAt,
              });
            });
            setAttendanceSessions(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'attendance_sessions')
        )
      );

      const recRef = isDbAdmin
        ? collection(db, 'attendance_receipts')
        : isDbLecturer
        ? query(collection(db, 'attendance_receipts'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'attendance_receipts'), where('studentId', 'in', idKeys));

      unsubs.push(
        onSnapshot(
          recRef,
          (snap) => {
            const list: AttendanceReceipt[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                sessionId: data.sessionId,
                enrollmentId: data.enrollmentId,
                courseId: data.courseId,
                studentId: data.studentId,
                studentUid: data.studentUid,
                lecturerUid: data.lecturerUid,
                status: data.status,
                method: data.method,
                recordedAt: data.recordedAt,
              });
            });
            setAttendanceReceipts(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'attendance_receipts')
        )
      );

      const sessionsRef = isDbAdmin
        ? collection(db, 'sessions')
        : isDbLecturer
        ? query(collection(db, 'sessions'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'sessions'), where('isActive', '==', true));

      unsubs.push(
        onSnapshot(
          sessionsRef,
          (snap) => {
            const list: LiveAttendanceSession[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                courseId: data.courseId,
                courseCode: data.courseCode,
                termId: data.termId,
                sessionNumber: data.sessionNumber,
                lecturerId: data.lecturerId,
                lecturerUid: data.lecturerUid,
                publicVerifyKey:
                  data.publicVerifyKey && typeof data.publicVerifyKey === 'object'
                    ? (data.publicVerifyKey as JsonWebKey)
                    : undefined,
                codeVerifier:
                  typeof data.codeVerifier === 'string' ? data.codeVerifier : undefined,
                startedAt: data.startedAt,
                endedAt: data.endedAt,
                isActive: Boolean(data.isActive),
                gracePeriodMinutes:
                  typeof data.gracePeriodMinutes === 'number' ? data.gracePeriodMinutes : 10,
                requireCampusLocation: Boolean(data.requireCampusLocation),
                campusLat: typeof data.campusLat === 'number' ? data.campusLat : undefined,
                campusLng: typeof data.campusLng === 'number' ? data.campusLng : undefined,
                radiusMeters: typeof data.radiusMeters === 'number' ? data.radiusMeters : undefined,
              });
            });
            list.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
            setLiveSessions(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'sessions')
        )
      );

      const liveAttendanceRef = isDbAdmin
        ? collection(db, 'attendance')
        : isDbLecturer
        ? query(collection(db, 'attendance'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'attendance'), where('studentId', 'in', idKeys));

      unsubs.push(
        onSnapshot(
          liveAttendanceRef,
          (snap) => {
            const list: SessionAttendanceRecord[] = [];
            snap.forEach((d) => {
              const data = d.data();
              if (typeof data.sessionId === 'string' && data.sessionId) {
                list.push({
                  id: d.id,
                  sessionId: data.sessionId,
                  enrollmentId: data.enrollmentId,
                  courseId: data.courseId,
                  studentId: data.studentId,
                  studentUid: data.studentUid,
                  lecturerUid: data.lecturerUid,
                  status: data.status,
                  method: data.method,
                  checkedInAt: data.checkedInAt,
                  distanceMeters:
                    typeof data.distanceMeters === 'number' ? data.distanceMeters : undefined,
                });
              }
            });
            setSessionCheckIns(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'attendance')
        )
      );

      const excRef = isDbAdmin
        ? collection(db, 'excused_requests')
        : isDbLecturer
        ? query(collection(db, 'excused_requests'), where('lecturerUid', 'in', idKeys))
        : query(collection(db, 'excused_requests'), where('studentId', 'in', idKeys));

      unsubs.push(
        onSnapshot(
          excRef,
          (snap) => {
            const list: ExcusedAbsenceRequest[] = [];
            snap.forEach((d) => {
              const data = d.data();
              list.push({
                id: d.id,
                enrollmentId: data.enrollmentId,
                courseId: data.courseId,
                courseCode: data.courseCode,
                studentId: data.studentId,
                studentUid: data.studentUid,
                lecturerUid: data.lecturerUid,
                sessionDate: data.sessionDate,
                reason: data.reason,
                attachmentName: data.attachmentName,
                status: data.status,
                reviewerNote: data.reviewerNote,
                createdAt: data.createdAt,
                reviewedAt: data.reviewedAt,
              });
            });
            setExcusedRequests(list);
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'excused_requests')
        )
      );

      if (isDbAdmin || !isDbLecturer) {
        const invRef = isDbAdmin
          ? collection(db, 'financial_invoices')
          : query(collection(db, 'financial_invoices'), where('studentId', 'in', idKeys));
        unsubs.push(
          onSnapshot(
            invRef,
            (snap) => {
              const list: FinancialInvoice[] = [];
              snap.forEach((d) => {
                const data = d.data();
                list.push({
                  id: d.id,
                  studentId: data.studentId,
                  studentUid: data.studentUid,
                  termId: data.termId,
                  title: data.title,
                  category: data.category,
                  amountCents: data.amountCents,
                  status: data.status,
                  issuedAt: data.issuedAt,
                  paidAt: data.paidAt,
                  receiptNumber: data.receiptNumber,
                });
              });
              setInvoices(list);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'financial_invoices')
          )
        );

        const holdRef = isDbAdmin
          ? collection(db, 'holds')
          : query(collection(db, 'holds'), where('studentId', 'in', idKeys));
        unsubs.push(
          onSnapshot(
            holdRef,
            (snap) => {
              const list: Hold[] = [];
              snap.forEach((d) => {
                const data = d.data();
                list.push({
                  id: d.id,
                  studentId: data.studentId,
                  studentUid: data.studentUid,
                  type: data.type,
                  title: data.title,
                  reason: data.reason,
                  blocksRegistration: Boolean(data.blocksRegistration),
                  blocksTranscript: Boolean(data.blocksTranscript),
                  active: Boolean(data.active),
                  placedBy: data.placedBy,
                  placedAt: data.placedAt,
                  resolvedAt: data.resolvedAt,
                  resolvedBy: data.resolvedBy,
                });
              });
              setHolds(list);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'holds')
          )
        );
      }

      if (isDbAdmin) {
        unsubs.push(
          onSnapshot(
            collection(db, 'admissions'),
            (snap) => {
              const list: AdmissionsApplication[] = [];
              snap.forEach((d) => {
                const data = d.data();
                list.push({
                  id: d.id,
                  applicantName: data.applicantName,
                  email: data.email,
                  department: data.department,
                  program: data.program,
                  status: data.status,
                  documentsVerified: data.documentsVerified,
                  appliedAt: data.appliedAt,
                  reviewedBy: data.reviewedBy,
                  provisionedUserId: data.provisionedUserId,
                  notes: data.notes,
                });
              });
              setAdmissions(list);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'admissions')
          )
        );

        unsubs.push(
          onSnapshot(
            collection(db, 'audit_logs'),
            (snap) => {
              const list: AuditLog[] = [];
              snap.forEach((d) => {
                const data = d.data();
                const createdIso =
                  typeof data.createdAt?.toDate === 'function'
                    ? data.createdAt.toDate().toISOString()
                    : typeof data.createdAt === 'string'
                    ? data.createdAt
                    : new Date().toISOString();
                list.push({
                  id: d.id,
                  actorId: data.actorId,
                  actorUid: data.actorUid,
                  actorName: data.actorName,
                  action: data.action,
                  targetId: data.targetId,
                  targetLabel: data.targetLabel,
                  previousValue: data.previousValue,
                  newValue: data.newValue,
                  reason: data.reason,
                  createdAt: createdIso,
                });
              });
              list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
              setAuditLogs(list);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'audit_logs')
          )
        );
      }

      if (isDbAdmin || !isDbLecturer) {
        const ovRef = isDbAdmin
          ? collection(db, 'grade_overrides')
          : query(collection(db, 'grade_overrides'), where('studentId', 'in', idKeys));
        unsubs.push(
          onSnapshot(
            ovRef,
            (snap) => {
              const list: GradeOverride[] = [];
              snap.forEach((d) => {
                const data = d.data();
                const createdIso =
                  typeof data.createdAt?.toDate === 'function'
                    ? data.createdAt.toDate().toISOString()
                    : typeof data.createdAt === 'string'
                    ? data.createdAt
                    : new Date().toISOString();
                list.push({
                  id: d.id,
                  enrollmentId: data.enrollmentId,
                  studentId: data.studentId,
                  studentUid: data.studentUid,
                  courseId: data.courseId,
                  previousScores: data.previousScores,
                  newScores: data.newScores,
                  reason: data.reason,
                  actorId: data.actorId,
                  actorName: data.actorName,
                  createdAt: createdIso,
                });
              });
              setGradeOverrides(list);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'grade_overrides')
          )
        );
      }

      unsubs.push(
        onSnapshot(
          collection(db, 'announcements'),
          (snap) => {
            const list: Announcement[] = [];
            snap.forEach((d) => {
              const data = d.data();
              const createdIso =
                typeof data.createdAt?.toDate === 'function'
                  ? data.createdAt.toDate().toISOString()
                  : typeof data.createdAt === 'string'
                  ? data.createdAt
                  : new Date().toISOString();
              list.push({
                id: d.id,
                title: data.title,
                body: data.body,
                authorId: data.authorId,
                authorUid: data.authorUid,
                authorName: data.authorName,
                authorRole: data.authorRole,
                scope: data.scope,
                targetId: data.targetId,
                priority: data.priority,
                createdAt: createdIso,
              });
            });
            list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            setAnnouncements(list);

            // Hydrate read receipts for signed-in user
            void Promise.all(
              list.slice(0, 30).map(async (ann) => {
                try {
                  const rSnap = await getDoc(doc(db, 'announcements', ann.id, 'reads', uid));
                  if (rSnap.exists()) {
                    const key = `${linkedIdFromDb || uid}::${ann.id}`;
                    setReadIdsList((prev) => (prev.includes(key) ? prev : [...prev, key]));
                  }
                } catch {
                  // Ignore missing receipt
                }
              })
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'announcements')
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'thresholds'),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data();
              setThresholds({
                goodGrade: data.goodGrade ?? 80,
                passGrade: data.passGrade ?? 60,
                goodAttendance: data.goodAttendance ?? 85,
                passAttendance: data.passAttendance ?? 75,
              });
            }
            setCloudSyncStatus('connected');
            setIsLoadingData(false);
          },
          (error) => handleFirestoreError(error, OperationType.GET, 'settings/thresholds')
        )
      );
    };

    void init();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, authRoleFromDb, linkedIdFromDb, seedFirestoreIfEmpty]);

  // Enforce route guard whenever activeRoute or currentUser.role changes
  useEffect(() => {
    if (!currentUser) return;
    if (!isRouteAllowedForRole(activeRoute, currentUser.role)) {
      setActiveRoute(getDefaultRouteForRole(currentUser.role));
    }
  }, [currentUser, activeRoute]);

  const toggleHaptics = useCallback(() => {
    setHapticsEnabledState((prev) => {
      const next = !prev;
      setGlobalHapticsEnabled(next);
      if (next) {
        triggerHaptic('light');
      }
      return next;
    });
  }, []);

  const toggleDarkMode = useCallback((event?: React.MouseEvent<HTMLElement>) => {
    triggerHaptic('light');
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    interface ViewTransitionResult {
      ready: Promise<void>;
    }
    const docObj = document as Document & {
      startViewTransition?: (callback: () => void) => ViewTransitionResult;
    };

    if (typeof docObj.startViewTransition !== 'function' || prefersReducedMotion) {
      setDarkMode((prev) => !prev);
      return;
    }

    let x = window.innerWidth - 40;
    let y = 32;
    if (event?.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    } else if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      x = event.clientX;
      y = event.clientY;
    }

    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = docObj.startViewTransition(() => {
      flushSync(() => {
        setDarkMode((prev) => {
          const next = !prev;
          document.documentElement.classList.toggle('dark', next);
          return next;
        });
      });
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 280,
          easing: 'cubic-bezier(0.42, 0, 0.58, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    });
  }, []);

  const navigate = useCallback((route: string) => {
    const user = currentUserRef.current;
    if (!user) return;
    const targetRoute = isRouteAllowedForRole(route, user.role)
      ? route
      : getDefaultRouteForRole(user.role);

    if (targetRoute === activeRouteRef.current) return;
    setActiveRoute(targetRoute);
  }, []);

  const openGradebookFor = useCallback(
    (courseId: string, studentId?: string) => {
      setPendingGradebookTarget({ courseId, studentId });
      navigate('/lecturer/gradebook');
    },
    [navigate]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      const trimmed = email.trim();
      if (!trimmed || !password) {
        triggerHaptic('error');
        return { ok: false, error: 'Email and password are required.' };
      }
      if (!STANDARD_EMAIL_REGEX.test(trimmed)) {
        triggerHaptic('error');
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      try {
        const cred = await signInWithEmailAndPassword(auth, trimmed, password);
        const { role, linkedId, userRecord } = await ensureUserRoleDoc(cred.user);
        setAuthRoleFromDb(role);
        setLinkedIdFromDb(linkedId);
        setCurrentUser(userRecord);
        setActiveRoute(getDefaultRouteForRole(role));
        triggerHaptic('success');
        return { ok: true };
      } catch (error) {
        triggerHaptic('error');
        return {
          ok: false,
          error: formatFirebaseAuthError(error, 'Invalid email or password.'),
        };
      }
    },
    [ensureUserRoleDoc]
  );

  const registerWithEmail = useCallback(
    async (input: RegisterEmailInput): Promise<ActionResult> => {
      const trimmedEmail = input.email.trim().toLowerCase();
      const trimmedName = input.name.trim();
      if (trimmedName.length < 2) {
        triggerHaptic('error');
        return { ok: false, error: 'Please enter your full name.' };
      }
      if (!STANDARD_EMAIL_REGEX.test(trimmedEmail)) {
        triggerHaptic('error');
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      if (input.password.length < 8) {
        triggerHaptic('error');
        return { ok: false, error: 'Password must be at least 8 characters.' };
      }

      pendingSignupMetaRef.current = { name: trimmedName, department: input.department };
      try {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, input.password);
        try {
          await firebaseUpdateProfile(cred.user, { displayName: trimmedName });
        } catch {
          // Non-fatal profile display name update
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal in preview environments
        }
        const { role, linkedId, userRecord } = await ensureUserRoleDoc(cred.user, {
          name: trimmedName,
          department: input.department,
        });
        setAuthRoleFromDb(role);
        setLinkedIdFromDb(linkedId);
        setCurrentUser(userRecord);
        setActiveRoute(getDefaultRouteForRole(role));
        triggerHaptic('success');
        return {
          ok: true,
          message: 'Account provisioned. Check your inbox for verification if required.',
        };
      } catch (error) {
        triggerHaptic('error');
        return {
          ok: false,
          error: formatFirebaseAuthError(error, 'Account registration failed.'),
        };
      } finally {
        pendingSignupMetaRef.current = null;
      }
    },
    [ensureUserRoleDoc]
  );

  const resetPassword = useCallback(async (email: string): Promise<ActionResult> => {
    const trimmed = email.trim();
    if (!trimmed) {
      triggerHaptic('error');
      return { ok: false, error: 'Enter your email address first.' };
    }
    if (!STANDARD_EMAIL_REGEX.test(trimmed)) {
      triggerHaptic('error');
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    try {
      await sendPasswordResetEmail(auth, trimmed);
      triggerHaptic('success');
      return { ok: true, message: `Password reset email sent to ${trimmed}.` };
    } catch (error) {
      triggerHaptic('error');
      return {
        ok: false,
        error: formatFirebaseAuthError(error, 'Unable to send reset email.'),
      };
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<ActionResult> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { role, linkedId, userRecord } = await ensureUserRoleDoc(cred.user);
      setAuthRoleFromDb(role);
      setLinkedIdFromDb(linkedId);
      setCurrentUser(userRecord);
      setActiveRoute(getDefaultRouteForRole(role));
      triggerHaptic('success');
      return { ok: true };
    } catch (error) {
      triggerHaptic('error');
      return {
        ok: false,
        error: formatFirebaseAuthError(error, 'Google Sign-In was cancelled or failed.'),
      };
    }
  }, [ensureUserRoleDoc]);

  const enterSandbox = useCallback(
    (email: string): ActionResult => {
      if (firebaseUser) {
        triggerHaptic('error');
        return {
          ok: false,
          error: 'Sandbox persona switching is disabled while signed in with Firebase Auth.',
        };
      }
      const normalizedEmail = email.trim().toLowerCase();
      let existing = users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!existing) {
        const seedMatch = SEED_USERS.find((u) => u.email.toLowerCase() === normalizedEmail);
        if (seedMatch) {
          resetToSandboxState();
          existing = seedMatch;
        }
      }
      if (!existing) {
        triggerHaptic('error');
        return { ok: false, error: 'Sandbox demo account not found.' };
      }
      setCurrentUser(existing);
      setActiveRoute(getDefaultRouteForRole(existing.role));
      triggerHaptic('medium');
      return { ok: true };
    },
    [firebaseUser, users, resetToSandboxState]
  );

  const switchPersona = useCallback(
    (email: string) => {
      if (firebaseUser) return;
      const normalizedEmail = email.trim().toLowerCase();
      let found = users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!found) {
        const seedMatch = SEED_USERS.find((u) => u.email.toLowerCase() === normalizedEmail);
        if (seedMatch) {
          resetToSandboxState();
          found = seedMatch;
        }
      }
      if (found) {
        triggerHaptic('medium');
        setCurrentUser(found);
        setActiveRoute(getDefaultRouteForRole(found.role));
      }
    },
    [firebaseUser, users, resetToSandboxState]
  );

  const logout = useCallback(async () => {
    const hadFirebaseSession = Boolean(firebaseUser) || wasSignedInRef.current;
    wasSignedInRef.current = false;

    if (firebaseUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore cleanup failure
      }
    }

    setFirebaseUser(null);
    setAuthRoleFromDb(null);
    setLinkedIdFromDb(null);
    setCloudSyncStatus('local');
    setIsLoadingData(false);
    setCurrentUser(null);
    setPendingGradebookTarget(null);
    setActiveRoute('/');

    if (hadFirebaseSession || !hasCanonicalSandboxData({ users, terms, courses })) {
      resetToSandboxState();
    }
  }, [firebaseUser, users, terms, courses, resetToSandboxState]);

  const createTerm = useCallback(
    async (termInput: Omit<AcademicTerm, 'id'>): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can create academic terms.' };
      }
      const id = sanitizeId(`term-${termInput.code.toLowerCase()}`);
      const newTerm: AcademicTerm = { id, ...termInput };
      const prevTerms = terms;
      setTerms((prev) => [newTerm, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'academic_terms', id), {
            ...newTerm,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setTerms(prevTerms);
          surfaceFirestoreFailure(err, OperationType.CREATE, `academic_terms/${id}`, 'Could not save term.');
          return { ok: false, error: 'Failed to create term in Firestore.' };
        }
      }
      await appendAuditEntry('TERM_CREATED', id, newTerm.name, 'None', newTerm.status, 'Academic calendar creation');
      return { ok: true, message: `Created term ${newTerm.name}.` };
    },
    [currentUser, terms, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const updateTerm = useCallback(
    async (term: AcademicTerm): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can edit academic terms.' };
      }
      const prevTerms = terms;
      setTerms((prev) => prev.map((t) => (t.id === term.id ? term : t)));

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'academic_terms', term.id), {
            ...term,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setTerms(prevTerms);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `academic_terms/${term.id}`, 'Could not update term.');
          return { ok: false, error: 'Failed to update term in Firestore.' };
        }
      }
      await appendAuditEntry('TERM_UPDATED', term.id, term.name, 'Previous calendar', term.status, 'Updated term deadlines/status');
      return { ok: true, message: `Updated ${term.name}.` };
    },
    [currentUser, terms, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const updateEnrollmentScore = useCallback(
    (enrollmentId: string, field: keyof AssessmentScores, value: number) => {
      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!target) return;
      const course = courses.find((c) => c.id === target.courseId);
      if (target.gradesLocked || course?.gradesLocked) {
        setLastErrorBanner('Grades for this section are locked. Use Registrar Grade Override to amend.');
        return;
      }

      const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
      const nextScores = { ...target.scores, [field]: clamped };
      const avg = computeCourseAverage(nextScores, course?.weights);
      const letter = scoreToLetterGrade(avg);
      const prevEnrollments = enrollments;

      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === enrollmentId
            ? { ...enr, scores: nextScores, hasScores: true, letterGrade: letter }
            : enr
        )
      );

      if (firebaseUser) {
        const ownerUid = sanitizeId(firebaseUser.uid);
        const gradeId = sanitizeId(`grd-${enrollmentId}`);
        updateDoc(doc(db, 'enrollments', enrollmentId), {
          scores: nextScores,
          hasScores: true,
          letterGrade: letter,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          setEnrollments(prevEnrollments);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `enrollments/${enrollmentId}`, 'Score save failed.');
        });
        setDoc(doc(db, 'grades', gradeId), {
          id: gradeId,
          enrollmentId,
          studentId: target.studentId,
          studentUid: target.studentUid ?? ownerUid,
          courseId: target.courseId,
          lecturerUid: target.lecturerUid ?? ownerUid,
          scores: nextScores,
          average: avg,
          letterGrade: letter,
          locked: false,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          surfaceFirestoreFailure(err, OperationType.WRITE, `grades/${gradeId}`, 'Grade mirror sync failed.')
        );
      }
    },
    [enrollments, courses, firebaseUser, surfaceFirestoreFailure]
  );

  const lockCourseGrades = useCallback(
    async (courseId: string): Promise<ActionResult> => {
      const course = courses.find((c) => c.id === courseId);
      if (!course) return { ok: false, error: 'Course not found.' };
      if (!currentUser || (currentUser.role !== 'admin' && course.lecturerId !== currentUser.id)) {
        return { ok: false, error: 'Only the assigned lecturer or registrar can lock grades.' };
      }

      const prevCourses = courses;
      const prevEnrollments = enrollments;

      setCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, gradesLocked: true } : c))
      );
      setEnrollments((prev) =>
        prev.map((e) => {
          if (e.courseId !== courseId || e.status !== 'enrolled') return e;
          const avg = computeCourseAverage(e.scores, course.weights);
          return {
            ...e,
            gradesLocked: true,
            hasScores: true,
            letterGrade: scoreToLetterGrade(avg),
          };
        })
      );

      if (firebaseUser) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'courses', courseId), {
            gradesLocked: true,
            updatedAt: serverTimestamp(),
          });
          const targetEnrollments = enrollments.filter(
            (e) => e.courseId === courseId && e.status === 'enrolled'
          );
          for (const e of targetEnrollments) {
            const avg = computeCourseAverage(e.scores, course.weights);
            const letter = scoreToLetterGrade(avg);
            batch.update(doc(db, 'enrollments', e.id), {
              gradesLocked: true,
              hasScores: true,
              letterGrade: letter,
              updatedAt: serverTimestamp(),
            });
            batch.set(
              doc(db, 'grades', sanitizeId(`grd-${e.id}`)),
              {
                locked: true,
                average: avg,
                letterGrade: letter,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }
          await batch.commit();
        } catch (err) {
          setCourses(prevCourses);
          setEnrollments(prevEnrollments);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${courseId}`, 'Failed to lock grades.');
          return { ok: false, error: 'Failed to lock grades in Firestore.' };
        }
      }

      await appendAuditEntry(
        'GRADE_LOCK',
        course.id,
        `${course.code} Final Grades`,
        'Unlocked',
        'Locked to Registrar SIS',
        `Final term grades submitted by ${currentUser.name}`
      );
      triggerHaptic('success');
      return { ok: true, message: `Final grades for ${course.code} submitted and locked to SIS.` };
    },
    [courses, enrollments, currentUser, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const updateCourseWeights = useCallback(
    async (
      courseId: string,
      weights: AssessmentWeights,
      dropLowestLab: boolean
    ): Promise<ActionResult> => {
      const sum = weights.midterm + weights.lab + weights.project + weights.final;
      if (sum !== 100) {
        triggerHaptic('error');
        return { ok: false, error: `Assessment weights must sum to 100% (currently ${sum}%).` };
      }
      const prevCourses = courses;
      setCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, weights, dropLowestLab } : c))
      );
      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'courses', courseId), {
            weights,
            dropLowestLab,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setCourses(prevCourses);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${courseId}`, 'Could not save weights.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to update assessment weights.' };
        }
      }
      triggerHaptic('success');
      return { ok: true, message: 'Assessment weighting updated.' };
    },
    [courses, firebaseUser, surfaceFirestoreFailure]
  );

  const markRollCall = useCallback(
    (courseId: string, enrollmentId: string, status: RollCallStatus) => {
      const sessionNum = activeSessionNumbers[courseId] ?? 17;
      const key = `${courseId}::${sessionNum}::${enrollmentId}`;
      const prevStatus = currentRollCall[key];
      if (prevStatus === status) return;

      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!target) return;

      const countsAsPresent = (st?: RollCallStatus) =>
        st === 'present' || st === 'late' || st === 'excused';
      const nextTotal = !prevStatus ? target.totalSessions + 1 : target.totalSessions;
      let nextAttended = target.sessionsAttended;
      if (!prevStatus) {
        nextAttended = countsAsPresent(status) ? target.sessionsAttended + 1 : target.sessionsAttended;
      } else if (!countsAsPresent(prevStatus) && countsAsPresent(status)) {
        nextAttended = Math.min(nextTotal, target.sessionsAttended + 1);
      } else if (countsAsPresent(prevStatus) && !countsAsPresent(status)) {
        nextAttended = Math.max(0, target.sessionsAttended - 1);
      }

      setCurrentRollCall((prev) => ({ ...prev, [key]: status }));
      triggerHaptic('light');
      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === enrollmentId
            ? { ...enr, totalSessions: nextTotal, sessionsAttended: nextAttended }
            : enr
        )
      );

      if (firebaseUser) {
        const ownerUid = sanitizeId(firebaseUser.uid);
        const attId = sanitizeId(`att-${enrollmentId}`);
        updateDoc(doc(db, 'enrollments', enrollmentId), {
          sessionsAttended: nextAttended,
          totalSessions: nextTotal,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          surfaceFirestoreFailure(err, OperationType.UPDATE, `enrollments/${enrollmentId}`, 'Roll call sync failed.')
        );
        setDoc(doc(db, 'attendance', attId), {
          id: attId,
          enrollmentId,
          studentId: target.studentId,
          studentUid: target.studentUid ?? ownerUid,
          courseId: target.courseId,
          lecturerUid: target.lecturerUid ?? ownerUid,
          sessionsAttended: nextAttended,
          totalSessions: nextTotal,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          surfaceFirestoreFailure(err, OperationType.WRITE, `attendance/${attId}`, 'Attendance sync failed.')
        );
      }
    },
    [activeSessionNumbers, currentRollCall, enrollments, firebaseUser, surfaceFirestoreFailure]
  );

  const markAllPresent = useCallback(
    async (courseId: string): Promise<ActionResult> => {
      const roster = enrollments.filter(
        (e) => e.courseId === courseId && e.status === 'enrolled'
      );
      if (roster.length === 0) {
        triggerHaptic('error');
        return { ok: false, error: 'No active enrolled students in this section.' };
      }
      for (const e of roster) {
        markRollCall(courseId, e.id, 'present');
      }
      triggerHaptic('success');
      return { ok: true, message: `Marked ${roster.length} students present.` };
    },
    [enrollments, markRollCall]
  );

  const startLiveSession = useCallback(
    async (
      courseId: string,
      options?: {
        gracePeriodMinutes?: number;
        requireCampusLocation?: boolean;
        campusLat?: number;
        campusLng?: number;
      }
    ): Promise<ActionResult & { session?: LiveAttendanceSession }> => {
      if (!currentUser || (currentUser.role !== 'lecturer' && currentUser.role !== 'admin')) {
        triggerHaptic('error');
        return { ok: false, error: 'Only lecturers or administrators can start live sessions.' };
      }

      const course = courses.find((c) => c.id === courseId);
      if (!course) {
        triggerHaptic('error');
        return { ok: false, error: 'Selected course was not found.' };
      }

      const requireCampusLocation = Boolean(options?.requireCampusLocation);
      let campusLat = options?.campusLat;
      let campusLng = options?.campusLng;

      if (requireCampusLocation && (campusLat === undefined || campusLng === undefined)) {
        const geo = await requestBrowserCoordinates();
        if (!geo.ok) {
          triggerHaptic('error');
          return {
            ok: false,
            error: `Cannot enable Campus Location check: ${geo.error}`,
          };
        }
        campusLat = geo.lat;
        campusLng = geo.lng;
      }

      const nextNum = (activeSessionNumbers[courseId] ?? 17) + 1;
      setActiveSessionNumbers((prev) => ({ ...prev, [courseId]: nextNum }));

      const nowIso = new Date().toISOString();
      const sessionId = sanitizeId(`ses-${courseId}-${nextNum}-${Date.now().toString(36)}`);
      const lecturerUid = firebaseUser
        ? sanitizeId(firebaseUser.uid)
        : course.lecturerUid ?? course.lecturerId ?? currentUser.id;

      const previouslyOpen = liveSessions.filter(
        (s) => s.courseId === courseId && s.isActive
      );

      let keyPair: Awaited<ReturnType<typeof generateSessionSigningKeyPair>>;
      try {
        keyPair = await generateSessionSigningKeyPair();
      } catch {
        triggerHaptic('error');
        return { ok: false, error: 'Web Crypto signing API unavailable in this browser.' };
      }

      cacheLecturerPrivateKey(sessionId, keyPair.privateSigningKey);
      const initialStep = getTimeStep(getAdjustedNowMs());
      const initialVerifier = await buildRollingCodeVerifier({
        sessionId,
        privateSigningKey: keyPair.privateSigningKey,
        step: initialStep,
      }).catch(() => undefined);

      const newSession: LiveAttendanceSession = {
        id: sessionId,
        courseId,
        courseCode: course.code,
        termId: course.termId ?? 'term-2026-fa',
        sessionNumber: nextNum,
        lecturerId: course.lecturerId,
        lecturerUid,
        publicVerifyKey: keyPair.publicVerifyKey,
        ...(initialVerifier ? { codeVerifier: initialVerifier } : {}),
        startedAt: nowIso,
        isActive: true,
        gracePeriodMinutes:
          typeof options?.gracePeriodMinutes === 'number' && options.gracePeriodMinutes >= 0
            ? Math.min(120, Math.round(options.gracePeriodMinutes))
            : 10,
        requireCampusLocation,
        ...(requireCampusLocation && campusLat !== undefined && campusLng !== undefined
          ? {
              campusLat,
              campusLng,
              radiusMeters: DEFAULT_CAMPUS_RADIUS_METERS,
            }
          : {}),
      };

      const prevLiveSessions = liveSessions;
      setLiveSessions((prev) => [
        newSession,
        ...prev.map((s) =>
          s.courseId === courseId && s.isActive
            ? { ...s, isActive: false, endedAt: nowIso }
            : s
        ),
      ]);

      if (firebaseUser) {
        try {
          await Promise.all(
            previouslyOpen.map((openSes) =>
              updateDoc(doc(db, 'sessions', openSes.id), {
                isActive: false,
                endedAt: nowIso,
                updatedAt: serverTimestamp(),
              }).catch(() => undefined)
            )
          );

          await setDoc(doc(db, 'sessions', sessionId), {
            ...newSession,
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'sessions', sessionId, 'private', 'signing'), {
            privateSigningKey: keyPair.privateSigningKey,
            lecturerUid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setLiveSessions(prevLiveSessions);
          surfaceFirestoreFailure(
            err,
            OperationType.CREATE,
            `sessions/${sessionId}`,
            'Could not launch live attendance session.'
          );
          triggerHaptic('error');
          return { ok: false, error: 'Failed to create live attendance session in Firestore.' };
        }
      }

      triggerHaptic('success');
      return {
        ok: true,
        session: newSession,
        message: `Live Session #${nextNum} active for ${course.code} (${newSession.gracePeriodMinutes}m grace${
          requireCampusLocation ? ' · 150m GPS lock' : ''
        }).`,
      };
    },
    [currentUser, courses, activeSessionNumbers, firebaseUser, liveSessions, surfaceFirestoreFailure]
  );

  const endLiveSession = useCallback(
    async (sessionId: string): Promise<ActionResult> => {
      if (!currentUser || (currentUser.role !== 'lecturer' && currentUser.role !== 'admin')) {
        triggerHaptic('error');
        return { ok: false, error: 'Only lecturers or administrators can end sessions.' };
      }

      const target = liveSessions.find((s) => s.id === sessionId);
      if (!target) {
        return { ok: false, error: 'Session not found.' };
      }

      const endedAt = new Date().toISOString();
      const prevSessions = liveSessions;
      setLiveSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, isActive: false, endedAt } : s))
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'sessions', sessionId), {
            isActive: false,
            endedAt,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setLiveSessions(prevSessions);
          surfaceFirestoreFailure(
            err,
            OperationType.UPDATE,
            `sessions/${sessionId}`,
            'Could not close live session.'
          );
          triggerHaptic('error');
          return { ok: false, error: 'Failed to close session in Firestore.' };
        }
      }

      triggerHaptic('medium');
      return { ok: true, message: `Session #${target.sessionNumber} closed.` };
    },
    [currentUser, liveSessions, firebaseUser, surfaceFirestoreFailure]
  );

  const overrideSessionAttendance = useCallback(
    async (
      sessionId: string,
      enrollmentId: string,
      status: RollCallStatus
    ): Promise<ActionResult> => {
      if (!currentUser || (currentUser.role !== 'lecturer' && currentUser.role !== 'admin')) {
        triggerHaptic('error');
        return { ok: false, error: 'Only lecturers can override attendance status.' };
      }

      const session = liveSessions.find((s) => s.id === sessionId);
      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!session || !target) {
        triggerHaptic('error');
        return { ok: false, error: 'Session or student enrollment not found.' };
      }

      const existingRecord = sessionCheckIns.find(
        (r) =>
          r.sessionId === sessionId &&
          (r.enrollmentId === enrollmentId || r.studentId === target.studentId)
      );

      if (existingRecord?.status === status) {
        return { ok: true };
      }

      const countsAsPresent = (st?: RollCallStatus) =>
        st === 'present' || st === 'late' || st === 'excused';

      const prevStatus = existingRecord?.status;
      const nextTotal = !existingRecord ? Math.min(200, target.totalSessions + 1) : target.totalSessions;
      let nextAttended = target.sessionsAttended;
      if (!existingRecord) {
        nextAttended = countsAsPresent(status)
          ? Math.min(nextTotal, target.sessionsAttended + 1)
          : target.sessionsAttended;
      } else if (!countsAsPresent(prevStatus) && countsAsPresent(status)) {
        nextAttended = Math.min(nextTotal, target.sessionsAttended + 1);
      } else if (countsAsPresent(prevStatus) && !countsAsPresent(status)) {
        nextAttended = Math.max(0, target.sessionsAttended - 1);
      }

      const studentUid = target.studentUid ?? target.studentId;
      const lecturerUid =
        session.lecturerUid ??
        target.lecturerUid ??
        (firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id);
      const recordId = existingRecord?.id ?? sanitizeId(`${sessionId}_${studentUid}`);
      const nowIso = new Date().toISOString();

      const updatedRecord: SessionAttendanceRecord = {
        id: recordId,
        sessionId,
        enrollmentId: target.id,
        courseId: session.courseId,
        studentId: target.studentId,
        studentUid,
        lecturerUid,
        status,
        method: 'rollcall',
        checkedInAt: existingRecord?.checkedInAt ?? nowIso,
      };

      const prevCheckIns = sessionCheckIns;
      const prevEnrollments = enrollments;
      const rollKey = `${session.courseId}::${session.sessionNumber}::${target.id}`;
      const prevRollCall = currentRollCall;

      setSessionCheckIns((prev) => {
        const without = prev.filter((r) => r.id !== recordId);
        return [updatedRecord, ...without];
      });
      setCurrentRollCall((prev) => ({ ...prev, [rollKey]: status }));
      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === target.id
            ? { ...enr, sessionsAttended: nextAttended, totalSessions: nextTotal }
            : enr
        )
      );
      triggerHaptic('light');

      if (firebaseUser) {
        try {
          if (existingRecord) {
            await updateDoc(doc(db, 'attendance', recordId), {
              status,
              method: 'rollcall',
              checkedInAt: updatedRecord.checkedInAt,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'attendance', recordId), {
              ...updatedRecord,
              updatedAt: serverTimestamp(),
            });
          }

          await updateDoc(doc(db, 'enrollments', target.id), {
            sessionsAttended: nextAttended,
            totalSessions: nextTotal,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setSessionCheckIns(prevCheckIns);
          setEnrollments(prevEnrollments);
          setCurrentRollCall(prevRollCall);
          surfaceFirestoreFailure(
            err,
            OperationType.WRITE,
            `attendance/${recordId}`,
            'Manual attendance override failed.'
          );
          triggerHaptic('error');
          return { ok: false, error: 'Failed to save attendance override.' };
        }
      }

      return { ok: true, message: `Marked student ${status}.` };
    },
    [
      currentUser,
      liveSessions,
      enrollments,
      sessionCheckIns,
      currentRollCall,
      firebaseUser,
      surfaceFirestoreFailure,
    ]
  );

  const startNewSession = useCallback(
    async (courseId: string): Promise<{ session: AttendanceSession; encodedQr: string }> => {
      const res = await startLiveSession(courseId, {
        gracePeriodMinutes: 10,
        requireCampusLocation: false,
      });
      const course = courses.find((c) => c.id === courseId);
      const live = res.session;
      const sessionObj: AttendanceSession = {
        id: live?.id ?? sanitizeId(`ses-${courseId}-${Date.now()}`),
        courseId,
        lecturerUid: live?.lecturerUid ?? course?.lecturerUid ?? currentUser?.id ?? 'lec-1',
        termId: live?.termId ?? course?.termId ?? 'term-2026-fa',
        sessionNumber: live?.sessionNumber ?? (activeSessionNumbers[courseId] ?? 17),
        date: new Date().toISOString().slice(0, 10),
        status: 'open',
        tokenNonce: live?.id ?? generateSessionSecret(),
        expiresAt: new Date(Date.now() + 15000).toISOString(),
        createdAt: live?.startedAt ?? new Date().toISOString(),
      };
      return {
        session: sessionObj,
        encodedQr: `athena://checkin?s=${encodeURIComponent(sessionObj.id)}`,
      };
    },
    [startLiveSession, courses, currentUser, activeSessionNumbers]
  );

  const checkInWithQr = useCallback(
    async (
      rawPayload: string,
      options?: { coords?: { lat: number; lng: number } | null }
    ): Promise<ActionResult & { status?: 'present' | 'late'; distanceMeters?: number }> => {
      if (!currentUser || currentUser.role !== 'student') {
        triggerHaptic('error');
        return { ok: false, error: 'Only student accounts can check into lectures.' };
      }

      const parsed = parseRollingInput(rawPayload);
      if (parsed.kind === 'invalid') {
        triggerHaptic('error');
        return {
          ok: false,
          error: 'Unrecognized code. Scan the live QR screen or enter the 6-digit rolling code.',
        };
      }

      let matchedSession: LiveAttendanceSession | null = null;
      const checkInMethod: CheckInMethod = parsed.kind === 'qr' ? 'qr' : 'code';

      const enrolledStudentEnrollments = enrollments.filter(
        (e) => e.studentId === currentUser.id && e.status === 'enrolled'
      );
      const enrolledCourseIds = new Set(enrolledStudentEnrollments.map((e) => e.courseId));

      let activeCandidates = liveSessions.filter(
        (s) => s.isActive && enrolledCourseIds.has(s.courseId)
      );

      if (parsed.kind === 'qr') {
        let candidate = liveSessions.find((s) => s.id === parsed.sessionId) ?? null;
        if (!candidate && firebaseUser) {
          try {
            const snap = await getDoc(doc(db, 'sessions', sanitizeId(parsed.sessionId)));
            if (snap.exists()) {
              const data = snap.data();
              candidate = {
                id: snap.id,
                courseId: data.courseId,
                courseCode: data.courseCode,
                termId: data.termId,
                sessionNumber: data.sessionNumber,
                lecturerId: data.lecturerId,
                lecturerUid: data.lecturerUid,
                publicVerifyKey:
                  data.publicVerifyKey && typeof data.publicVerifyKey === 'object'
                    ? (data.publicVerifyKey as JsonWebKey)
                    : undefined,
                codeVerifier:
                  typeof data.codeVerifier === 'string' ? data.codeVerifier : undefined,
                startedAt: data.startedAt,
                endedAt: data.endedAt,
                isActive: Boolean(data.isActive),
                gracePeriodMinutes:
                  typeof data.gracePeriodMinutes === 'number' ? data.gracePeriodMinutes : 10,
                requireCampusLocation: Boolean(data.requireCampusLocation),
                campusLat: typeof data.campusLat === 'number' ? data.campusLat : undefined,
                campusLng: typeof data.campusLng === 'number' ? data.campusLng : undefined,
                radiusMeters: typeof data.radiusMeters === 'number' ? data.radiusMeters : undefined,
              };
            }
          } catch {
            // Closed or missing session
          }
        }
        if (candidate && candidate.isActive && !activeCandidates.some((s) => s.id === candidate!.id)) {
          activeCandidates = [candidate, ...activeCandidates];
        }
      } else if (activeCandidates.length === 0 && firebaseUser) {
        try {
          const snap = await getDocs(
            query(collection(db, 'sessions'), where('isActive', '==', true))
          );
          const fetched: LiveAttendanceSession[] = [];
          snap.forEach((d) => {
            const data = d.data();
            if (enrolledCourseIds.has(data.courseId)) {
              fetched.push({
                id: d.id,
                courseId: data.courseId,
                courseCode: data.courseCode,
                termId: data.termId,
                sessionNumber: data.sessionNumber,
                lecturerId: data.lecturerId,
                lecturerUid: data.lecturerUid,
                publicVerifyKey:
                  data.publicVerifyKey && typeof data.publicVerifyKey === 'object'
                    ? (data.publicVerifyKey as JsonWebKey)
                    : undefined,
                codeVerifier:
                  typeof data.codeVerifier === 'string' ? data.codeVerifier : undefined,
                startedAt: data.startedAt,
                endedAt: data.endedAt,
                isActive: Boolean(data.isActive),
                gracePeriodMinutes:
                  typeof data.gracePeriodMinutes === 'number' ? data.gracePeriodMinutes : 10,
                requireCampusLocation: Boolean(data.requireCampusLocation),
                campusLat: typeof data.campusLat === 'number' ? data.campusLat : undefined,
                campusLng: typeof data.campusLng === 'number' ? data.campusLng : undefined,
                radiusMeters:
                  typeof data.radiusMeters === 'number' ? data.radiusMeters : undefined,
              });
            }
          });
          activeCandidates = fetched;
        } catch {
          // Fall through to no active sessions
        }
      }

      // 1. Primary verification via Express server when reachable (VITE_API_BASE_URL or same-origin)
      let verifiedByServer = false;
      let serverCoordsUsed: { lat: number; lng: number } | null = options?.coords ?? null;
      let serverDistanceMeters: number | undefined;
      let serverStatusHint: 'present' | 'late' | undefined;

      if (firebaseUser) {
        const candidateEnrollments = activeCandidates
          .map((ses) => {
            const enr = enrolledStudentEnrollments.find((e) => e.courseId === ses.courseId);
            return enr ? { sessionId: ses.id, enrollmentId: enr.id } : null;
          })
          .filter((item): item is { sessionId: string; enrollmentId: string } => item !== null);

        const targetSessionNeedsGps =
          parsed.kind === 'qr'
            ? activeCandidates.some((s) => s.id === parsed.sessionId && s.requireCampusLocation)
            : activeCandidates.some((s) => s.requireCampusLocation);

        if (targetSessionNeedsGps && !serverCoordsUsed) {
          const geo = await requestBrowserCoordinates();
          if (!geo.ok) {
            triggerHaptic('error');
            return {
              ok: false,
              error: `Campus location required (150m): ${geo.error}`,
            };
          }
          serverCoordsUsed = { lat: geo.lat, lng: geo.lng };
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch(buildApiUrl('/api/attendance/qr/verify'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              rawPayload,
              candidateEnrollments,
              coords: serverCoordsUsed,
            }),
          });

          const contentType = resp.headers.get('content-type') ?? '';
          if (contentType.includes('application/json') && resp.status !== 404 && resp.status !== 405) {
            const json = (await resp.json()) as {
              ok?: boolean;
              valid?: boolean;
              sessionId?: string;
              status?: 'present' | 'late';
              distanceMeters?: number;
              serverTimeMs?: number;
              error?: string;
              reason?: string;
            };

            if (typeof json.serverTimeMs === 'number') {
              syncServerClockOffset(json.serverTimeMs);
            }

            if (resp.ok && json.ok && json.valid && json.sessionId) {
              matchedSession = activeCandidates.find((s) => s.id === json.sessionId) ?? null;
              if (matchedSession) {
                verifiedByServer = true;
                serverDistanceMeters = json.distanceMeters;
                serverStatusHint = json.status;
              }
            } else if (json.error && resp.status !== 502 && resp.status !== 503 && resp.status !== 504) {
              // If server failed solely because QR was signed by static ECDSA key (no Express when lecturer created/signed),
              // allow static ECDSA/codeVerifier check only if payload verifies against publicVerifyKey/codeVerifier.
              const canTryStaticKey =
                json.reason === 'invalid' &&
                ((parsed.kind === 'qr' &&
                  activeCandidates.some((s) => s.id === parsed.sessionId && s.publicVerifyKey)) ||
                  (parsed.kind === 'code' &&
                    activeCandidates.some((s) => Boolean(s.codeVerifier))));

              if (!canTryStaticKey) {
                triggerHaptic('error');
                return { ok: false, error: json.error };
              }
            }
          }
        } catch {
          // Static Cloudflare / Capacitor APK / offline fallback when Express host is unreachable
        }
      }

      // 2. Seamless Static Fallback Verification (ECDSA P-256 publicVerifyKey + PBKDF2 codeVerifier)
      if (!verifiedByServer) {
        if (parsed.kind === 'qr') {
          const candidate =
            activeCandidates.find((s) => s.id === parsed.sessionId) ??
            liveSessions.find((s) => s.id === parsed.sessionId) ??
            null;

          if (!candidate || !candidate.isActive) {
            triggerHaptic('error');
            return {
              ok: false,
              error: 'This attendance session has closed or is no longer active.',
            };
          }

          if (!candidate.publicVerifyKey) {
            triggerHaptic('error');
            return {
              ok: false,
              error: 'Live verification key unavailable for this session.',
            };
          }

          const verifyRes = await verifyEcdsaRollingQrToken({
            sessionId: candidate.id,
            publicVerifyKey: candidate.publicVerifyKey,
            step: parsed.step,
            sig: parsed.sig,
          });

          if (!verifyRes.ok) {
            triggerHaptic('error');
            return { ok: false, error: verifyRes.message };
          }

          matchedSession = candidate;
        } else {
          if (activeCandidates.length === 0) {
            triggerHaptic('error');
            return {
              ok: false,
              error: 'No active lecture session is open for your enrolled courses.',
            };
          }

          let expiredMessage: string | null = null;
          for (const candidate of activeCandidates) {
            if (candidate.codeVerifier) {
              const verifyRes = await verifyRollingCodeVerifier({
                sessionId: candidate.id,
                codeVerifier: candidate.codeVerifier,
                code6: parsed.code6,
              });
              if (verifyRes.ok) {
                matchedSession = candidate;
                break;
              }
              if (verifyRes.reason === 'expired') {
                expiredMessage = verifyRes.message;
              }
            } else if (!firebaseUser) {
              const cachedPriv = getCachedLecturerPrivateKey(candidate.id);
              if (cachedPriv) {
                const nowStep = getTimeStep(getAdjustedNowMs());
                for (const s of [nowStep, nowStep - 1]) {
                  const expectedCode = await deriveStaticStepCode(cachedPriv, candidate.id, s);
                  if (expectedCode === parsed.code6) {
                    matchedSession = candidate;
                    break;
                  }
                }
                if (matchedSession) break;
              }
            }
          }

          if (!matchedSession) {
            triggerHaptic('error');
            return {
              ok: false,
              error: expiredMessage ?? 'Invalid 6-digit rolling code. Check the live screen.',
            };
          }
        }
      }

      if (!matchedSession) {
        triggerHaptic('error');
        return { ok: false, error: 'Active lecture session could not be verified.' };
      }

      const matchedCourse = courses.find((c) => c.id === matchedSession.courseId);
      const target = enrollments.find(
        (e) =>
          e.studentId === currentUser.id &&
          e.courseId === matchedSession!.courseId &&
          e.status === 'enrolled'
      );

      if (!target) {
        triggerHaptic('error');
        return {
          ok: false,
          error: `You are not actively enrolled in ${matchedCourse?.code ?? matchedSession.courseId}.`,
        };
      }

      const studentUid = firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id;
      const docId = sanitizeId(`${matchedSession.id}_${studentUid}`);

      const alreadyCheckedIn = sessionCheckIns.some(
        (r) =>
          r.id === docId ||
          (r.sessionId === matchedSession!.id && r.studentId === currentUser.id)
      );
      if (alreadyCheckedIn) {
        triggerHaptic('error');
        return {
          ok: false,
          error: `Already Checked In for ${matchedCourse?.code ?? matchedSession.courseId} · Session #${matchedSession.sessionNumber}.`,
        };
      }

      let distanceMeters: number | undefined = serverDistanceMeters;
      if (
        distanceMeters === undefined &&
        matchedSession.requireCampusLocation &&
        matchedSession.campusLat !== undefined &&
        matchedSession.campusLng !== undefined
      ) {
        let coords = serverCoordsUsed ?? options?.coords ?? null;
        if (!coords) {
          const geo = await requestBrowserCoordinates();
          if (!geo.ok) {
            triggerHaptic('error');
            return {
              ok: false,
              error: `Campus location required (150m): ${geo.error}`,
            };
          }
          coords = { lat: geo.lat, lng: geo.lng };
        }

        distanceMeters = haversineDistanceMeters(
          coords.lat,
          coords.lng,
          matchedSession.campusLat,
          matchedSession.campusLng
        );
        const maxRadius = matchedSession.radiusMeters ?? DEFAULT_CAMPUS_RADIUS_METERS;
        if (distanceMeters > maxRadius) {
          triggerHaptic('error');
          return {
            ok: false,
            error: `Outside campus radius (${distanceMeters}m away, max ${maxRadius}m). Ask your lecturer for a manual override.`,
          };
        }
      }

      const adjustedNowMs = getAdjustedNowMs();
      const elapsedMinutes =
        (adjustedNowMs - new Date(matchedSession.startedAt).getTime()) / 60_000;
      const attendanceStatus: 'present' | 'late' =
        serverStatusHint ??
        (elapsedMinutes <= matchedSession.gracePeriodMinutes ? 'present' : 'late');

      const nowIso = new Date(adjustedNowMs).toISOString();
      const lecturerUid =
        matchedSession.lecturerUid ?? target.lecturerUid ?? matchedCourse?.lecturerUid ?? studentUid;

      const newCheckIn: SessionAttendanceRecord = {
        id: docId,
        sessionId: matchedSession.id,
        enrollmentId: target.id,
        courseId: matchedSession.courseId,
        studentId: target.studentId,
        studentUid,
        lecturerUid,
        status: attendanceStatus,
        method: checkInMethod,
        checkedInAt: nowIso,
        ...(distanceMeters !== undefined ? { distanceMeters } : {}),
      };

      const nextTotal = Math.min(200, target.totalSessions + 1);
      const nextAttended = Math.min(nextTotal, target.sessionsAttended + 1);
      const rollKey = `${matchedSession.courseId}::${matchedSession.sessionNumber}::${target.id}`;

      const prevCheckIns = sessionCheckIns;
      const prevEnrollments = enrollments;
      const prevRollCall = currentRollCall;

      setSessionCheckIns((prev) => [newCheckIn, ...prev]);
      setCurrentRollCall((prev) => ({ ...prev, [rollKey]: attendanceStatus }));
      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === target.id
            ? { ...enr, sessionsAttended: nextAttended, totalSessions: nextTotal }
            : enr
        )
      );

      if (firebaseUser) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'attendance', docId), {
            ...newCheckIn,
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'enrollments', target.id), {
            sessionsAttended: nextAttended,
            totalSessions: nextTotal,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          setSessionCheckIns(prevCheckIns);
          setEnrollments(prevEnrollments);
          setCurrentRollCall(prevRollCall);
          triggerHaptic('error');
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('permission') || msg.includes('already')) {
            return {
              ok: false,
              error: 'Already Checked In or session is closed. Ask your lecturer if you need a manual override.',
            };
          }
          surfaceFirestoreFailure(
            err,
            OperationType.CREATE,
            `attendance/${docId}`,
            'QR check-in failed.'
          );
          return { ok: false, error: 'Failed to persist attendance check-in.' };
        }
      }

      triggerHaptic('success');
      const statusLabel = attendanceStatus === 'present' ? 'Present' : 'Late';
      return {
        ok: true,
        status: attendanceStatus,
        distanceMeters,
        message: `Checked in (${statusLabel}) — ${matchedCourse?.code ?? matchedSession.courseId} · Session #${matchedSession.sessionNumber}.`,
      };
    },
    [
      currentUser,
      firebaseUser,
      liveSessions,
      courses,
      enrollments,
      sessionCheckIns,
      currentRollCall,
      surfaceFirestoreFailure,
    ]
  );

  const updateSyllabusCompletion = useCallback(
    (courseId: string, value: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(value)));
      setCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, syllabusCompletion: clamped } : c))
      );

      if (firebaseUser) {
        updateDoc(doc(db, 'courses', courseId), {
          syllabusCompletion: clamped,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${courseId}`, 'Syllabus update failed.')
        );
      }
    },
    [firebaseUser, surfaceFirestoreFailure]
  );

  const updateCourseModules = useCallback(
    async (courseId: string, modules: CourseModule[]): Promise<ActionResult> => {
      const completedCount = modules.filter((m) => m.completed ?? m.published).length;
      const pct = modules.length > 0 ? Math.round((completedCount / modules.length) * 100) : 0;
      const prevCourses = courses;
      setCourses((prev) =>
        prev.map((c) =>
          c.id === courseId ? { ...c, modules, syllabusCompletion: pct } : c
        )
      );
      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'courses', courseId), {
            modules,
            syllabusCompletion: pct,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setCourses(prevCourses);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${courseId}`, 'Module save failed.');
          return { ok: false, error: 'Failed to save course modules.' };
        }
      }
      return { ok: true, message: 'Course modules synchronized.' };
    },
    [courses, firebaseUser, surfaceFirestoreFailure]
  );

  const addCourseDeadline = useCallback(
    async (courseId: string, deadline: Omit<CourseDeadline, 'id'>): Promise<ActionResult> => {
      const target = courses.find((c) => c.id === courseId);
      if (!target) return { ok: false, error: 'Course not found.' };
      const newDeadline: CourseDeadline = {
        id: sanitizeId(`dl-${Date.now()}`),
        ...deadline,
      };
      const nextDeadlines = [...target.deadlines, newDeadline];
      const prevCourses = courses;
      setCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, deadlines: nextDeadlines } : c))
      );
      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'courses', courseId), {
            deadlines: nextDeadlines,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setCourses(prevCourses);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${courseId}`, 'Could not save deadline.');
          return { ok: false, error: 'Failed to save deadline.' };
        }
      }
      return { ok: true, message: `Added deliverable "${deadline.title}".` };
    },
    [courses, firebaseUser, surfaceFirestoreFailure]
  );

  const submitAssignment = useCallback(
    async (
      enrollmentId: string,
      deadlineId: string,
      submissionText: string,
      extra?: SubmitAssignmentInput
    ): Promise<ActionResult> => {
      const trimmed = submissionText.trim();
      if (trimmed.length < 4) {
        triggerHaptic('error');
        return { ok: false, error: 'Please include submission notes or a deliverable link.' };
      }

      const enr = enrollments.find((e) => e.id === enrollmentId);
      if (!enr) {
        triggerHaptic('error');
        return { ok: false, error: 'Enrollment record not found.' };
      }
      const course = courses.find((c) => c.id === enr.courseId);
      const deadline = course?.deadlines.find((d) => d.id === deadlineId);
      const existingSub = submissions.find(
        (s) => s.enrollmentId === enrollmentId && s.deadlineId === deadlineId
      );

      if (existingSub?.status === 'Reviewed') {
        triggerHaptic('error');
        return { ok: false, error: 'Reviewed submissions are locked for grading.' };
      }
      const nextAttempts = (existingSub?.attemptCount ?? 0) + 1;
      const maxAttempts = deadline?.maxAttempts ?? 3;
      if (nextAttempts > maxAttempts) {
        triggerHaptic('error');
        return {
          ok: false,
          error: `Maximum submission attempts (${maxAttempts}) reached for this deliverable.`,
        };
      }

      const subId = existingSub?.id ?? sanitizeId(`sub-${enrollmentId}-${deadlineId}`);
      const nowIso = new Date().toISOString();
      const todayDate = nowIso.slice(0, 10);
      const isLate = Boolean(deadline?.dueDate && todayDate > deadline.dueDate);

      const nextSub: Submission = {
        id: subId,
        enrollmentId,
        studentId: enr.studentId,
        studentUid: enr.studentUid,
        courseId: enr.courseId,
        lecturerUid: enr.lecturerUid,
        deadlineId,
        status: 'Submitted',
        submissionText: trimmed.slice(0, 2000),
        attachmentUrl: extra?.attachmentUrl?.trim().slice(0, 500) || existingSub?.attachmentUrl,
        attachmentName: extra?.attachmentName?.trim().slice(0, 200) || existingSub?.attachmentName,
        attemptCount: nextAttempts,
        isLate,
        lecturerFeedback: existingSub?.lecturerFeedback ?? '',
        submittedAt: nowIso,
        reviewedAt: existingSub?.reviewedAt,
      };

      const prevSubs = submissions;
      setSubmissions((prev) =>
        existingSub ? prev.map((s) => (s.id === subId ? nextSub : s)) : [...prev, nextSub]
      );

      if (firebaseUser) {
        const ownerUid = sanitizeId(firebaseUser.uid);
        try {
          await setDoc(doc(db, 'submissions', subId), {
            id: subId,
            enrollmentId,
            studentId: enr.studentId,
            studentUid: enr.studentUid ?? ownerUid,
            courseId: enr.courseId,
            lecturerUid: enr.lecturerUid ?? ownerUid,
            deadlineId,
            status: 'Submitted',
            submissionText: nextSub.submissionText,
            ...(nextSub.attachmentUrl ? { attachmentUrl: nextSub.attachmentUrl } : {}),
            ...(nextSub.attachmentName ? { attachmentName: nextSub.attachmentName } : {}),
            attemptCount: nextAttempts,
            isLate,
            lecturerFeedback: nextSub.lecturerFeedback,
            submittedAt: nowIso,
            reviewedAt: existingSub?.reviewedAt ?? '',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setSubmissions(prevSubs);
          surfaceFirestoreFailure(err, OperationType.WRITE, `submissions/${subId}`, 'Submission failed.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to submit deliverable.' };
        }
      }

      triggerHaptic('success');
      return {
        ok: true,
        message: isLate
          ? `Late deliverable submitted (attempt ${nextAttempts}/${maxAttempts}).`
          : `Assignment submitted (attempt ${nextAttempts}/${maxAttempts}).`,
      };
    },
    [enrollments, courses, submissions, firebaseUser, surfaceFirestoreFailure]
  );

  const reviewSubmission = useCallback(
    async (
      submissionId: string,
      lecturerFeedback: string,
      rubricScores?: Record<string, number>
    ): Promise<ActionResult> => {
      const trimmed = lecturerFeedback.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please enter feedback notes before saving.' };
      }

      const sub = submissions.find((s) => s.id === submissionId);
      if (!sub) return { ok: false, error: 'Submission not found.' };

      const course = courses.find((c) => c.id === sub.courseId);
      const deadline = course?.deadlines.find((d) => d.id === sub.deadlineId);

      let computedScore: number | undefined;
      if (rubricScores && Object.keys(rubricScores).length > 0) {
        const totalEarned = Object.values(rubricScores).reduce((s, v) => s + v, 0);
        const totalPossible =
          deadline?.rubricCriteria?.reduce((s, rc) => s + rc.maxPoints, 0) || 100;
        computedScore = Math.max(
          0,
          Math.min(100, Math.round((totalEarned / Math.max(1, totalPossible)) * 100))
        );
      }

      const nowIso = new Date().toISOString();
      const prevSubs = submissions;
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                status: 'Reviewed',
                lecturerFeedback: trimmed.slice(0, 2000),
                rubricScores: rubricScores ?? s.rubricScores,
                computedScore: computedScore ?? s.computedScore,
                reviewedAt: nowIso,
              }
            : s
        )
      );

      // Sync rubric computed score to mapped gradebook category
      if (typeof computedScore === 'number' && deadline?.category) {
        updateEnrollmentScore(sub.enrollmentId, deadline.category, computedScore);
      }

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'submissions', submissionId), {
            status: 'Reviewed',
            lecturerFeedback: trimmed.slice(0, 2000),
            ...(rubricScores ? { rubricScores } : {}),
            ...(typeof computedScore === 'number' ? { computedScore } : {}),
            reviewedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setSubmissions(prevSubs);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `submissions/${submissionId}`, 'Review save failed.');
          return { ok: false, error: 'Failed to save submission review.' };
        }
      }

      return {
        ok: true,
        message:
          typeof computedScore === 'number'
            ? `Feedback and ${computedScore}% rubric score synced to Gradebook.`
            : 'Feedback saved and synced to student portal.',
      };
    },
    [submissions, courses, firebaseUser, updateEnrollmentScore, surfaceFirestoreFailure]
  );

  const submitExcusedRequest = useCallback(
    async (input: {
      enrollmentId: string;
      sessionDate: string;
      reason: string;
      attachmentName?: string;
    }): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'student') {
        return { ok: false, error: 'Only students can submit excused absence requests.' };
      }
      if (input.reason.trim().length < 5) {
        return { ok: false, error: 'Please explain the reason for the excused absence.' };
      }
      const enr = enrollments.find((e) => e.id === input.enrollmentId);
      const course = courses.find((c) => c.id === enr?.courseId);
      if (!enr || !course) return { ok: false, error: 'Enrollment not found.' };

      const id = sanitizeId(`exc-${Date.now()}`);
      const nowIso = new Date().toISOString();
      const newReq: ExcusedAbsenceRequest = {
        id,
        enrollmentId: enr.id,
        courseId: course.id,
        courseCode: course.code,
        studentId: currentUser.id,
        studentUid: firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id,
        lecturerUid: enr.lecturerUid ?? course.lecturerUid ?? course.lecturerId,
        sessionDate: input.sessionDate,
        reason: input.reason.trim().slice(0, 1000),
        attachmentName: input.attachmentName?.trim().slice(0, 200),
        status: 'pending',
        createdAt: nowIso,
      };

      const prevReqs = excusedRequests;
      setExcusedRequests((prev) => [newReq, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'excused_requests', id), {
            ...newReq,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setExcusedRequests(prevReqs);
          surfaceFirestoreFailure(err, OperationType.CREATE, `excused_requests/${id}`, 'Request submission failed.');
          return { ok: false, error: 'Failed to submit excused absence request.' };
        }
      }

      return { ok: true, message: `Excused absence request submitted for ${course.code}.` };
    },
    [currentUser, enrollments, courses, excusedRequests, firebaseUser, surfaceFirestoreFailure]
  );

  const reviewExcusedRequest = useCallback(
    async (
      requestId: string,
      decision: 'approved' | 'denied',
      reviewerNote: string
    ): Promise<ActionResult> => {
      const req = excusedRequests.find((r) => r.id === requestId);
      if (!req) return { ok: false, error: 'Excused absence request not found.' };

      const nowIso = new Date().toISOString();
      const prevReqs = excusedRequests;
      setExcusedRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: decision,
                reviewerNote: reviewerNote.trim() || (decision === 'approved' ? 'Excused by instructor.' : 'Not approved.'),
                reviewedAt: nowIso,
              }
            : r
        )
      );

      if (decision === 'approved') {
        const enr = enrollments.find((e) => e.id === req.enrollmentId);
        if (enr) {
          const nextAttended = Math.min(enr.totalSessions, enr.sessionsAttended + 1);
          setEnrollments((prev) =>
            prev.map((e) =>
              e.id === enr.id ? { ...e, sessionsAttended: nextAttended } : e
            )
          );
          if (firebaseUser) {
            updateDoc(doc(db, 'enrollments', enr.id), {
              sessionsAttended: nextAttended,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'excused_requests', requestId), {
            status: decision,
            reviewerNote: reviewerNote.trim() || (decision === 'approved' ? 'Excused by instructor.' : 'Not approved.'),
            reviewedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setExcusedRequests(prevReqs);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `excused_requests/${requestId}`, 'Review save failed.');
          return { ok: false, error: 'Failed to update excused request.' };
        }
      }

      return { ok: true, message: `Excused absence request ${decision}.` };
    },
    [excusedRequests, enrollments, firebaseUser, surfaceFirestoreFailure]
  );

  const enrollInCourse = useCallback(
    async (courseId: string): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'student') {
        return { ok: false, error: 'Only student accounts can enroll in courses.' };
      }
      const course = courses.find((c) => c.id === courseId);
      if (!course) return { ok: false, error: 'Course not found.' };

      // 1. Check active registration holds
      const blockingHold = holds.find(
        (h) => h.studentId === currentUser.id && h.active && h.blocksRegistration
      );
      if (blockingHold) {
        return {
          ok: false,
          error: `Registration blocked by active ${blockingHold.type} hold: ${blockingHold.title}.`,
        };
      }

      // 2. Check existing active or waitlisted enrollment
      const alreadyActive = enrollments.some(
        (e) =>
          e.studentId === currentUser.id &&
          e.courseId === courseId &&
          (e.status === 'enrolled' || e.status === 'waitlisted')
      );
      if (alreadyActive) {
        return { ok: false, error: 'You are already enrolled or waitlisted in this course.' };
      }

      // 3. Check prerequisites (completed or currently enrolled with passing score)
      if (course.prerequisites && course.prerequisites.length > 0) {
        const satisfiedCodes = new Set(
          enrollments
            .filter(
              (e) =>
                e.studentId === currentUser.id &&
                (e.status === 'completed' ||
                  (e.status === 'enrolled' &&
                    e.hasScores !== false &&
                    computeCourseAverage(e.scores) >= thresholds.passGrade))
            )
            .map((e) => courses.find((c) => c.id === e.courseId)?.code)
            .filter(Boolean) as string[]
        );
        const missing = course.prerequisites.filter((reqCode) => !satisfiedCodes.has(reqCode));
        if (missing.length > 0) {
          return {
            ok: false,
            error: `Missing prerequisite(s): ${missing.join(', ')}.`,
          };
        }
      }

      // 4. Check schedule conflicts against active term courses
      const activeStudentEnrollments = enrollments.filter(
        (e) =>
          e.studentId === currentUser.id &&
          e.termId === course.termId &&
          e.status === 'enrolled'
      );
      for (const activeEnr of activeStudentEnrollments) {
        const existingCourse = courses.find((c) => c.id === activeEnr.courseId);
        if (existingCourse && doScheduleSlotsConflict(existingCourse.schedule, course.schedule)) {
          return {
            ok: false,
            error: `Time conflict with ${existingCourse.code} (${existingCourse.title}).`,
          };
        }
      }

      // 5. Check 20-credit semester limit
      const currentCredits = activeStudentEnrollments.reduce((sum, e) => {
        const c = courses.find((item) => item.id === e.courseId);
        return sum + (c?.credits ?? 0);
      }, 0);

      if (currentCredits + course.credits > 20) {
        return {
          ok: false,
          error: `Enrollment exceeds the 20-credit semester cap (${currentCredits} + ${course.credits} credits).`,
        };
      }

      // 6. Seat capacity & Waitlist logic
      const enrolledCount = enrollments.filter(
        (e) => e.courseId === courseId && e.status === 'enrolled'
      ).length;
      const isFull = enrolledCount >= course.maxSeats;
      const existingWaitlistCount = enrollments.filter(
        (e) => e.courseId === courseId && e.status === 'waitlisted'
      ).length;

      const newId = sanitizeId(`enr-${currentUser.id}-${courseId}`);
      const status = isFull ? 'waitlisted' : 'enrolled';
      const waitlistPosition = isFull ? existingWaitlistCount + 1 : undefined;

      const newEnrollment: Enrollment = {
        id: newId,
        studentId: currentUser.id,
        studentUid: firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id,
        courseId,
        lecturerUid: course.lecturerUid ?? course.lecturerId,
        termId: course.termId,
        sectionCode: course.sectionCode,
        status,
        waitlistPosition,
        scores: { midterm: 0, lab: 0, project: 0, final: 0 },
        hasScores: false,
        sessionsAttended: 0,
        totalSessions: 0,
        submissionStatus: {},
      };

      const prevEnrollments = enrollments;
      setEnrollments((prev) => {
        const withoutOldDropped = prev.filter((e) => e.id !== newId);
        return [...withoutOldDropped, newEnrollment];
      });

      if (firebaseUser) {
        const uid = sanitizeId(firebaseUser.uid);
        try {
          await setDoc(doc(db, 'enrollments', newId), {
            id: newId,
            studentId: currentUser.id,
            studentUid: uid,
            courseId,
            lecturerUid: course.lecturerUid ?? course.lecturerId ?? uid,
            termId: course.termId,
            sectionCode: course.sectionCode,
            status,
            waitlistPosition: waitlistPosition ?? 0,
            scores: newEnrollment.scores,
            hasScores: false,
            sessionsAttended: 0,
            totalSessions: 0,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setEnrollments(prevEnrollments);
          surfaceFirestoreFailure(err, OperationType.CREATE, `enrollments/${newId}`, 'Enrollment failed.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to save enrollment.' };
        }
      }

      triggerHaptic('success');
      return {
        ok: true,
        message: isFull
          ? `${course.code} is full. Added to Waitlist Position #${waitlistPosition}.`
          : `Enrolled in ${course.code} — ${course.title}.`,
      };
    },
    [currentUser, courses, holds, enrollments, thresholds, firebaseUser, surfaceFirestoreFailure]
  );

  const dropCourse = useCallback(
    async (enrollmentId: string): Promise<ActionResult> => {
      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!target) return { ok: false, error: 'Enrollment not found.' };

      const course = courses.find((c) => c.id === target.courseId);
      const term = terms.find((t) => t.id === target.termId);
      const today = new Date().toISOString().slice(0, 10);
      const nextStatus =
        term && today > term.addDropDeadline && target.status === 'enrolled'
          ? 'withdrawn'
          : 'dropped';

      const nextLetter = nextStatus === 'withdrawn' ? 'W' : 'DR';
      const prevEnrollments = enrollments;

      // Auto-promote position 1 waitlisted student in local state if an enrolled seat opened
      const firstWaitlisted =
        target.status === 'enrolled'
          ? enrollments
              .filter((e) => e.courseId === target.courseId && e.status === 'waitlisted')
              .sort((a, b) => (a.waitlistPosition ?? 999) - (b.waitlistPosition ?? 999))[0]
          : undefined;

      setEnrollments((prev) =>
        prev.map((e) => {
          if (e.id === enrollmentId) {
            return { ...e, status: nextStatus, letterGrade: nextLetter, waitlistPosition: undefined };
          }
          if (firstWaitlisted && e.id === firstWaitlisted.id) {
            return { ...e, status: 'enrolled', waitlistPosition: undefined };
          }
          return e;
        })
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'enrollments', enrollmentId), {
            status: nextStatus,
            letterGrade: nextLetter,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setEnrollments(prevEnrollments);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `enrollments/${enrollmentId}`, 'Drop failed.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to update enrollment status.' };
        }
      }

      triggerHaptic('heavy');
      return {
        ok: true,
        message: course
          ? nextStatus === 'withdrawn'
            ? `Withdrew from ${course.code} (W recorded on transcript).`
            : `Dropped ${course.code} from your active schedule.`
          : 'Course dropped.',
      };
    },
    [enrollments, courses, terms, firebaseUser, surfaceFirestoreFailure]
  );

  const addCourse = useCallback(
    async (input: AddCourseInput): Promise<ActionResult> => {
      const code = input.code.trim().toUpperCase();
      const title = input.title.trim();
      const termId = input.termId ?? terms.find((t) => t.status === 'active')?.id ?? 'term-2026-fa';
      const sectionCode = input.sectionCode?.trim() || 'SEC-01';
      if (!code || !title) {
        return { ok: false, error: 'Course code and title are required.' };
      }

      // Conflict detection for instructor and rooms within same term
      for (const existingCourse of courses.filter((c) => c.termId === termId && !c.archived)) {
        if (
          existingCourse.lecturerId === input.lecturerId &&
          doScheduleSlotsConflict(existingCourse.schedule, input.schedule)
        ) {
          return {
            ok: false,
            error: `Instructor schedule conflict with ${existingCourse.code} (${existingCourse.sectionCode}).`,
          };
        }
        const roomOverlap = existingCourse.schedule.some((slotA) =>
          input.schedule.some(
            (slotB) =>
              slotA.room.trim().toLowerCase() === slotB.room.trim().toLowerCase() &&
              doScheduleSlotsConflict([slotA], [slotB])
          )
        );
        if (roomOverlap) {
          return {
            ok: false,
            error: `Classroom double-booking conflict with ${existingCourse.code}.`,
          };
        }
      }

      const id = sanitizeId(`crs-${Date.now()}`);
      const lecturer = users.find((u) => u.id === input.lecturerId);
      const ownerUid = firebaseUser ? sanitizeId(firebaseUser.uid) : 'seed';

      const newCourse: Course = {
        id,
        code: code.slice(0, 24),
        title: title.slice(0, 160),
        department: input.department,
        termId,
        sectionCode,
        credits: Math.max(1, Math.min(12, Math.round(input.credits))),
        maxSeats: Math.max(1, Math.min(500, Math.round(input.maxSeats))),
        lecturerId: input.lecturerId,
        lecturerUid: lecturer?.uid ?? lecturer?.id ?? ownerUid,
        syllabusCompletion: 0,
        prerequisites: input.prerequisites ?? [],
        weights: { midterm: 25, lab: 20, project: 25, final: 30 },
        dropLowestLab: false,
        gradesLocked: false,
        archived: false,
        modules: [],
        schedule: input.schedule,
        deadlines: input.deadlines,
      };

      const prevCourses = courses;
      setCourses((prev) => [newCourse, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'courses', id), {
            ...newCourse,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setCourses(prevCourses);
          surfaceFirestoreFailure(err, OperationType.CREATE, `courses/${id}`, 'Failed to add course.');
          return { ok: false, error: 'Failed to create course.' };
        }
      }

      return { ok: true, message: `Added ${code} (${sectionCode}) to catalog.` };
    },
    [courses, terms, users, firebaseUser, surfaceFirestoreFailure]
  );

  const editCourse = useCallback(
    async (input: EditCourseInput): Promise<ActionResult> => {
      const target = courses.find((c) => c.id === input.courseId);
      if (!target) return { ok: false, error: 'Course not found.' };
      const lecturer = users.find((u) => u.id === input.lecturerId);

      // Schedule conflict check excluding self
      for (const other of courses.filter(
        (c) => c.id !== target.id && c.termId === target.termId && !c.archived
      )) {
        if (
          other.lecturerId === input.lecturerId &&
          doScheduleSlotsConflict(other.schedule, input.schedule)
        ) {
          return {
            ok: false,
            error: `Instructor schedule conflict with ${other.code}.`,
          };
        }
      }

      const updated: Course = {
        ...target,
        title: input.title.trim() || target.title,
        department: input.department,
        credits: Math.max(1, Math.min(12, Math.round(input.credits))),
        maxSeats: Math.max(1, Math.min(500, Math.round(input.maxSeats))),
        lecturerId: input.lecturerId,
        lecturerUid: lecturer?.uid ?? lecturer?.id ?? target.lecturerUid,
        sectionCode: input.sectionCode.trim() || target.sectionCode,
        archived: Boolean(input.archived),
        schedule: input.schedule,
      };

      const prevCourses = courses;
      setCourses((prev) => prev.map((c) => (c.id === target.id ? updated : c)));

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'courses', target.id), {
            title: updated.title,
            department: updated.department,
            credits: updated.credits,
            maxSeats: updated.maxSeats,
            lecturerId: updated.lecturerId,
            lecturerUid: updated.lecturerUid,
            sectionCode: updated.sectionCode,
            archived: updated.archived,
            schedule: updated.schedule,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setCourses(prevCourses);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `courses/${target.id}`, 'Course update failed.');
          return { ok: false, error: 'Failed to update course.' };
        }
      }
      return { ok: true, message: `Updated ${target.code} (${updated.sectionCode}).` };
    },
    [courses, users, firebaseUser, surfaceFirestoreFailure]
  );

  const postAnnouncement = useCallback(
    async (input: PostAnnouncementInput): Promise<ActionResult> => {
      if (!currentUser || currentUser.role === 'student') {
        triggerHaptic('error');
        return { ok: false, error: 'Only faculty or administrators can post announcements.' };
      }
      const title = input.title.trim();
      const body = input.body.trim();
      if (title.length < 2 || body.length < 2) {
        triggerHaptic('error');
        return { ok: false, error: 'Title and message body are required.' };
      }

      const id = sanitizeId(`ann-${Date.now()}`);
      const createdAt = new Date().toISOString();
      const authorUid = firebaseUser ? sanitizeId(firebaseUser.uid) : currentUser.id;

      const newAnn: Announcement = {
        id,
        title: title.slice(0, 140),
        body: body.slice(0, 2000),
        authorId: currentUser.id,
        authorUid,
        authorName: currentUser.name,
        authorRole: currentUser.role,
        scope: input.scope,
        targetId: input.targetId || 'all',
        priority: input.priority,
        createdAt,
      };

      const prevAnn = announcements;
      setAnnouncements((prev) => [newAnn, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'announcements', id), {
            id,
            title: newAnn.title,
            body: newAnn.body,
            authorId: newAnn.authorId,
            authorUid,
            authorName: newAnn.authorName,
            authorRole: newAnn.authorRole,
            scope: newAnn.scope,
            targetId: newAnn.targetId,
            priority: newAnn.priority,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setAnnouncements(prevAnn);
          surfaceFirestoreFailure(err, OperationType.CREATE, `announcements/${id}`, 'Failed to publish notice.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to publish announcement.' };
        }
      }

      triggerHaptic('success');
      return { ok: true, message: 'Announcement published.' };
    },
    [currentUser, announcements, firebaseUser, surfaceFirestoreFailure]
  );

  const markAnnouncementRead = useCallback(
    async (announcementId: string) => {
      if (!currentUser) return;
      const key = `${currentUser.id}::${announcementId}`;
      setReadIdsList((prev) => (prev.includes(key) ? prev : [...prev, key]));

      if (firebaseUser) {
        const uid = sanitizeId(firebaseUser.uid);
        try {
          await setDoc(doc(db, 'announcements', announcementId, 'reads', uid), {
            userId: uid,
            readAt: serverTimestamp(),
          });
        } catch {
          // Ignore duplicate read receipt writes
        }
      }
    },
    [currentUser, firebaseUser]
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput): Promise<ActionResult> => {
      if (!currentUser) {
        triggerHaptic('error');
        return { ok: false, error: 'No active user session.' };
      }
      const name = input.name.trim();
      if (!name) {
        triggerHaptic('error');
        return { ok: false, error: 'Display name cannot be empty.' };
      }

      const prevUser = currentUser;
      const updated: User = {
        ...currentUser,
        name: name.slice(0, 120),
        department: input.department,
        phone: input.phone.trim().slice(0, 40),
        bio: input.bio.trim().slice(0, 400),
      };

      setCurrentUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));

      if (firebaseUser) {
        const authUid = sanitizeId(firebaseUser.uid);
        try {
          await setDoc(
            doc(db, 'users', authUid),
            {
              uid: authUid,
              email: updated.email,
              name: updated.name,
              role: updated.role,
              department: updated.department,
              academicId: updated.academicId,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          const pubSnap = await getDoc(doc(db, 'users_public', authUid));
          if (pubSnap.exists()) {
            await updateDoc(doc(db, 'users_public', authUid), {
              name: updated.name,
              department: updated.department,
              bio: updated.bio ?? '',
              updatedAt: serverTimestamp(),
            });
          }
          const privSnap = await getDoc(doc(db, 'users_private', authUid));
          if (privSnap.exists()) {
            await updateDoc(doc(db, 'users_private', authUid), {
              phone: updated.phone ?? '',
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          setCurrentUser(prevUser);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `users/${authUid}`, 'Failed to save profile.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to save profile.' };
        }
      }

      triggerHaptic('success');
      return { ok: true, message: 'Profile changes saved.' };
    },
    [currentUser, firebaseUser, surfaceFirestoreFailure]
  );

  const updateUserPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<ActionResult> => {
      if (!currentUser) {
        triggerHaptic('error');
        return { ok: false, error: 'No active user session.' };
      }
      if (!currentPassword.trim()) {
        triggerHaptic('error');
        return { ok: false, error: 'Please enter your current password.' };
      }
      if (newPassword.trim().length < 8) {
        triggerHaptic('error');
        return { ok: false, error: 'New password must be at least 8 characters.' };
      }

      const nowIso = new Date().toISOString();

      if (firebaseUser && auth.currentUser?.email) {
        const hasPasswordProvider = auth.currentUser.providerData.some(
          (p) => p.providerId === 'password'
        );
        if (hasPasswordProvider) {
          try {
            const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
            await reauthenticateWithCredential(auth.currentUser, cred);
            await firebaseUpdatePassword(auth.currentUser, newPassword);
          } catch (error) {
            triggerHaptic('error');
            return {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to update Firebase Auth password.',
            };
          }
        }

        const authUid = sanitizeId(firebaseUser.uid);
        try {
          const privSnap = await getDoc(doc(db, 'users_private', authUid));
          if (privSnap.exists()) {
            await updateDoc(doc(db, 'users_private', authUid), {
              passwordUpdatedAt: nowIso,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-fatal metadata update
        }
      }

      const updated: User = { ...currentUser, passwordUpdatedAt: nowIso };
      setCurrentUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));

      triggerHaptic('success');
      return { ok: true, message: 'Security credentials updated.' };
    },
    [currentUser, firebaseUser]
  );

  const addUser = useCallback(
    async (input: AddUserInput): Promise<AddUserResult> => {
      const trimmedEmail = input.email.trim().toLowerCase();
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Full name is required.' };
      }
      const inferredRole = parseRoleFromEmail(trimmedEmail);
      if (!inferredRole) {
        return {
          ok: false,
          error: 'Email must include @student, @lecturer, or @admin to assign a system role.',
        };
      }
      if (users.some((u) => u.email.toLowerCase() === trimmedEmail)) {
        return { ok: false, error: 'A user with this institutional email already exists.' };
      }

      const id = sanitizeId(`${inferredRole.slice(0, 3)}-${Date.now()}`);
      const prefix =
        inferredRole === 'student' ? 'STU' : inferredRole === 'lecturer' ? 'FAC' : 'ADM';
      const ownerUid = firebaseUser ? sanitizeId(firebaseUser.uid) : id;

      const newUser: User = {
        id,
        uid: id,
        name: trimmedName,
        email: trimmedEmail,
        role: inferredRole,
        department: input.department,
        academicId: `${prefix}-${Math.floor(2500 + Math.random() * 500)}`,
        creditsCompleted: inferredRole === 'student' ? 48 : undefined,
        bio: '',
        phone: '',
      };

      const prevUsers = users;
      setUsers((prev) => [newUser, ...prev]);

      if (firebaseUser) {
        const cKey = emailToClaimKey(trimmedEmail);
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'pending_claims', cKey), {
            id: cKey,
            email: trimmedEmail,
            userId: id,
            name: newUser.name,
            role: newUser.role,
            department: newUser.department,
            academicId: newUser.academicId,
            creditsCompleted: newUser.creditsCompleted ?? 0,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users_public', id), {
            id,
            uid: id,
            name: newUser.name,
            role: newUser.role,
            department: newUser.department,
            academicId: newUser.academicId,
            creditsCompleted: newUser.creditsCompleted ?? 0,
            bio: '',
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users_private', id), {
            id,
            ownerUid,
            email: newUser.email,
            phone: '',
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          setUsers(prevUsers);
          surfaceFirestoreFailure(err, OperationType.WRITE, `users_public/${id}`, 'Failed to add user.');
          return { ok: false, error: 'Failed to provision user in Firestore.' };
        }
      }

      await appendAuditEntry(
        'USER_PROVISIONED',
        id,
        `${newUser.name} (${newUser.email})`,
        'None',
        newUser.role,
        'Manual user provisioning'
      );
      return { ok: true, user: newUser };
    },
    [users, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const updateUserRole = useCallback(
    async (userId: string, role: Role): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can modify user roles.' };
      }
      const target = users.find((u) => u.id === userId || u.uid === userId);
      if (!target) return { ok: false, error: 'User record not found.' };
      if (
        (target.id === currentUser.id || (target.uid && target.uid === currentUser.uid)) &&
        role !== 'admin'
      ) {
        return { ok: false, error: 'Cannot demote your own active administrator session.' };
      }
      if (target.role === role) {
        return { ok: true, message: `${target.name} is already assigned to ${role}.` };
      }

      const prevRole = target.role;
      const prevUsers = users;
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, role } : u)));

      if (firebaseUser) {
        try {
          const authTargetUid = target.uid && target.uid !== target.id ? target.uid : target.id;
          const userSnap = await getDoc(doc(db, 'users', authTargetUid));
          if (userSnap.exists()) {
            await setDoc(
              doc(db, 'users', authTargetUid),
              {
                uid: authTargetUid,
                email: target.email,
                name: target.name,
                role,
                department: target.department,
                academicId: target.academicId,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
            if (role === 'admin') {
              await setDoc(doc(db, 'admins', authTargetUid), {
                uid: authTargetUid,
                email: target.email,
                createdAt: serverTimestamp(),
              });
            }
          }
          const cKey = emailToClaimKey(target.email);
          const claimSnap = await getDoc(doc(db, 'pending_claims', cKey));
          if (claimSnap.exists()) {
            await updateDoc(doc(db, 'pending_claims', cKey), {
              role,
              updatedAt: serverTimestamp(),
            });
          }
          const pubSnap = await getDoc(doc(db, 'users_public', target.id));
          if (pubSnap.exists()) {
            await updateDoc(doc(db, 'users_public', target.id), {
              role,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          setUsers(prevUsers);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `users/${target.id}`, 'Role update failed.');
          return { ok: false, error: 'Failed to persist role change.' };
        }
      }

      await appendAuditEntry(
        'ROLE_CHANGED',
        target.id,
        `${target.name} (${target.email})`,
        prevRole,
        role,
        'Administrator role assignment update'
      );
      return { ok: true, message: `Updated ${target.name}'s role to ${role}.` };
    },
    [currentUser, users, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const bulkImportUsers = useCallback(
    async (rows: ParsedUserRow[]): Promise<BulkImportSummary> => {
      let importedCount = 0;
      for (const row of rows) {
        const res = await addUser({
          name: row.name,
          email: row.email,
          department: row.department,
        });
        if (res.ok) importedCount += 1;
      }
      return {
        ok: importedCount > 0,
        importedCount,
        message: `Imported ${importedCount} of ${rows.length} validated user rows.`,
        error: importedCount === 0 ? 'No new users imported (check duplicates).' : undefined,
      };
    },
    [addUser]
  );

  const bulkImportCourses = useCallback(
    async (rows: ParsedCourseRow[]): Promise<BulkImportSummary> => {
      let importedCount = 0;
      const defaultLec = users.find((u) => u.role === 'lecturer')?.id ?? 'lec-1';
      for (const row of rows) {
        const lecLookup = (row.lecturerEmailOrId ?? row.lecturerEmail ?? '').toLowerCase();
        const matchedLec = users.find(
          (u) => u.role === 'lecturer' && (u.id === lecLookup || u.email.toLowerCase() === lecLookup)
        );
        const res = await addCourse({
          code: row.code,
          title: row.title,
          department: row.department,
          credits: row.credits,
          maxSeats: row.maxSeats,
          lecturerId: matchedLec?.id ?? defaultLec,
          schedule: [
            { day: 'Mon', startTime: '09:00', endTime: '10:30', room: 'Hall B-101' },
          ],
          deadlines: [],
        });
        if (res.ok) importedCount += 1;
      }
      return {
        ok: importedCount > 0,
        importedCount,
        message: `Imported ${importedCount} of ${rows.length} validated courses.`,
        error: importedCount === 0 ? 'No courses imported (check code/conflict rules).' : undefined,
      };
    },
    [users, addCourse]
  );

  const payInvoice = useCallback(
    async (invoiceId: string): Promise<ActionResult> => {
      const target = invoices.find((i) => i.id === invoiceId);
      if (!target) return { ok: false, error: 'Invoice not found.' };
      if (target.status !== 'due') {
        return { ok: false, error: 'Only outstanding invoices can be paid.' };
      }
      const paidAt = new Date().toISOString().slice(0, 10);
      const receiptNumber = `RCP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const prevInvoices = invoices;

      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === invoiceId
            ? { ...inv, status: 'paid', paidAt, receiptNumber }
            : inv
        )
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'financial_invoices', invoiceId), {
            status: 'paid',
            paidAt,
            receiptNumber,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setInvoices(prevInvoices);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `financial_invoices/${invoiceId}`, 'Payment update failed.');
          triggerHaptic('error');
          return { ok: false, error: 'Failed to record payment.' };
        }
      }
      triggerHaptic('success');
      return { ok: true, message: `Payment recorded. Receipt ${receiptNumber}.` };
    },
    [invoices, firebaseUser, surfaceFirestoreFailure]
  );

  const placeHold = useCallback(
    async (input: PlaceHoldInput): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can place institutional holds.' };
      }
      const student = users.find((u) => u.id === input.studentId);
      if (!student) return { ok: false, error: 'Student not found.' };

      const id = sanitizeId(`hold-${Date.now()}`);
      const nowIso = new Date().toISOString();
      const newHold: Hold = {
        id,
        studentId: student.id,
        studentUid: student.uid ?? student.id,
        type: input.type,
        title: input.title.trim().slice(0, 140),
        reason: input.reason.trim().slice(0, 500),
        blocksRegistration: input.blocksRegistration,
        blocksTranscript: input.blocksTranscript,
        active: true,
        placedBy: currentUser.name,
        placedAt: nowIso,
      };
      const prevHolds = holds;
      setHolds((prev) => [newHold, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'holds', id), {
            ...newHold,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setHolds(prevHolds);
          surfaceFirestoreFailure(err, OperationType.CREATE, `holds/${id}`, 'Failed to place hold.');
          return { ok: false, error: 'Failed to place hold.' };
        }
      }
      await appendAuditEntry(
        'HOLD_PLACED',
        student.id,
        `${student.name} (${newHold.title})`,
        'Clear',
        'Active Hold',
        newHold.reason
      );
      triggerHaptic('heavy');
      return { ok: true, message: `Placed ${newHold.type} hold on ${student.name}.` };
    },
    [currentUser, users, holds, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const resolveHold = useCallback(
    async (holdId: string, resolutionNote: string): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can release institutional holds.' };
      }
      const target = holds.find((h) => h.id === holdId);
      if (!target) return { ok: false, error: 'Hold record not found.' };

      const nowIso = new Date().toISOString();
      const prevHolds = holds;
      setHolds((prev) =>
        prev.map((h) =>
          h.id === holdId
            ? { ...h, active: false, resolvedAt: nowIso, resolvedBy: currentUser.name }
            : h
        )
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'holds', holdId), {
            active: false,
            resolvedAt: nowIso,
            resolvedBy: currentUser.name,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setHolds(prevHolds);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `holds/${holdId}`, 'Hold release failed.');
          return { ok: false, error: 'Failed to release hold.' };
        }
      }
      await appendAuditEntry(
        'HOLD_RESOLVED',
        target.studentId,
        target.title,
        'Active Hold',
        'Resolved',
        resolutionNote.trim() || 'Cleared by registrar'
      );
      return { ok: true, message: `Released hold "${target.title}".` };
    },
    [currentUser, holds, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const overrideGrade = useCallback(
    async (
      enrollmentId: string,
      newScores: AssessmentScores,
      reason: string
    ): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can issue official grade overrides.' };
      }
      if (reason.trim().length < 5) {
        return { ok: false, error: 'A documented reason (min 5 chars) is required for grade overrides.' };
      }
      const enr = enrollments.find((e) => e.id === enrollmentId);
      if (!enr) return { ok: false, error: 'Enrollment not found.' };
      const course = courses.find((c) => c.id === enr.courseId);
      const student = users.find((u) => u.id === enr.studentId);

      const previousScores = enr.scores;
      const clamped: AssessmentScores = {
        midterm: Math.max(0, Math.min(100, Math.round(newScores.midterm))),
        lab: Math.max(0, Math.min(100, Math.round(newScores.lab))),
        project: Math.max(0, Math.min(100, Math.round(newScores.project))),
        final: Math.max(0, Math.min(100, Math.round(newScores.final))),
      };
      const nextAvg = computeCourseAverage(clamped, course?.weights);
      const nextLetter = scoreToLetterGrade(nextAvg);
      const ovId = sanitizeId(`ov-${Date.now()}`);
      const nowIso = new Date().toISOString();

      const newOverride: GradeOverride = {
        id: ovId,
        enrollmentId,
        studentId: enr.studentId,
        studentUid: enr.studentUid ?? enr.studentId,
        courseId: enr.courseId,
        previousScores,
        newScores: clamped,
        reason: reason.trim(),
        actorId: currentUser.id,
        actorName: currentUser.name,
        createdAt: nowIso,
      };

      const prevEnrollments = enrollments;
      setEnrollments((prev) =>
        prev.map((e) =>
          e.id === enrollmentId
            ? { ...e, scores: clamped, hasScores: true, letterGrade: nextLetter }
            : e
        )
      );
      setGradeOverrides((prev) => [newOverride, ...prev]);

      if (firebaseUser) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'enrollments', enrollmentId), {
            scores: clamped,
            hasScores: true,
            letterGrade: nextLetter,
            updatedAt: serverTimestamp(),
          });
          batch.set(
            doc(db, 'grades', sanitizeId(`grd-${enrollmentId}`)),
            {
              scores: clamped,
              average: nextAvg,
              letterGrade: nextLetter,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          batch.set(doc(db, 'grade_overrides', ovId), {
            ...newOverride,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          setEnrollments(prevEnrollments);
          surfaceFirestoreFailure(err, OperationType.WRITE, `grade_overrides/${ovId}`, 'Grade override failed.');
          return { ok: false, error: 'Failed to persist grade override.' };
        }
      }

      await appendAuditEntry(
        'GRADE_OVERRIDE',
        enr.id,
        `${student?.name ?? enr.studentId} · ${course?.code ?? enr.courseId}`,
        `Avg ${computeCourseAverage(previousScores, course?.weights)} (${scoreToLetterGrade(computeCourseAverage(previousScores, course?.weights))})`,
        `Avg ${nextAvg} (${nextLetter})`,
        reason.trim()
      );
      triggerHaptic('success');
      return { ok: true, message: `Official grade override recorded (${nextAvg}% · ${nextLetter}).` };
    },
    [currentUser, enrollments, courses, users, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const advanceApplication = useCallback(
    async (
      applicationId: string,
      nextStatus: AdmissionStatus,
      notes?: string
    ): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can advance admissions records.' };
      }
      const app = admissions.find((a) => a.id === applicationId);
      if (!app) return { ok: false, error: 'Application not found.' };

      let provisionedUserId = app.provisionedUserId;
      if (nextStatus === 'Enrolled' && !provisionedUserId) {
        const res = await addUser({
          name: app.applicantName,
          email: app.email.includes('@student') ? app.email : `${app.email.split('@')[0]}@student.edu`,
          department: app.department,
        });
        if (res.ok && res.user) {
          provisionedUserId = res.user.id;
        }
      }

      const prevStatus = app.status;
      const prevApps = admissions;
      setAdmissions((prev) =>
        prev.map((a) =>
          a.id === applicationId
            ? {
                ...a,
                status: nextStatus,
                reviewedBy: currentUser.name,
                provisionedUserId,
                notes: notes !== undefined ? notes : a.notes,
              }
            : a
        )
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'admissions', applicationId), {
            status: nextStatus,
            reviewedBy: currentUser.name,
            ...(provisionedUserId ? { provisionedUserId } : {}),
            ...(notes !== undefined ? { notes } : {}),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setAdmissions(prevApps);
          surfaceFirestoreFailure(err, OperationType.UPDATE, `admissions/${applicationId}`, 'Admission update failed.');
          return { ok: false, error: 'Failed to update application.' };
        }
      }

      await appendAuditEntry(
        'ADMISSION_STAGE',
        applicationId,
        app.applicantName,
        prevStatus,
        nextStatus,
        notes || `Moved application to ${nextStatus}`
      );
      return {
        ok: true,
        message:
          nextStatus === 'Enrolled'
            ? `${app.applicantName} enrolled and provisioned into institutional directory.`
            : `Application moved to ${nextStatus}.`,
      };
    },
    [currentUser, admissions, addUser, firebaseUser, surfaceFirestoreFailure, appendAuditEntry]
  );

  const updateThresholds = useCallback(
    (partial: Partial<ThresholdConfig>) => {
      setThresholds((prev) => {
        const next = { ...prev, ...partial };
        if (next.passGrade >= next.goodGrade) {
          if (partial.passGrade !== undefined) {
            next.passGrade = Math.max(0, next.goodGrade - 5);
          } else {
            next.goodGrade = Math.min(100, next.passGrade + 5);
          }
        }
        if (next.passAttendance >= next.goodAttendance) {
          if (partial.passAttendance !== undefined) {
            next.passAttendance = Math.max(0, next.goodAttendance - 5);
          } else {
            next.goodAttendance = Math.min(100, next.passAttendance + 5);
          }
        }

        if (firebaseUser) {
          setDoc(doc(db, 'settings', 'thresholds'), {
            ...next,
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            surfaceFirestoreFailure(err, OperationType.WRITE, 'settings/thresholds', 'Settings update failed.')
          );
        }
        return next;
      });
    },
    [firebaseUser, surfaceFirestoreFailure]
  );

  const resetThresholds = useCallback(() => {
    setThresholds(DEFAULT_THRESHOLDS);
    if (firebaseUser) {
      setDoc(doc(db, 'settings', 'thresholds'), {
        ...DEFAULT_THRESHOLDS,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        surfaceFirestoreFailure(err, OperationType.WRITE, 'settings/thresholds', 'Settings reset failed.')
      );
    }
  }, [firebaseUser, surfaceFirestoreFailure]);

  const readAnnouncementIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentUser) return set;
    const prefix = `${currentUser.id}::`;
    for (const item of readIdsList) {
      if (item.startsWith(prefix)) {
        set.add(item.slice(prefix.length));
      }
    }
    return set;
  }, [readIdsList, currentUser]);

  const userRole = currentUser?.role ?? null;
  const dockContextValue = useMemo<AcademicDockContextValue>(
    () => ({ userRole, activeRoute, navigate }),
    [userRole, activeRoute, navigate]
  );

  return (
    <AcademicContext.Provider
      value={{
        currentUser,
        firebaseUser,
        cloudSyncStatus,
        isLoadingData,
        activeRoute,
        darkMode,
        hapticsEnabled,
        lastErrorBanner,
        clearErrorBanner,
        pendingGradebookTarget,
        clearPendingGradebookTarget,
        openGradebookFor,
        terms,
        users,
        courses,
        enrollments,
        submissions,
        attendanceSessions,
        attendanceReceipts,
        liveSessions,
        sessionCheckIns,
        excusedRequests,
        invoices,
        holds,
        admissions,
        gradeOverrides,
        auditLogs,
        announcements,
        readAnnouncementIds,
        thresholds,
        activeSessionNumbers,
        currentRollCall,
        signInWithEmail,
        registerWithEmail,
        resetPassword,
        signInWithGoogle,
        enterSandbox,
        switchPersona,
        logout,
        navigate,
        toggleDarkMode,
        toggleHaptics,
        createTerm,
        updateTerm,
        updateEnrollmentScore,
        lockCourseGrades,
        updateCourseWeights,
        markRollCall,
        markAllPresent,
        checkInWithQr,
        startNewSession,
        startLiveSession,
        endLiveSession,
        overrideSessionAttendance,
        updateSyllabusCompletion,
        updateCourseModules,
        addCourseDeadline,
        submitAssignment,
        reviewSubmission,
        submitExcusedRequest,
        reviewExcusedRequest,
        enrollInCourse,
        dropCourse,
        addCourse,
        editCourse,
        postAnnouncement,
        markAnnouncementRead,
        updateProfile,
        updateUserPassword,
        addUser,
        updateUserRole,
        bulkImportUsers,
        bulkImportCourses,
        payInvoice,
        placeHold,
        resolveHold,
        overrideGrade,
        advanceApplication,
        updateThresholds,
        resetThresholds,
      }}
    >
      <AcademicDockContext.Provider value={dockContextValue}>
        {children}
      </AcademicDockContext.Provider>
    </AcademicContext.Provider>
  );
}

export function useAcademic() {
  const ctx = useContext(AcademicContext);
  if (!ctx) throw new Error('useAcademic must be used inside AcademicProvider');
  return ctx;
}

export function useAcademicDock() {
  const ctx = useContext(AcademicDockContext);
  if (!ctx) throw new Error('useAcademicDock must be used inside AcademicProvider');
  return ctx;
}
