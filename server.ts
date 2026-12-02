import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { parseCoursesCsv, parseUsersCsv } from './src/utils/imports.ts';

const PORT = Number(process.env.PORT || 3000);
const ROLLING_WINDOW_MS = 15_000;
const DEFAULT_CAMPUS_RADIUS_METERS = 150;
const MIN_SECRET_LENGTH = 32;

export function resolveQrSigningSecret(env: NodeJS.ProcessEnv = process.env): string {
  const isProduction = env.NODE_ENV === 'production';
  const configured = typeof env.QR_SIGNING_SECRET === 'string' ? env.QR_SIGNING_SECRET.trim() : '';

  if (configured.length >= MIN_SECRET_LENGTH) {
    return configured;
  }

  if (isProduction) {
    throw new Error(
      'QR_SIGNING_SECRET must be set to at least 32 characters when NODE_ENV=production.'
    );
  }

  console.warn(
    '[athena-server] QR_SIGNING_SECRET is missing or shorter than 32 chars; using an ephemeral development secret.'
  );
  return crypto.randomBytes(32).toString('hex');
}

const QR_SIGNING_SECRET = resolveQrSigningSecret();

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  verifiedUser?: DecodedIdToken;
  rawIdToken?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
  lastAttemptAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  minCooldownMs = 0
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [key, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(key);
    }
  }

  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs, lastAttemptAt: now });
    return { allowed: true };
  }

  if (minCooldownMs > 0 && now - existing.lastAttemptAt < minCooldownMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((minCooldownMs - (now - existing.lastAttemptAt)) / 1000)),
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  existing.lastAttemptAt = now;
  return { allowed: true };
}

function createRateLimiter(routeTag: string, maxRequests: number, windowMs: number, minCooldownMs = 0) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const actor = req.verifiedUser?.uid ?? req.ip ?? 'anon';
    const check = checkRateLimit(`${routeTag}:${actor}`, maxRequests, windowMs, minCooldownMs);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: `Too many requests. Please wait ${check.retryAfterSec}s before retrying.`,
      });
      return;
    }
    next();
  };
}

function isOriginAllowed(origin: string): boolean {
  const normalized = origin.trim();
  if (!normalized) return true;
  if (normalized === 'https://athena-ed.pages.dev') return true;
  if (/^https:\/\/[a-z0-9-]+\.athena-ed\.pages\.dev$/i.test(normalized)) return true;
  if (
    normalized === 'https://localhost' ||
    normalized === 'http://localhost' ||
    normalized === 'capacitor://localhost'
  ) {
    return true;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) return true;

  const envAppUrl = process.env.APP_URL?.trim();
  if (envAppUrl && normalized === envAppUrl.replace(/\/+$/, '')) return true;

  const extra = process.env.ALLOWED_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
  return extra.includes(normalized);
}

function applyCorsHeaders(req: Request, res: Response, next: NextFunction): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    if (origin && !isOriginAllowed(origin)) {
      res.status(403).json({ ok: false, error: 'Origin not allowed.' });
      return;
    }
    res.status(204).end();
    return;
  }
  next();
}

export function getTimeStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / ROLLING_WINDOW_MS);
}

