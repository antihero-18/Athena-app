import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  EmailAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithPopup,
  signOut,
  updatePassword as firebaseUpdatePassword,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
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
  SEED_ANNOUNCEMENTS,
  SEED_COURSES,
  SEED_ENROLLMENTS,
  SEED_SUBMISSIONS,
  SEED_USERS,
} from '../data/seedData';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../firebase';
import {
  Announcement,
  AnnouncementPriority,
  AnnouncementScope,
  AssessmentScores,
  Course,
  CourseDeadline,
  Department,
  Enrollment,
  Role,
  ScheduleSlot,
  Submission,
  ThresholdConfig,
  User,
} from '../types/academic';
import { computeCourseAverage, DEFAULT_THRESHOLDS } from '../utils/metrics';

export type RollCallStatus = 'present' | 'absent';
export type CloudSyncStatus = 'local' | 'syncing' | 'connected';

interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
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
  credits: number;
  maxSeats: number;
  lecturerId: string;
  schedule: ScheduleSlot[];
  deadlines: CourseDeadline[];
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

interface AcademicContextValue {
  currentUser: User | null;
  firebaseUser: FirebaseUser | null;
  cloudSyncStatus: CloudSyncStatus;
  isLoadingData: boolean;
  activeRoute: string;
  darkMode: boolean;
  users: User[];
  courses: Course[];
  enrollments: Enrollment[];
  submissions: Submission[];
  announcements: Announcement[];
  readAnnouncementIds: Set<string>;
  thresholds: ThresholdConfig;
  activeSessionNumbers: Record<string, number>;
  currentRollCall: Record<string, RollCallStatus>;
  login: (email: string, password: string) => ActionResult;
  signInWithGoogle: () => Promise<ActionResult>;
  switchPersona: (email: string) => void;
  logout: () => Promise<void>;
  navigate: (route: string) => void;
  toggleDarkMode: (event?: React.MouseEvent<HTMLElement>) => void;
  updateEnrollmentScore: (
    enrollmentId: string,
    field: keyof AssessmentScores,
    value: number
  ) => void;
  markRollCall: (courseId: string, enrollmentId: string, status: RollCallStatus) => void;
  checkInWithQr: (rawPayload: string) => Promise<ActionResult>;
  startNewSession: (courseId: string) => void;
  updateSyllabusCompletion: (courseId: string, value: number) => void;
  toggleSubmissionStatus: (enrollmentId: string, deadlineId: string) => void;
  submitAssignment: (
    enrollmentId: string,
    deadlineId: string,
    submissionText: string
  ) => Promise<ActionResult>;
  reviewSubmission: (
    submissionId: string,
    lecturerFeedback: string
  ) => Promise<ActionResult>;
  enrollInCourse: (courseId: string) => Promise<ActionResult>;
  dropCourse: (enrollmentId: string) => Promise<ActionResult>;
  addCourse: (input: AddCourseInput) => Promise<ActionResult>;
  postAnnouncement: (input: PostAnnouncementInput) => Promise<ActionResult>;
  markAnnouncementRead: (announcementId: string) => Promise<void>;
  updateProfile: (input: UpdateProfileInput) => Promise<ActionResult>;
  updateUserPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<ActionResult>;
  addUser: (input: AddUserInput) => Promise<AddUserResult>;
  updateUserRole: (userId: string, role: Role) => Promise<ActionResult>;
  updateThresholds: (partial: Partial<ThresholdConfig>) => void;
  resetThresholds: () => void;
}

const AcademicContext = createContext<AcademicContextValue | null>(null);

const LOCAL_STORAGE_KEY = 'ethos_academic_state_v2';
const BOOTSTRAPPED_ADMIN_EMAIL = 'edo.niyakha@gmail.com';

export function parseRoleFromEmail(email: string): Role | null {
  const lower = email.trim().toLowerCase();
  if (lower.includes('@student')) return 'student';
  if (lower.includes('@lecturer')) return 'lecturer';
  if (lower.includes('@admin')) return 'admin';
  return null;
}

function resolveInitialFirebaseRole(email: string, emailVerified: boolean): Role {
  const lower = email.trim().toLowerCase();
  if (emailVerified && lower === BOOTSTRAPPED_ADMIN_EMAIL) return 'admin';
  const parsed = parseRoleFromEmail(lower);
  if (parsed === 'lecturer') return 'lecturer';
  return 'student';
}

function isRouteAllowedForRole(route: string, role: Role): boolean {
  return route.startsWith(`/${role}/`);
}

function getDefaultRouteForRole(role: Role): string {
  if (role === 'student') return '/student/overview';
  if (role === 'lecturer') return '/lecturer/overview';
  return '/admin/overview';
}

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] || 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return clean || `id-${Date.now()}`;
}

interface PersistedLocalState {
  users: User[];
  courses: Course[];
  enrollments: Enrollment[];
  submissions: Submission[];
  announcements: Announcement[];
  readIds: string[];
  thresholds: ThresholdConfig;
  darkMode: boolean;
}

function loadLocalState(): PersistedLocalState | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedLocalState;
  } catch {
    return null;
  }
}

