export const ROLLING_WINDOW_MS = 15_000;
export const DEFAULT_CAMPUS_RADIUS_METERS = 150;

const textEncoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateSessionSecret(): string {
  const bytes = new Uint8Array(24);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toBase64Url(bytes);
}

export function getTimeStep(timestampMs = Date.now()): number {
  return Math.floor(timestampMs / ROLLING_WINDOW_MS);
}

export interface RollingWindowProgress {
  step: number;
  remainingMs: number;
  remainingSeconds: number;
  progressPct: number;
}

export function getStepProgress(timestampMs = Date.now()): RollingWindowProgress {
  const step = getTimeStep(timestampMs);
  const elapsedMs = ((timestampMs % ROLLING_WINDOW_MS) + ROLLING_WINDOW_MS) % ROLLING_WINDOW_MS;
  const remainingMs = Math.max(0, ROLLING_WINDOW_MS - elapsedMs);
  const remainingSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const progressPct = Math.max(0, Math.min(100, (remainingMs / ROLLING_WINDOW_MS) * 100));
  return { step, remainingMs, remainingSeconds, progressPct };
}

async function computeHmacBytes(sessionSecret: string, message: string): Promise<Uint8Array> {
  const subtle =
    typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.');
  }

  const key = await subtle.importKey(
    'raw',
    textEncoder.encode(sessionSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await subtle.sign('HMAC', key, textEncoder.encode(message));
  return new Uint8Array(sigBuf);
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

export interface SignedRollingStep {
  sessionId: string;
  step: number;
  sig: string;
  code6: string;
  uri: string;
}

export async function signRollingStep(
  sessionId: string,
  sessionSecret: string,
  step = getTimeStep()
): Promise<SignedRollingStep> {
  const hmacBytes = await computeHmacBytes(sessionSecret, `${sessionId}:${step}`);
  const sig = toBase64Url(hmacBytes);
  const code6 = extractSixDigitCode(hmacBytes);
  const uri = `athena://checkin?s=${encodeURIComponent(sessionId)}&t=${step}&sig=${encodeURIComponent(sig)}`;
  return { sessionId, step, sig, code6, uri };
}

export type ParsedRollingInput =
  | { kind: 'qr'; sessionId: string; step: number; sig: string }
  | { kind: 'code'; code6: string }
  | { kind: 'invalid' };

export function parseRollingInput(raw: string): ParsedRollingInput {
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
      const s = url.searchParams.get('s') ?? url.searchParams.get('sessionId') ?? '';
      const tRaw = url.searchParams.get('t');
      const sig = url.searchParams.get('sig') ?? '';
      const step = tRaw !== null ? Number(tRaw) : NaN;
      if (s && Number.isInteger(step) && step >= 0 && sig) {
        return { kind: 'qr', sessionId: s, step, sig };
      }
      return { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const s =
        typeof parsed.s === 'string'
          ? parsed.s
          : typeof parsed.sessionId === 'string'
          ? parsed.sessionId
          : '';
      const step = typeof parsed.t === 'number' ? parsed.t : NaN;
      const sig = typeof parsed.sig === 'string' ? parsed.sig : '';
      if (s && Number.isInteger(step) && step >= 0 && sig) {
        return { kind: 'qr', sessionId: s, step, sig };
      }
    } catch {
      return { kind: 'invalid' };
    }
  }

  return { kind: 'invalid' };
}

export type RollingVerifyResult =
  | { ok: true; matchedStep: number }
  | { ok: false; reason: 'expired' | 'invalid'; message: string };

export async function verifyRollingQrToken(params: {
  sessionId: string;
  sessionSecret: string;
  step: number;
  sig: string;
  nowMs?: number;
}): Promise<RollingVerifyResult> {
  const { sessionId, sessionSecret, step, sig, nowMs = Date.now() } = params;
  if (!sessionId || !sessionSecret || !Number.isInteger(step) || !sig) {
    return { ok: false, reason: 'invalid', message: 'Invalid or incomplete QR token.' };
  }

  const expected = await signRollingStep(sessionId, sessionSecret, step);
  if (!constantTimeEqual(expected.sig, sig.trim())) {
    return { ok: false, reason: 'invalid', message: 'Invalid QR signature.' };
  }

  const currentStep = getTimeStep(nowMs);
  if (step === currentStep || step === currentStep - 1) {
    return { ok: true, matchedStep: step };
  }

  return {
    ok: false,
    reason: 'expired',
    message: 'QR expired — scan the live screen',
  };
}

export async function verifyRollingCode(params: {
  sessionId: string;
  sessionSecret: string;
  code6: string;
  nowMs?: number;
}): Promise<RollingVerifyResult> {
  const { sessionId, sessionSecret, code6, nowMs = Date.now() } = params;
  const cleanCode = code6.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, reason: 'invalid', message: 'Enter a valid 6-digit rolling code.' };
  }

  const currentStep = getTimeStep(nowMs);
  for (const candidateStep of [currentStep, currentStep - 1]) {
    const signed = await signRollingStep(sessionId, sessionSecret, candidateStep);
    if (constantTimeEqual(signed.code6, cleanCode)) {
      return { ok: true, matchedStep: candidateStep };
    }
  }

  // Distinguish recently expired 6-digit codes (up to 60s old) from wrong codes
  for (let offset = 2; offset <= 4; offset += 1) {
    const signed = await signRollingStep(sessionId, sessionSecret, currentStep - offset);
    if (constantTimeEqual(signed.code6, cleanCode)) {
      return {
        ok: false,
        reason: 'expired',
        message: 'QR expired — scan the live screen',
      };
    }
  }

  return { ok: false, reason: 'invalid', message: 'Invalid 6-digit rolling code.' };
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

export function requestBrowserCoordinates(): Promise<
  { ok: true; lat: number; lng: number } | { ok: false; error: string }
> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      ok: false,
      error: 'Geolocation is unavailable in this browser.',
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          ok: true,
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            ok: false,
            error: 'Location permission denied. Enable GPS or ask your lecturer for an override.',
          });
        } else if (err.code === err.TIMEOUT) {
          resolve({
            ok: false,
            error: 'GPS location lookup timed out. Retry or ask your lecturer for an override.',
          });
        } else {
          resolve({
            ok: false,
            error: 'Unable to determine your GPS location. Ask your lecturer for an override.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 15000,
      }
    );
  });
}