function extractSixDigitCode(hmacBytes: Uint8Array): string {
  const offset = hmacBytes[hmacBytes.length - 1] & 0x0f;
  const binary =
    ((hmacBytes[offset] & 0x7f) << 24) |
    ((hmacBytes[offset + 1] & 0xff) << 16) |
    ((hmacBytes[offset + 2] & 0xff) << 8) |
    (hmacBytes[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function signRollingStepServer(
  sessionId: string,
  courseId: string,
  step: number,
  secret = QR_SIGNING_SECRET
): { sessionId: string; step: number; sig: string; code6: string; uri: string } {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${sessionId}:${courseId}:${step}`)
    .digest();
  const sig = digest.toString('base64url');
  const code6 = extractSixDigitCode(digest);
  const uri = `athena://checkin?s=${encodeURIComponent(sessionId)}&t=${step}&sig=${encodeURIComponent(sig)}`;
  return { sessionId, step, sig, code6, uri };
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusMeters * c);
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { mapValue: { fields?: Record<string, FirestoreValue> } }
  | { arrayValue: { values?: FirestoreValue[] } };

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(json: { fields?: Record<string, FirestoreValue> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(json.fields ?? {})) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function getFirestoreRestBase(): string {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents`;
}

async function fetchUserScopedDoc(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<{ exists: true; data: Record<string, unknown> } | { exists: false; status: number }> {
  const url = `${getFirestoreRestBase()}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!resp.ok) {
    return { exists: false, status: resp.status };
  }
  const json = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
  return { exists: true, data: decodeFirestoreDoc(json) };
}

function parseRollingPayloadInput(raw: string):
  | { kind: 'qr'; sessionId: string; step: number; sig: string }
  | { kind: 'code'; code6: string }
  | { kind: 'invalid' } {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'invalid' };
  const digitsOnly = trimmed.replace(/\s+/g, '');
  if (/^\d{6}$/.test(digitsOnly)) {
    return { kind: 'code', code6: digitsOnly };
  }
  if (
    trimmed.startsWith('athena://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    try {
      const url = new URL(trimmed);
      const sessionId = url.searchParams.get('s') ?? url.searchParams.get('sessionId') ?? '';
      const tRaw = url.searchParams.get('t');
      const sig = url.searchParams.get('sig') ?? '';
      const step = tRaw !== null ? Number(tRaw) : NaN;
      if (
        /^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) &&
        Number.isInteger(step) &&
        step >= 0 &&
        /^[a-zA-Z0-9_-]{16,128}$/.test(sig)
      ) {
        return { kind: 'qr', sessionId, step, sig };
      }
    } catch {
      return { kind: 'invalid' };
    }
  }
  return { kind: 'invalid' };
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ ok: false, error: 'Empty Firebase ID token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.verifiedUser = decoded;
    req.rawIdToken = token;
    next();
  } catch {
    res.status(401).json({ ok: false, error: 'Invalid or expired Firebase ID token.' });
  }
}

