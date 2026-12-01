import {
  AcademicTerm,
  AdmissionsApplication,
  Announcement,
  AttendanceReceipt,
  AttendanceSession,
  AuditLog,
  Course,
  Enrollment,
  ExcusedAbsenceRequest,
  FinancialInvoice,
  GradeOverride,
  Hold,
  LiveAttendanceSession,
  Role,
  SessionAttendanceRecord,
  Submission,
  ThresholdConfig,
  User,
} from '../types/academic';

export const LOCAL_STORAGE_KEY = 'athena_academic_state_v3';
export const UI_PREFS_STORAGE_KEY = 'athena_ui_prefs_v1';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'edo.niyakha@gmail.com';
export const CANONICAL_SANDBOX_EMAILS = [
  'maya@student.edu',
  'prof.henrik@lecturer.edu',
  'director@admin.edu',
] as const;

export function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return clean || `id-${Date.now()}`;
}

export function emailToClaimKey(email: string): string {
  return `clm-${email
    .trim()
    .toLowerCase()
    .replace(/[^a-zA-Z0-9]/g, '_')
    .slice(0, 116)}`;
}

export function parseRoleFromEmail(email: string): Role | null {
  const lower = email.trim().toLowerCase();
  if (lower.includes('@student')) return 'student';
  if (lower.includes('@lecturer')) return 'lecturer';
  if (lower.includes('@admin')) return 'admin';
  return null;
}

export function resolveInitialFirebaseRole(email: string, emailVerified: boolean): Role {
  const lower = email.trim().toLowerCase();
  if (emailVerified && lower === BOOTSTRAPPED_ADMIN_EMAIL) return 'admin';
  const parsed = parseRoleFromEmail(lower);
  if (parsed === 'lecturer') return 'lecturer';
  return 'student';
}

export function isRouteAllowedForRole(route: string, role: Role): boolean {
  return route.startsWith(`/${role}/`);
}

export function getDefaultRouteForRole(role: Role): string {
  if (role === 'student') return '/student/overview';
  if (role === 'lecturer') return '/lecturer/overview';
  return '/admin/overview';
}

export function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] || 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface PersistedLocalState {
  users: User[];
  terms: AcademicTerm[];
  courses: Course[];
  enrollments: Enrollment[];
  submissions: Submission[];
  attendanceSessions: AttendanceSession[];
  attendanceReceipts: AttendanceReceipt[];
  liveSessions?: LiveAttendanceSession[];
  sessionCheckIns?: SessionAttendanceRecord[];
  excusedRequests: ExcusedAbsenceRequest[];
  invoices: FinancialInvoice[];
  holds: Hold[];
  admissions: AdmissionsApplication[];
  gradeOverrides: GradeOverride[];
  auditLogs: AuditLog[];
  announcements: Announcement[];
  readIds: string[];
  thresholds: ThresholdConfig;
  darkMode: boolean;
  hapticsEnabled?: boolean;
}

export interface UiPreferences {
  darkMode: boolean;
  hapticsEnabled: boolean;
}

export function loadUiPreferences(legacyLocal?: Partial<PersistedLocalState> | null): UiPreferences {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiPreferences>;
      return {
        darkMode: Boolean(parsed.darkMode),
        hapticsEnabled: Boolean(parsed.hapticsEnabled ?? false),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    darkMode: Boolean(legacyLocal?.darkMode ?? false),
    hapticsEnabled: false,
  };
}

export function saveUiPreferences(prefs: UiPreferences): void {
  try {
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasCanonicalSandboxData(
  state: Pick<Partial<PersistedLocalState>, 'users' | 'terms' | 'courses'> | null | undefined
): boolean {
  if (!state || !Array.isArray(state.users) || !Array.isArray(state.terms) || !Array.isArray(state.courses)) {
    return false;
  }
  if (state.terms.length === 0 || state.courses.length === 0) {
    return false;
  }
  const emailSet = new Set(
    state.users
      .map((u) => (typeof u?.email === 'string' ? u.email.trim().toLowerCase() : ''))
      .filter(Boolean)
  );
  return CANONICAL_SANDBOX_EMAILS.every((requiredEmail) => emailSet.has(requiredEmail));
}

export function loadLocalState(): Partial<PersistedLocalState> | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedLocalState>;
  } catch {
    return null;
  }
}

export function saveLocalState(state: PersistedLocalState): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ParsedQrToken {
  type?: string;
  sessionId?: string;
  courseId: string;
  courseCode: string;
  sessionNumber: number | null;
  nonce?: string;
  expiresAt?: number;
  signature?: string;
  rawObject?: Record<string, unknown>;
}

export function parseAttendanceQrPayload(rawPayload: string): ParsedQrToken | null {
  const trimmed = rawPayload.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      return {
        type: typeof parsed.type === 'string' ? parsed.type : undefined,
        sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : undefined,
        courseId: typeof parsed.courseId === 'string' ? parsed.courseId : '',
        courseCode:
          typeof parsed.courseCode === 'string'
            ? parsed.courseCode
            : typeof parsed.code === 'string'
            ? parsed.code
            : '',
        sessionNumber:
          typeof parsed.session === 'number' && Number.isFinite(parsed.session)
            ? Math.max(1, Math.round(parsed.session))
            : null,
        nonce: typeof parsed.nonce === 'string' ? parsed.nonce : undefined,
        expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : undefined,
        signature: typeof parsed.signature === 'string' ? parsed.signature : undefined,
        rawObject: parsed,
      };
    } catch {
      return null;
    }
  }

  if (
    trimmed.startsWith('athena://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    try {
      const url = new URL(trimmed);
      const sParam = url.searchParams.get('session');
      return {
        sessionId: url.searchParams.get('sessionId') ?? undefined,
        courseId: url.searchParams.get('courseId') ?? '',
        courseCode: url.searchParams.get('courseCode') ?? url.searchParams.get('code') ?? '',
        sessionNumber:
          sParam && Number.isFinite(Number(sParam))
            ? Math.max(1, Math.round(Number(sParam)))
            : null,
        nonce: url.searchParams.get('nonce') ?? undefined,
      };
    } catch {
      return null;
    }
  }

  const [token, sessionPart] = trimmed.split(/[:#]/);
  return {
    courseId: token.trim(),
    courseCode: token.trim(),
    sessionNumber:
      sessionPart && Number.isFinite(Number(sessionPart))
        ? Math.max(1, Math.round(Number(sessionPart)))
        : null,
  };
}