export function AcademicProvider({ children }: { children: React.ReactNode }) {
  const initialLocal = typeof window !== 'undefined' ? loadLocalState() : null;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authRoleFromDb, setAuthRoleFromDb] = useState<Role | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local');
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [activeRoute, setActiveRoute] = useState<string>('/');
  const [darkMode, setDarkMode] = useState<boolean>(initialLocal?.darkMode ?? false);

  const [users, setUsers] = useState<User[]>(initialLocal?.users ?? SEED_USERS);
  const [courses, setCourses] = useState<Course[]>(initialLocal?.courses ?? SEED_COURSES);
  const [enrollments, setEnrollments] = useState<Enrollment[]>(
    initialLocal?.enrollments ?? SEED_ENROLLMENTS
  );
  const [submissions, setSubmissions] = useState<Submission[]>(
    initialLocal?.submissions ?? SEED_SUBMISSIONS
  );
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

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Persist local state fallback continuously
  useEffect(() => {
    try {
      const payload: PersistedLocalState = {
        users,
        courses,
        enrollments,
        submissions,
        announcements,
        readIds: readIdsList,
        thresholds,
        darkMode,
      };
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [users, courses, enrollments, submissions, announcements, readIdsList, thresholds, darkMode]);

  // Test Firestore connectivity on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Ensure authoritative users/{uid} document exists on first sign-in and read role from Firestore
  const ensureUserRoleDoc = useCallback(
    async (fbUser: FirebaseUser): Promise<{ role: Role; userRecord: User }> => {
      const uid = sanitizeId(fbUser.uid);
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
          const record: User = {
            id: uid,
            uid,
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
            creditsCompleted: dbRole === 'student' ? 64 : undefined,
          };
          return { role: dbRole, userRecord: record };
        }

        const initialRole = resolveInitialFirebaseRole(email, fbUser.emailVerified);
        const displayName = (
          fbUser.displayName || formatNameFromEmail(email)
        ).slice(0, 120);
        const academicId =
          initialRole === 'admin'
            ? 'ADM-001'
            : initialRole === 'lecturer'
            ? `FAC-${Math.floor(200 + Math.random() * 90)}`
            : `STU-${Math.floor(2500 + Math.random() * 400)}`;

        await setDoc(userRef, {
          uid,
          email,
          name: displayName,
          role: initialRole,
          department: 'Computer Science',
          academicId,
          updatedAt: serverTimestamp(),
        });

        // Keep public/private directory mirrors initialized for this user
        const pubSnap = await getDoc(doc(db, 'users_public', uid));
        if (!pubSnap.exists()) {
          await setDoc(doc(db, 'users_public', uid), {
            id: uid,
            uid,
            name: displayName,
            role: initialRole,
            department: 'Computer Science',
            academicId,
            creditsCompleted: initialRole === 'student' ? 64 : 0,
            bio: `ETHOS Academic ${initialRole}.`,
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

        return {
          role: initialRole,
          userRecord: {
            id: uid,
            uid,
            name: displayName,
            email,
            role: initialRole,
            department: 'Computer Science',
            academicId,
            creditsCompleted: initialRole === 'student' ? 64 : undefined,
          },
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }
    },
    []
  );

  // Seed Firestore once if authenticated as Admin and collections are empty
  const seedFirestoreIfEmpty = useCallback(async (fbUser: FirebaseUser, dbRole: Role) => {
    if (dbRole !== 'admin') return;

    try {
      const coursesSnap = await getDocs(collection(db, 'courses'));
      if (!coursesSnap.empty) return;

      const ownerUid = sanitizeId(fbUser.uid);
      const batch1 = writeBatch(db);

      for (const u of SEED_USERS) {
        batch1.set(doc(db, 'users_public', u.id), {
          id: u.id,
          uid: ownerUid,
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
          credits: c.credits,
          maxSeats: c.maxSeats,
          lecturerId: c.lecturerId,
          lecturerUid: ownerUid,
          syllabusCompletion: c.syllabusCompletion,
          schedule: c.schedule,
          deadlines: c.deadlines,
          updatedAt: serverTimestamp(),
        });
      }

      await batch1.commit();

      const batch2 = writeBatch(db);
      for (const e of SEED_ENROLLMENTS) {
        batch2.set(doc(db, 'enrollments', e.id), {
          id: e.id,
          studentId: e.studentId,
          studentUid: ownerUid,
          courseId: e.courseId,
          lecturerUid: ownerUid,
          scores: e.scores,
          sessionsAttended: e.sessionsAttended,
          totalSessions: e.totalSessions,
          updatedAt: serverTimestamp(),
        });
        batch2.set(doc(db, 'grades', `grd-${e.id}`), {
          id: `grd-${e.id}`,
          enrollmentId: e.id,
          studentId: e.studentId,
          studentUid: ownerUid,
          courseId: e.courseId,
          lecturerUid: ownerUid,
          scores: e.scores,
          average: computeCourseAverage(e.scores),
          updatedAt: serverTimestamp(),
        });
        batch2.set(doc(db, 'attendance', `att-${e.id}`), {
          id: `att-${e.id}`,
          enrollmentId: e.id,
          studentId: e.studentId,
          studentUid: ownerUid,
          courseId: e.courseId,
          lecturerUid: ownerUid,
          sessionsAttended: e.sessionsAttended,
          totalSessions: e.totalSessions,
          updatedAt: serverTimestamp(),
        });
      }

      for (const s of SEED_SUBMISSIONS) {
        batch2.set(doc(db, 'submissions', s.id), {
          id: s.id,
          enrollmentId: s.enrollmentId,
          studentId: s.studentId,
          studentUid: ownerUid,
          courseId: s.courseId,
          lecturerUid: ownerUid,
          deadlineId: s.deadlineId,
          status: s.status,
          submissionText: s.submissionText,
          lecturerFeedback: s.lecturerFeedback,
          submittedAt: s.submittedAt ?? '',
          reviewedAt: s.reviewedAt ?? '',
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

  // Listen to Firebase Auth & resolve authoritative role from users/{uid}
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
        setCloudSyncStatus('local');
        setIsLoadingData(false);
        return;
      }

      setCloudSyncStatus('syncing');
      setIsLoadingData(true);

      try {
        const { role, userRecord } = await ensureUserRoleDoc(fbUser);
        setAuthRoleFromDb(role);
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

          setAuthRoleFromDb(liveRole);
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  id: uid,
                  uid,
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
                  id: uid,
                  uid,
                  name: data.name || 'ETHOS Member',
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
  }, [ensureUserRoleDoc]);

  // Attach role-scoped real-time Firestore listeners once Firebase Auth + users/{uid}.role are ready
  useEffect(() => {
    if (!firebaseUser || !authRoleFromDb) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const uid = sanitizeId(firebaseUser.uid);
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
          email: roleOverride?.email || priv?.email || `${pub.id}@ethos.edu`,
          phone: priv?.phone || '',
          passwordUpdatedAt: priv?.passwordUpdatedAt,
        };
      });

      // Ensure real Firebase users/{uid} entries appear in Admin Users & Roles even before users_public sync
      Object.entries(roleUsersMap).forEach(([userUid, rec]) => {
        const alreadyIncluded = Object.values(mergedMap).some(
          (u) => u.id === userUid || u.uid === userUid
        );
        if (!alreadyIncluded && rec.email && rec.role) {
          mergedMap[userUid] = {
            id: userUid,
            uid: userUid,
            name: rec.name || formatNameFromEmail(rec.email),
            email: rec.email,
            role: rec.role,
            department: rec.department || 'Computer Science',
            academicId: rec.academicId || 'ETHOS-USR',
          };
        }
      });

      const merged = Object.values(mergedMap);
      if (merged.length > 0) {
        setUsers(merged);
      }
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
                email: `${d.id}@ethos.edu`,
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
            const next: Record<
              string,
              { email?: string; phone?: string; passwordUpdatedAt?: string }
            > = {};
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
                credits: data.credits,
                maxSeats: data.maxSeats ?? 30,
                lecturerId: data.lecturerId,
                lecturerUid: data.lecturerUid,
                syllabusCompletion: data.syllabusCompletion,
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
        ? query(collection(db, 'enrollments'), where('lecturerUid', '==', uid))
        : query(collection(db, 'enrollments'), where('studentUid', '==', uid));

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
                scores: data.scores,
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
        ? query(collection(db, 'submissions'), where('lecturerUid', '==', uid))
        : query(collection(db, 'submissions'), where('studentUid', '==', uid));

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
  }, [firebaseUser, authRoleFromDb, seedFirestoreIfEmpty]);

  // Enforce route guard whenever activeRoute or currentUser.role changes
  useEffect(() => {
    if (!currentUser) return;
    if (!isRouteAllowedForRole(activeRoute, currentUser.role)) {
      setActiveRoute(getDefaultRouteForRole(currentUser.role));
    }
  }, [currentUser, activeRoute]);

  const toggleDarkMode = useCallback((event?: React.MouseEvent<HTMLElement>) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    interface ViewTransitionResult {
      ready: Promise<void>;
    }
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => ViewTransitionResult;
    };

    if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion) {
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

    const transition = doc.startViewTransition(() => {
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

  const navigate = useCallback(
    (route: string) => {
      if (!currentUser) return;
      if (!isRouteAllowedForRole(route, currentUser.role)) {
        setActiveRoute(getDefaultRouteForRole(currentUser.role));
        return;
      }
      setActiveRoute(route);
    },
    [currentUser]
  );

  const signInWithGoogle = useCallback(async (): Promise<ActionResult> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { role, userRecord } = await ensureUserRoleDoc(cred.user);
      setAuthRoleFromDb(role);
      setCurrentUser(userRecord);
      setActiveRoute(getDefaultRouteForRole(role));
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Google Sign-In was cancelled or failed.',
      };
    }
  }, [ensureUserRoleDoc]);

  const switchPersona = useCallback(
    (email: string) => {
      const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (found) {
        setCurrentUser(found);
        setActiveRoute(getDefaultRouteForRole(found.role));
      }
    },
    [users]
  );

  const login = useCallback(
    (email: string, password: string): ActionResult => {
      const trimmed = email.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please enter an institutional email address.' };
      }
      if (!password.trim()) {
        return { ok: false, error: 'Please enter your password.' };
      }

      const role = parseRoleFromEmail(trimmed);
      if (!role) {
        return {
          ok: false,
          error:
            'Unrecognized domain handle. Email must contain @student, @lecturer, or @admin (e.g. maya@student.edu).',
        };
      }

      const existing = users.find(
        (u) => u.email.toLowerCase() === trimmed.toLowerCase()
      );

      if (existing) {
        setCurrentUser(existing);
        setActiveRoute(getDefaultRouteForRole(existing.role));
        return { ok: true };
      }

      const newId = `${role.slice(0, 3)}-${Date.now()}`;
      const newUser: User = {
        id: newId,
        name: formatNameFromEmail(trimmed),
        email: trimmed.toLowerCase(),
        role,
        department: 'Computer Science',
        academicId:
          role === 'student'
            ? `STU-${Math.floor(2500 + Math.random() * 400)}`
            : role === 'lecturer'
            ? `FAC-${Math.floor(200 + Math.random() * 90)}`
            : `ADM-${Math.floor(10 + Math.random() * 80)}`,
        creditsCompleted: role === 'student' ? 64 : undefined,
      };

      setUsers((prev) => [...prev, newUser]);

      if (role === 'student') {
        const starterCourses = courses.slice(0, 3);
        const starterEnrollments: Enrollment[] = starterCourses.map((c, idx) => ({
          id: `enr-${Date.now()}-${idx}`,
          studentId: newId,
          courseId: c.id,
          scores: { midterm: 82, lab: 85, project: 80, final: 84 },
          sessionsAttended: 14,
          totalSessions: 16,
          submissionStatus: {},
        }));
        setEnrollments((prev) => [...prev, ...starterEnrollments]);
      }

      setCurrentUser(newUser);
      setActiveRoute(getDefaultRouteForRole(role));
      return { ok: true };
    },
    [users, courses]
  );

  const logout = useCallback(async () => {
    if (firebaseUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut cleanup error
      }
    }
    setCurrentUser(null);
    setActiveRoute('/');
  }, [firebaseUser]);

  const updateEnrollmentScore = useCallback(
    (enrollmentId: string, field: keyof AssessmentScores, value: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
      const target = enrollments.find((e) => e.id === enrollmentId);
      const nextScores = target
        ? { ...target.scores, [field]: clamped }
        : { midterm: 0, lab: 0, project: 0, final: 0, [field]: clamped };

      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === enrollmentId ? { ...enr, scores: nextScores } : enr
        )
      );

      if (firebaseUser && target) {
        const ownerUid = sanitizeId(firebaseUser.uid);
        const gradeId = sanitizeId(`grd-${enrollmentId}`);
        updateDoc(doc(db, 'enrollments', enrollmentId), {
          scores: nextScores,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `enrollments/${enrollmentId}`)
        );
        setDoc(doc(db, 'grades', gradeId), {
          id: gradeId,
          enrollmentId,
          studentId: target.studentId,
          studentUid: target.studentUid ?? ownerUid,
          courseId: target.courseId,
          lecturerUid: target.lecturerUid ?? ownerUid,
          scores: nextScores,
          average: computeCourseAverage(nextScores),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.WRITE, `grades/${gradeId}`)
        );
      }
    },
    [enrollments, firebaseUser]
  );

  const markRollCall = useCallback(
    (courseId: string, enrollmentId: string, status: RollCallStatus) => {
      const sessionNum = activeSessionNumbers[courseId] ?? 17;
      const key = `${courseId}::${sessionNum}::${enrollmentId}`;
      const prevStatus = currentRollCall[key];

      if (prevStatus === status) return;

      setCurrentRollCall((prev) => ({ ...prev, [key]: status }));

      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!target) return;

      const nextTotal = !prevStatus ? target.totalSessions + 1 : target.totalSessions;
      const nextAttended = !prevStatus
        ? status === 'present'
          ? target.sessionsAttended + 1
          : target.sessionsAttended
        : status === 'present'
        ? Math.min(nextTotal, target.sessionsAttended + 1)
        : Math.max(0, target.sessionsAttended - 1);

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
          handleFirestoreError(err, OperationType.UPDATE, `enrollments/${enrollmentId}`)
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
          handleFirestoreError(err, OperationType.WRITE, `attendance/${attId}`)
        );
      }
    },
    [activeSessionNumbers, currentRollCall, enrollments, firebaseUser]
  );

  const startNewSession = useCallback((courseId: string) => {
    setActiveSessionNumbers((prev) => ({
      ...prev,
      [courseId]: (prev[courseId] ?? 17) + 1,
    }));
  }, []);

  const checkInWithQr = useCallback(
    async (rawPayload: string): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'student') {
        return { ok: false, error: 'Only student accounts can check into lectures.' };
      }

      const trimmed = rawPayload.trim();
      if (!trimmed) {
        return { ok: false, error: 'Empty or unreadable QR code.' };
      }

      let parsedCourseId = '';
      let parsedCourseCode = '';
      let parsedSession: number | null = null;

      if (trimmed.startsWith('athena://') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        try {
          const url = new URL(trimmed);
          parsedCourseId = url.searchParams.get('courseId') ?? '';
          parsedCourseCode =
            url.searchParams.get('courseCode') ?? url.searchParams.get('code') ?? '';
          const sParam = url.searchParams.get('session');
          if (sParam && Number.isFinite(Number(sParam))) {
            parsedSession = Math.max(1, Math.round(Number(sParam)));
          }
        } catch {
          // Fall through to plain token matching
        }
      } else if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as {
            courseId?: string;
            courseCode?: string;
            code?: string;
            session?: number;
          };
          parsedCourseId = typeof parsed.courseId === 'string' ? parsed.courseId : '';
          parsedCourseCode =
            typeof parsed.courseCode === 'string'
              ? parsed.courseCode
              : typeof parsed.code === 'string'
              ? parsed.code
              : '';
          if (typeof parsed.session === 'number' && Number.isFinite(parsed.session)) {
            parsedSession = Math.max(1, Math.round(parsed.session));
          }
        } catch {
          // Fall through to plain token matching
        }
      } else {
        const [token, sessionPart] = trimmed.split(/[:#]/);
        parsedCourseId = token.trim();
        parsedCourseCode = token.trim();
        if (sessionPart && Number.isFinite(Number(sessionPart))) {
          parsedSession = Math.max(1, Math.round(Number(sessionPart)));
        }
      }

      const norm = (val: string) => val.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const idNorm = norm(parsedCourseId);
      const codeNorm = norm(parsedCourseCode);

      const matchedCourse = courses.find((c) => {
        if (parsedCourseId && c.id.toLowerCase() === parsedCourseId.trim().toLowerCase()) {
          return true;
        }
        if (parsedCourseCode && c.code.toLowerCase() === parsedCourseCode.trim().toLowerCase()) {
          return true;
        }
        return (idNorm && norm(c.id) === idNorm) || (codeNorm && norm(c.code) === codeNorm);
      });

      if (!matchedCourse) {
        return {
          ok: false,
          error: 'QR code does not match any active course in the catalog.',
        };
      }

      const target = enrollments.find(
        (e) => e.studentId === currentUser.id && e.courseId === matchedCourse.id
      );
      if (!target) {
        return {
          ok: false,
          error: `You are not currently enrolled in ${matchedCourse.code}.`,
        };
      }

      const sessionNum = parsedSession ?? activeSessionNumbers[matchedCourse.id] ?? 17;
      const rollKey = `${matchedCourse.id}::${sessionNum}::${target.id}`;
      const prevStatus = currentRollCall[rollKey];

      if (prevStatus === 'present') {
        return {
          ok: false,
          error: `Already checked in for ${matchedCourse.code} · Session #${sessionNum}.`,
        };
      }

      const nextTotal =
        prevStatus === 'absent'
          ? target.totalSessions
          : Math.min(200, target.totalSessions + 1);
      const nextAttended = Math.min(nextTotal, target.sessionsAttended + 1);

      setCurrentRollCall((prev) => ({ ...prev, [rollKey]: 'present' }));
      setEnrollments((prev) =>
        prev.map((enr) =>
          enr.id === target.id
            ? { ...enr, sessionsAttended: nextAttended, totalSessions: nextTotal }
            : enr
        )
      );

      if (firebaseUser) {
        const studentUid = target.studentUid ?? sanitizeId(firebaseUser.uid);
        const lecturerUid = target.lecturerUid ?? matchedCourse.lecturerUid ?? studentUid;
        const attId = sanitizeId(`att-${target.id}`);

        try {
          await updateDoc(doc(db, 'enrollments', target.id), {
            sessionsAttended: nextAttended,
            totalSessions: nextTotal,
            updatedAt: serverTimestamp(),
          });

          const attRef = doc(db, 'attendance', attId);
          const attSnap = await getDoc(attRef);
          if (attSnap.exists()) {
            await updateDoc(attRef, {
              sessionsAttended: nextAttended,
              totalSessions: nextTotal,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(attRef, {
              id: attId,
              enrollmentId: target.id,
              studentId: target.studentId,
              studentUid,
              courseId: target.courseId,
              lecturerUid,
              sessionsAttended: nextAttended,
              totalSessions: nextTotal,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `enrollments/${target.id}`);
        }
      }

      return {
        ok: true,
        message: `Checked in to ${matchedCourse.code} — ${matchedCourse.title} (Session #${sessionNum}).`,
      };
    },
    [currentUser, courses, enrollments, activeSessionNumbers, currentRollCall, firebaseUser]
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
          handleFirestoreError(err, OperationType.UPDATE, `courses/${courseId}`)
        );
      }
    },
    [firebaseUser]
  );

  const toggleSubmissionStatus = useCallback(
    (enrollmentId: string, deadlineId: string) => {
      const existingSub = submissions.find(
        (s) => s.enrollmentId === enrollmentId && s.deadlineId === deadlineId
      );
      const enr = enrollments.find((e) => e.id === enrollmentId);
      if (!enr) return;

      const nextStatus =
        existingSub?.status === 'Submitted' || existingSub?.status === 'Reviewed'
          ? 'Pending'
          : 'Submitted';
      const subId = existingSub?.id ?? sanitizeId(`sub-${enrollmentId}-${deadlineId}`);
      const nowIso = new Date().toISOString();

      setSubmissions((prev) => {
        if (existingSub) {
          return prev.map((s) =>
            s.id === existingSub.id ? { ...s, status: nextStatus, submittedAt: nowIso } : s
          );
        }
        return [
          ...prev,
          {
            id: subId,
            enrollmentId,
            studentId: enr.studentId,
            courseId: enr.courseId,
            deadlineId,
            status: nextStatus,
            submissionText: 'Completed deliverable submitted via portal.',
            lecturerFeedback: '',
            submittedAt: nowIso,
          },
        ];
      });

      if (firebaseUser) {
        const ownerUid = sanitizeId(firebaseUser.uid);
        setDoc(doc(db, 'submissions', subId), {
          id: subId,
          enrollmentId,
          studentId: enr.studentId,
          studentUid: enr.studentUid ?? ownerUid,
          courseId: enr.courseId,
          lecturerUid: enr.lecturerUid ?? ownerUid,
          deadlineId,
          status: nextStatus,
          submissionText:
            existingSub?.submissionText || 'Completed deliverable submitted via portal.',
          lecturerFeedback: existingSub?.lecturerFeedback ?? '',
          submittedAt: nowIso,
          reviewedAt: existingSub?.reviewedAt ?? '',
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.WRITE, `submissions/${subId}`)
        );
      }
    },
    [submissions, enrollments, firebaseUser]
  );

  const submitAssignment = useCallback(
    async (
      enrollmentId: string,
      deadlineId: string,
      submissionText: string
    ): Promise<ActionResult> => {
      const trimmed = submissionText.trim();
      if (trimmed.length < 4) {
        return { ok: false, error: 'Please include submission notes or a deliverable link.' };
      }

      const enr = enrollments.find((e) => e.id === enrollmentId);
      if (!enr) return { ok: false, error: 'Enrollment record not found.' };

      const existingSub = submissions.find(
        (s) => s.enrollmentId === enrollmentId && s.deadlineId === deadlineId
      );
      const subId = existingSub?.id ?? sanitizeId(`sub-${enrollmentId}-${deadlineId}`);
      const nowIso = new Date().toISOString();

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
        lecturerFeedback: existingSub?.lecturerFeedback ?? '',
        submittedAt: nowIso,
        reviewedAt: existingSub?.reviewedAt,
      };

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
            submissionText: trimmed.slice(0, 2000),
            lecturerFeedback: existingSub?.lecturerFeedback ?? '',
            submittedAt: nowIso,
            reviewedAt: existingSub?.reviewedAt ?? '',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `submissions/${subId}`);
        }
      }

      return { ok: true, message: 'Assignment submitted for lecturer review.' };
    },
    [enrollments, submissions, firebaseUser]
  );

  const reviewSubmission = useCallback(
    async (submissionId: string, lecturerFeedback: string): Promise<ActionResult> => {
      const trimmed = lecturerFeedback.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please enter feedback notes before saving.' };
      }

      const nowIso = new Date().toISOString();
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                status: 'Reviewed',
                lecturerFeedback: trimmed.slice(0, 2000),
                reviewedAt: nowIso,
              }
            : s
        )
      );

      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'submissions', submissionId), {
            status: 'Reviewed',
            lecturerFeedback: trimmed.slice(0, 2000),
            reviewedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `submissions/${submissionId}`);
        }
      }

      return { ok: true, message: 'Feedback saved and synced to student portal.' };
    },
    [firebaseUser]
  );

  const enrollInCourse = useCallback(
    async (courseId: string): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'student') {
        return { ok: false, error: 'Only student accounts can enroll in courses.' };
      }
      const course = courses.find((c) => c.id === courseId);
      if (!course) return { ok: false, error: 'Course not found.' };

      const alreadyEnrolled = enrollments.some(
        (e) => e.studentId === currentUser.id && e.courseId === courseId
      );
      if (alreadyEnrolled) {
        return { ok: false, error: 'You are already enrolled in this course.' };
      }

      const currentEnrolled = enrollments.filter((e) => e.studentId === currentUser.id);
      const currentCredits = currentEnrolled.reduce((sum, e) => {
        const c = courses.find((item) => item.id === e.courseId);
        return sum + (c?.credits ?? 0);
      }, 0);

      if (currentCredits + course.credits > 20) {
        return {
          ok: false,
          error: `Enrollment exceeds the 20-credit semester cap (${currentCredits} + ${course.credits} credits).`,
        };
      }

      const enrolledCount = enrollments.filter((e) => e.courseId === courseId).length;
      if (enrolledCount >= course.maxSeats) {
        return { ok: false, error: `${course.code} has reached full seat capacity.` };
      }

      const newId = sanitizeId(`enr-${currentUser.id}-${courseId}`);
      const newEnrollment: Enrollment = {
        id: newId,
        studentId: currentUser.id,
        studentUid: firebaseUser ? sanitizeId(firebaseUser.uid) : undefined,
        courseId,
        lecturerUid: course.lecturerUid,
        scores: { midterm: 75, lab: 78, project: 76, final: 75 },
        sessionsAttended: 16,
        totalSessions: 16,
        submissionStatus: {},
      };

      setEnrollments((prev) => [...prev, newEnrollment]);

      if (firebaseUser) {
        const uid = sanitizeId(firebaseUser.uid);
        try {
          await setDoc(doc(db, 'enrollments', newId), {
            id: newId,
            studentId: currentUser.id,
            studentUid: uid,
            courseId,
            lecturerUid: course.lecturerUid ?? uid,
            scores: newEnrollment.scores,
            sessionsAttended: newEnrollment.sessionsAttended,
            totalSessions: newEnrollment.totalSessions,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `enrollments/${newId}`);
        }
      }

      return { ok: true, message: `Enrolled in ${course.code} — ${course.title}.` };
    },
    [currentUser, courses, enrollments, firebaseUser]
  );

  const dropCourse = useCallback(
    async (enrollmentId: string): Promise<ActionResult> => {
      const target = enrollments.find((e) => e.id === enrollmentId);
      if (!target) return { ok: false, error: 'Enrollment not found.' };

      const course = courses.find((c) => c.id === target.courseId);
      setEnrollments((prev) => prev.filter((e) => e.id !== enrollmentId));
      setSubmissions((prev) => prev.filter((s) => s.enrollmentId !== enrollmentId));

      if (firebaseUser) {
        try {
          await deleteDoc(doc(db, 'enrollments', enrollmentId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `enrollments/${enrollmentId}`);
        }
      }

      return {
        ok: true,
        message: course ? `Dropped ${course.code} from your schedule.` : 'Course dropped.',
      };
    },
    [enrollments, courses, firebaseUser]
  );

  const addCourse = useCallback(
    async (input: AddCourseInput): Promise<ActionResult> => {
      const code = input.code.trim().toUpperCase();
      const title = input.title.trim();
      if (!code || !title) {
        return { ok: false, error: 'Course code and title are required.' };
      }
      if (courses.some((c) => c.code.toUpperCase() === code)) {
        return { ok: false, error: `Course ${code} already exists in the catalog.` };
      }

      const id = sanitizeId(`crs-${Date.now()}`);
      const lecturer = users.find((u) => u.id === input.lecturerId);
      const ownerUid = firebaseUser ? sanitizeId(firebaseUser.uid) : 'seed';

      const newCourse: Course = {
        id,
        code: code.slice(0, 24),
        title: title.slice(0, 160),
        department: input.department,
        credits: Math.max(1, Math.min(12, Math.round(input.credits))),
        maxSeats: Math.max(1, Math.min(500, Math.round(input.maxSeats))),
        lecturerId: input.lecturerId,
        lecturerUid: lecturer?.uid ?? ownerUid,
        syllabusCompletion: 0,
        schedule: input.schedule,
        deadlines: input.deadlines,
      };

      setCourses((prev) => [newCourse, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'courses', id), {
            ...newCourse,
            lecturerUid: lecturer?.uid ?? ownerUid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `courses/${id}`);
        }
      }

      return { ok: true, message: `Added ${code} to institutional catalog.` };
    },
    [courses, users, firebaseUser]
  );

  const postAnnouncement = useCallback(
    async (input: PostAnnouncementInput): Promise<ActionResult> => {
      if (!currentUser || currentUser.role === 'student') {
        return { ok: false, error: 'Only faculty or administrators can post announcements.' };
      }
      const title = input.title.trim();
      const body = input.body.trim();
      if (title.length < 2 || body.length < 2) {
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
          handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
        }
      }

      return { ok: true, message: 'Announcement published.' };
    },
    [currentUser, firebaseUser]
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
      if (!currentUser) return { ok: false, error: 'No active user session.' };
      const name = input.name.trim();
      if (!name) return { ok: false, error: 'Display name cannot be empty.' };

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
          if (currentUser.id === authUid || currentUser.uid === authUid) {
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
          }
          await updateDoc(doc(db, 'users_public', currentUser.id), {
            name: updated.name,
            department: updated.department,
            bio: updated.bio ?? '',
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users_private', currentUser.id), {
            phone: updated.phone ?? '',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`);
        }
      }

      return { ok: true, message: 'Profile changes saved.' };
    },
    [currentUser, firebaseUser]
  );

  const updateUserPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<ActionResult> => {
      if (!currentUser) return { ok: false, error: 'No active user session.' };
      if (!currentPassword.trim()) {
        return { ok: false, error: 'Please enter your current password.' };
      }
      if (newPassword.trim().length < 8) {
        return { ok: false, error: 'New password must be at least 8 characters.' };
      }

      const nowIso = new Date().toISOString();

      if (firebaseUser && auth.currentUser?.email) {
        const hasPasswordProvider = auth.currentUser.providerData.some(
          (p) => p.providerId === 'password'
        );
        if (hasPasswordProvider) {
          try {
            const cred = EmailAuthProvider.credential(
              auth.currentUser.email,
              currentPassword
            );
            await reauthenticateWithCredential(auth.currentUser, cred);
            await firebaseUpdatePassword(auth.currentUser, newPassword);
          } catch (error) {
            return {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to update Firebase Auth password.',
            };
          }
        }

        try {
          await updateDoc(doc(db, 'users_private', currentUser.id), {
            passwordUpdatedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users_private/${currentUser.id}`);
        }
      }

      const updated: User = { ...currentUser, passwordUpdatedAt: nowIso };
      setCurrentUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));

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
        uid: ownerUid,
        name: trimmedName,
        email: trimmedEmail,
        role: inferredRole,
        department: input.department,
        academicId: `${prefix}-${Math.floor(2500 + Math.random() * 500)}`,
        creditsCompleted: inferredRole === 'student' ? 48 : undefined,
        bio: '',
        phone: '',
      };

      setUsers((prev) => [newUser, ...prev]);

      const deptCourses = courses.filter((c) => c.department === input.department);
      const assignedCourses =
        deptCourses.length > 0 ? deptCourses.slice(0, 2) : courses.slice(0, 2);

      const newEnrollments: Enrollment[] =
        inferredRole === 'student'
          ? assignedCourses.map((c, idx) => ({
              id: sanitizeId(`enr-${Date.now()}-${idx}`),
              studentId: id,
              studentUid: ownerUid,
              courseId: c.id,
              lecturerUid: c.lecturerUid ?? ownerUid,
              scores: { midterm: 78, lab: 82, project: 79, final: 81 },
              sessionsAttended: 14,
              totalSessions: 16,
              submissionStatus: {},
            }))
          : [];

      if (newEnrollments.length > 0) {
        setEnrollments((prev) => [...prev, ...newEnrollments]);
      }

      if (firebaseUser) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'users_public', id), {
            id,
            uid: ownerUid,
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
          for (const e of newEnrollments) {
            batch.set(doc(db, 'enrollments', e.id), {
              id: e.id,
              studentId: e.studentId,
              studentUid: ownerUid,
              courseId: e.courseId,
              lecturerUid: e.lecturerUid ?? ownerUid,
              scores: e.scores,
              sessionsAttended: e.sessionsAttended,
              totalSessions: e.totalSessions,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users_public/${id}`);
        }
      }

      return { ok: true, user: newUser };
    },
    [users, courses, firebaseUser]
  );

  const updateUserRole = useCallback(
    async (userId: string, role: Role): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can modify user roles.' };
      }
      const target = users.find((u) => u.id === userId || u.uid === userId);
      if (!target) {
        return { ok: false, error: 'User record not found.' };
      }
      if (
        (target.id === currentUser.id || (target.uid && target.uid === currentUser.uid)) &&
        role !== 'admin'
      ) {
        return { ok: false, error: 'Cannot demote your own active administrator session.' };
      }
      if (target.role === role) {
        return { ok: true, message: `${target.name} is already assigned to ${role}.` };
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, role } : u))
      );

      if (firebaseUser) {
        try {
          const authTargetUid =
            target.uid && target.id === target.uid ? target.uid : null;
          if (authTargetUid) {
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
          }
          const pubSnap = await getDoc(doc(db, 'users_public', target.id));
          if (pubSnap.exists()) {
            await updateDoc(doc(db, 'users_public', target.id), {
              role,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${target.id}`);
        }
      }

      return { ok: true, message: `Updated ${target.name}'s role to ${role}.` };
    },
    [currentUser, users, firebaseUser]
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
            handleFirestoreError(err, OperationType.WRITE, 'settings/thresholds')
          );
        }

        return next;
      });
    },
    [firebaseUser]
  );

  const resetThresholds = useCallback(() => {
    setThresholds(DEFAULT_THRESHOLDS);
    if (firebaseUser) {
      setDoc(doc(db, 'settings', 'thresholds'), {
        ...DEFAULT_THRESHOLDS,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, 'settings/thresholds')
      );
    }
  }, [firebaseUser]);

  const readAnnouncementIds = React.useMemo(() => {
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

  return (
    <AcademicContext.Provider
      value={{
        currentUser,
        firebaseUser,
        cloudSyncStatus,
        isLoadingData,
        activeRoute,
        darkMode,
        users,
        courses,
        enrollments,
        submissions,
        announcements,
        readAnnouncementIds,
        thresholds,
        activeSessionNumbers,
        currentRollCall,
        login,
        signInWithGoogle,
        switchPersona,
        logout,
        navigate,
        toggleDarkMode,
        updateEnrollmentScore,
        markRollCall,
        checkInWithQr,
        startNewSession,
        updateSyllabusCompletion,
        toggleSubmissionStatus,
        submitAssignment,
        reviewSubmission,
        enrollInCourse,
        dropCourse,
        addCourse,
        postAnnouncement,
        markAnnouncementRead,
        updateProfile,
        updateUserPassword,
        addUser,
        updateUserRole,
        updateThresholds,
        resetThresholds,
      }}
    >
      {children}
    </AcademicContext.Provider>
  );
}

export function useAcademic() {
  const ctx = useContext(AcademicContext);
  if (!ctx) throw new Error('useAcademic must be used inside AcademicProvider');
  return ctx;
}