export function createAthenaApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(applyCorsHeaders);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'athena-academic-server',
      projectId: firebaseConfig.projectId,
      serverTimeMs: Date.now(),
    });
  });

  app.post(
    '/api/attendance/qr/sign',
    requireFirebaseAuth,
    createRateLimiter('qr-sign', 45, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.verifiedUser?.uid ?? '';
      const idToken = req.rawIdToken ?? '';
      const body = req.body as Record<string, unknown> | undefined;
      const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
      const courseId = typeof body?.courseId === 'string' ? body.courseId.trim() : '';

      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(courseId)) {
        res.status(400).json({ ok: false, error: 'Invalid sessionId or courseId format.' });
        return;
      }

      try {
        const [userDoc, courseDoc] = await Promise.all([
          fetchUserScopedDoc('users', uid, idToken),
          fetchUserScopedDoc('courses', courseId, idToken),
        ]);

        if (!userDoc.exists) {
          res.status(403).json({ ok: false, error: 'User profile required to sign attendance QR.' });
          return;
        }

        const role = userDoc.data.role;
        const linkedId =
          typeof userDoc.data.linkedId === 'string' ? userDoc.data.linkedId : uid;

        if (role !== 'lecturer' && role !== 'admin') {
          res.status(403).json({ ok: false, error: 'Only lecturers or admins may issue attendance QR codes.' });
          return;
        }

        if (!courseDoc.exists) {
          res.status(404).json({ ok: false, error: 'Course record not found.' });
          return;
        }

        const courseLecturerUid = courseDoc.data.lecturerUid;
        const courseLecturerId = courseDoc.data.lecturerId;
        const ownsCourse =
          role === 'admin' ||
          courseLecturerUid === uid ||
          courseLecturerUid === linkedId ||
          courseLecturerId === uid ||
          courseLecturerId === linkedId;

        if (!ownsCourse) {
          res.status(403).json({ ok: false, error: 'You are not assigned to this course.' });
          return;
        }

        const serverTimeMs = Date.now();
        const requestedStep =
          typeof body?.step === 'number' && Number.isInteger(body.step)
            ? body.step
            : getTimeStep(serverTimeMs);
        const currentStep = getTimeStep(serverTimeMs);
        const targetStep = Math.abs(requestedStep - currentStep) <= 2 ? requestedStep : currentStep;

        const current = signRollingStepServer(sessionId, courseId, targetStep);
        const next = signRollingStepServer(sessionId, courseId, targetStep + 1);

        res.json({
          ok: true,
          serverTimeMs,
          step: targetStep,
          current,
          next,
        });
      } catch {
        res.status(502).json({ ok: false, error: 'Failed to validate lecturer session authority.' });
      }
    }
  );

  app.post(
    '/api/attendance/qr/verify',
    requireFirebaseAuth,
    createRateLimiter('qr-verify', 12, 60_000, 1500),
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.verifiedUser?.uid ?? '';
      const idToken = req.rawIdToken ?? '';
      const body = req.body as Record<string, unknown> | undefined;
      const rawPayload = typeof body?.rawPayload === 'string' ? body.rawPayload : '';
      const coords =
        body?.coords && typeof body.coords === 'object'
          ? (body.coords as { lat?: unknown; lng?: unknown })
          : null;

      const parsed = parseRollingPayloadInput(rawPayload);
      if (parsed.kind === 'invalid') {
        res.status(400).json({
          ok: false,
          valid: false,
          reason: 'invalid',
          error: 'Unrecognized code. Scan the live QR screen or enter the 6-digit rolling code.',
        });
        return;
      }

      const candidateEnrollments = Array.isArray(body?.candidateEnrollments)
        ? body.candidateEnrollments
            .filter(
              (item): item is { sessionId: string; enrollmentId: string } =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).sessionId === 'string' &&
                typeof (item as Record<string, unknown>).enrollmentId === 'string' &&
                /^[a-zA-Z0-9_-]{1,128}$/.test((item as Record<string, unknown>).sessionId as string) &&
                /^[a-zA-Z0-9_-]{1,128}$/.test((item as Record<string, unknown>).enrollmentId as string)
            )
            .slice(0, 12)
        : [];

      try {
        const userDoc = await fetchUserScopedDoc('users', uid, idToken);
        if (!userDoc.exists || userDoc.data.role !== 'student') {
          res.status(403).json({
            ok: false,
            valid: false,
            error: 'Only student accounts can check into lectures.',
          });
          return;
        }
        const linkedId =
          typeof userDoc.data.linkedId === 'string' ? userDoc.data.linkedId : uid;

        const serverTimeMs = Date.now();
        const currentStep = getTimeStep(serverTimeMs);

        let matchedSessionId = '';
        let matchedSessionData: Record<string, unknown> | null = null;
        let matchedEnrollmentId = '';
        let matchedStep = currentStep;

        if (parsed.kind === 'qr') {
          const sessionDoc = await fetchUserScopedDoc('sessions', parsed.sessionId, idToken);
          if (!sessionDoc.exists || sessionDoc.data.isActive !== true) {
            res.status(400).json({
              ok: false,
              valid: false,
              reason: 'closed',
              serverTimeMs,
              error: 'This attendance session has closed or is no longer active.',
            });
            return;
          }

          const courseId =
            typeof sessionDoc.data.courseId === 'string' ? sessionDoc.data.courseId : '';
          if (!courseId) {
            res.status(400).json({ ok: false, valid: false, error: 'Session course is invalid.' });
            return;
          }

          const expected = signRollingStepServer(parsed.sessionId, courseId, parsed.step);
          if (!constantTimeEqual(expected.sig, parsed.sig)) {
            res.status(403).json({
              ok: false,
              valid: false,
              reason: 'invalid',
              serverTimeMs,
              error: 'Invalid QR signature.',
            });
            return;
          }

          if (parsed.step !== currentStep && parsed.step !== currentStep - 1) {
            res.status(400).json({
              ok: false,
              valid: false,
              reason: 'expired',
              serverTimeMs,
              error: 'QR expired — scan the live screen',
            });
            return;
          }

          const enrollmentMatch = candidateEnrollments.find(
            (c) => c.sessionId === parsed.sessionId
          );
          if (!enrollmentMatch) {
            res.status(403).json({
              ok: false,
              valid: false,
              serverTimeMs,
              error: 'You are not actively enrolled in this session course.',
            });
            return;
          }

          matchedSessionId = parsed.sessionId;
          matchedSessionData = sessionDoc.data;
          matchedEnrollmentId = enrollmentMatch.enrollmentId;
          matchedStep = parsed.step;
        } else {
          if (candidateEnrollments.length === 0) {
            res.status(400).json({
              ok: false,
              valid: false,
              serverTimeMs,
              error: 'No active lecture session is open for your enrolled courses.',
            });
            return;
          }

          let foundExpiredMatch = false;
          for (const cand of candidateEnrollments) {
            const sessionDoc = await fetchUserScopedDoc('sessions', cand.sessionId, idToken);
            if (!sessionDoc.exists || sessionDoc.data.isActive !== true) continue;
            const courseId =
              typeof sessionDoc.data.courseId === 'string' ? sessionDoc.data.courseId : '';
            if (!courseId) continue;

            for (const stepCandidate of [currentStep, currentStep - 1]) {
              const signed = signRollingStepServer(cand.sessionId, courseId, stepCandidate);
              if (constantTimeEqual(signed.code6, parsed.code6)) {
                matchedSessionId = cand.sessionId;
                matchedSessionData = sessionDoc.data;
                matchedEnrollmentId = cand.enrollmentId;
                matchedStep = stepCandidate;
                break;
              }
            }
            if (matchedSessionData) break;

            for (let offset = 2; offset <= 4; offset += 1) {
              const older = signRollingStepServer(cand.sessionId, courseId, currentStep - offset);
              if (constantTimeEqual(older.code6, parsed.code6)) {
                foundExpiredMatch = true;
                break;
              }
            }
          }

          if (!matchedSessionData) {
            res.status(400).json({
              ok: false,
              valid: false,
              reason: foundExpiredMatch ? 'expired' : 'invalid',
              serverTimeMs,
              error: foundExpiredMatch
                ? 'QR expired — scan the live screen'
                : 'Invalid 6-digit rolling code. Check the live screen.',
            });
            return;
          }
        }

        // Verify enrollment ownership and active status via caller-scoped Firestore REST read
        const enrollmentDoc = await fetchUserScopedDoc('enrollments', matchedEnrollmentId, idToken);
        const sessionCourseId =
          typeof matchedSessionData.courseId === 'string' ? matchedSessionData.courseId : '';
        if (
          !enrollmentDoc.exists ||
          enrollmentDoc.data.courseId !== sessionCourseId ||
          enrollmentDoc.data.status !== 'enrolled' ||
          (enrollmentDoc.data.studentUid !== uid &&
            enrollmentDoc.data.studentId !== uid &&
            enrollmentDoc.data.studentId !== linkedId)
        ) {
          res.status(403).json({
            ok: false,
            valid: false,
            serverTimeMs,
            error: 'Active course enrollment could not be verified.',
          });
          return;
        }

        // Check existing check-in record (HTTP 200 proves duplicate check-in)
        const checkInDocId = `${matchedSessionId}_${uid}`;
        const existingCheckIn = await fetchUserScopedDoc('attendance', checkInDocId, idToken);
        if (existingCheckIn.exists) {
          res.status(409).json({
            ok: false,
            valid: false,
            serverTimeMs,
            error: 'Already Checked In for this session.',
          });
          return;
        }

        // Optional 150m Haversine geofence check
        let distanceMeters: number | undefined;
        if (
          matchedSessionData.requireCampusLocation === true &&
          typeof matchedSessionData.campusLat === 'number' &&
          typeof matchedSessionData.campusLng === 'number'
        ) {
          if (
            !coords ||
            typeof coords.lat !== 'number' ||
            typeof coords.lng !== 'number' ||
            !Number.isFinite(coords.lat) ||
            !Number.isFinite(coords.lng)
          ) {
            res.status(400).json({
              ok: false,
              valid: false,
              reason: 'gps_required',
              serverTimeMs,
              error: 'Campus location required (150m) to complete check-in.',
            });
            return;
          }

          distanceMeters = haversineDistanceMeters(
            coords.lat,
            coords.lng,
            matchedSessionData.campusLat,
            matchedSessionData.campusLng
          );
          const maxRadius =
            typeof matchedSessionData.radiusMeters === 'number'
              ? matchedSessionData.radiusMeters
              : DEFAULT_CAMPUS_RADIUS_METERS;
          if (distanceMeters > maxRadius) {
            res.status(403).json({
              ok: false,
              valid: false,
              reason: 'outside_radius',
              distanceMeters,
              serverTimeMs,
              error: `Outside campus radius (${distanceMeters}m away, max ${maxRadius}m). Ask your lecturer for a manual override.`,
            });
            return;
          }
        }

        const startedAtStr =
          typeof matchedSessionData.startedAt === 'string' ? matchedSessionData.startedAt : '';
        const startedMs = startedAtStr ? new Date(startedAtStr).getTime() : serverTimeMs;
        const graceMinutes =
          typeof matchedSessionData.gracePeriodMinutes === 'number'
            ? matchedSessionData.gracePeriodMinutes
            : 10;
        const elapsedMinutes = Math.max(0, (serverTimeMs - startedMs) / 60_000);
        const attendanceStatus: 'present' | 'late' =
          elapsedMinutes <= graceMinutes ? 'present' : 'late';

        res.json({
          ok: true,
          valid: true,
          sessionId: matchedSessionId,
          courseId: sessionCourseId,
          enrollmentId: matchedEnrollmentId,
          matchedStep,
          status: attendanceStatus,
          distanceMeters,
          serverTimeMs,
          uid,
        });
      } catch {
        res.status(502).json({
          ok: false,
          valid: false,
          error: 'Could not verify attendance check-in with Firestore.',
        });
      }
    }
  );

  app.post(
    '/api/imports/validate',
    requireFirebaseAuth,
    createRateLimiter('imports-validate', 15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.verifiedUser?.uid ?? '';
      const idToken = req.rawIdToken ?? '';
      const body = req.body as Record<string, unknown> | undefined;
      const kind = body?.kind;
      const csvText = body?.csvText;

      if ((kind !== 'users' && kind !== 'courses') || typeof csvText !== 'string' || csvText.length > 512000) {
        res.status(400).json({ ok: false, error: 'Invalid import payload or file too large.' });
        return;
      }

      try {
        const userDoc = await fetchUserScopedDoc('users', uid, idToken);
        if (!userDoc.exists || userDoc.data.role !== 'admin') {
          res.status(403).json({ ok: false, error: 'Administrator role required for bulk CSV validation.' });
          return;
        }
      } catch {
        res.status(502).json({ ok: false, error: 'Failed to verify administrator permissions.' });
        return;
      }

      if (kind === 'users') {
        const result = parseUsersCsv(csvText);
        res.json({ ok: true, kind, ...result });
        return;
      }
      const result = parseCoursesCsv(csvText);
      res.json({ ok: true, kind, ...result });
    }
  );

  return app;
}

async function startServer(): Promise<void> {
  const app = createAthenaApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Athena server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectRun =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === path.resolve('server.ts');

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start Athena server:', err);
    process.exit(1);
  });
}
