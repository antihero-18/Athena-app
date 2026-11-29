import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { parseCoursesCsv, parseUsersCsv } from './src/utils/imports.ts';

const PORT = Number(process.env.PORT || 3000);
const QR_SIGNING_SECRET =
  process.env.QR_SIGNING_SECRET && process.env.QR_SIGNING_SECRET.trim().length > 0
    ? process.env.QR_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  verifiedUser?: DecodedIdToken;
}

function signQrEnvelope(sessionId: string, courseId: string, nonce: string, expiresAt: number): string {
  const canonical = `${sessionId}|${courseId}|${nonce}|${expiresAt}`;
  return crypto.createHmac('sha256', QR_SIGNING_SECRET).update(canonical).digest('hex');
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
    next();
  } catch {
    res.status(401).json({ ok: false, error: 'Invalid or expired Firebase ID token.' });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'athena-academic-server',
      projectId: firebaseConfig.projectId,
    });
  });

  app.post('/api/attendance/qr/sign', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
    const courseId = typeof body?.courseId === 'string' ? body.courseId.trim() : '';
    const rawTtl = typeof body?.ttlSeconds === 'number' ? body.ttlSeconds : 180;
    const ttlSeconds = Math.min(Math.max(Math.round(rawTtl), 30), 1800);

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(courseId)) {
      res.status(400).json({ ok: false, error: 'Invalid sessionId or courseId format.' });
      return;
    }

    const issuedAt = Date.now();
    const expiresAt = issuedAt + ttlSeconds * 1000;
    const nonce = crypto.randomBytes(12).toString('hex');
    const signature = signQrEnvelope(sessionId, courseId, nonce, expiresAt);

    const payload = {
      type: 'athena-attendance-v2',
      sessionId,
      courseId,
      nonce,
      issuedAt,
      expiresAt,
      signature,
    };

    res.json({ ok: true, payload, encodedPayload: JSON.stringify(payload) });
  });

  app.post('/api/attendance/qr/verify', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawPayload = body?.payload;
    if (!rawPayload || typeof rawPayload !== 'object') {
      res.status(400).json({ ok: false, valid: false, reason: 'Malformed QR payload.' });
      return;
    }
    const p = rawPayload as Record<string, unknown>;
    const sessionId = typeof p.sessionId === 'string' ? p.sessionId : '';
    const courseId = typeof p.courseId === 'string' ? p.courseId : '';
    const nonce = typeof p.nonce === 'string' ? p.nonce : '';
    const expiresAt = typeof p.expiresAt === 'number' ? p.expiresAt : 0;
    const signature = typeof p.signature === 'string' ? p.signature : '';

    if (
      p.type !== 'athena-attendance-v2' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(courseId) ||
      !/^[a-f0-9]{16,64}$/.test(nonce) ||
      !/^[a-f0-9]{64}$/.test(signature)
    ) {
      res.status(400).json({ ok: false, valid: false, reason: 'Invalid QR token fields.' });
      return;
    }

    if (Date.now() > expiresAt) {
      res.status(400).json({ ok: false, valid: false, reason: 'Attendance session QR code has expired.' });
      return;
    }

    const expected = signQrEnvelope(sessionId, courseId, nonce, expiresAt);
    const sigBuf = Buffer.from(signature, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ ok: false, valid: false, reason: 'Invalid QR signature.' });
      return;
    }

    res.json({
      ok: true,
      valid: true,
      sessionId,
      courseId,
      nonce,
      expiresAt,
      uid: req.verifiedUser?.uid,
    });
  });

  app.post('/api/imports/validate', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const kind = body?.kind;
    const csvText = body?.csvText;
    if ((kind !== 'users' && kind !== 'courses') || typeof csvText !== 'string' || csvText.length > 512000) {
      res.status(400).json({ ok: false, error: 'Invalid import payload or file too large.' });
      return;
    }

    if (kind === 'users') {
      const result = parseUsersCsv(csvText);
      res.json({ ok: true, kind, ...result });
      return;
    }
    const result = parseCoursesCsv(csvText);
    res.json({ ok: true, kind, ...result });
  });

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

startServer().catch((err) => {
  console.error('Failed to start Athena server:', err);
  process.exit(1);
});
