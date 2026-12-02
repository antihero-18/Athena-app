export const ROLLING_WINDOW_MS = 15_000;
export const DEFAULT_CAMPUS_RADIUS_METERS = 150;
const CODE_VERIFIER_ITERATIONS = 5000;

const textEncoder = new TextEncoder();

let serverClockOffsetMs = 0;
const lecturerPrivateKeyCache = new Map<string, JsonWebKey>();

export function cacheLecturerPrivateKey(sessionId: string, privateKey: JsonWebKey): void {
  if (sessionId && privateKey) {
    lecturerPrivateKeyCache.set(sessionId, privateKey);
  }
}

export function getCachedLecturerPrivateKey(sessionId: string): JsonWebKey | null {
  return lecturerPrivateKeyCache.get(sessionId) ?? null;
}

export function clearCachedLecturerPrivateKeys(): void {
  lecturerPrivateKeyCache.clear();
}

export function syncServerClockOffset(serverTimeMs: number, localNowMs = Date.now()): number {
  if (typeof serverTimeMs === 'number' && Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
    serverClockOffsetMs = serverTimeMs - localNowMs;
  }
  return serverClockOffsetMs;
}

export function getServerClockOffsetMs(): number {
  return serverClockOffsetMs;
}

export function getAdjustedNowMs(nowMs = Date.now()): number {
  return nowMs + serverClockOffsetMs;
}

export function resolveApiBaseUrl(): string {
  const metaEnv =
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, unknown> }).env
      ? ((import.meta as { env?: Record<string, unknown> }).env as Record<string, unknown>)
      : undefined;
  const raw = typeof metaEnv?.VITE_API_BASE_URL === 'string' ? metaEnv.VITE_API_BASE_URL.trim() : '';
  return raw.replace(/\/+$/, '');
}

export function buildApiUrl(routePath: string): string {
  const base = resolveApiBaseUrl();
  const normalizedPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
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
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toBase64Url(bytes);
}

export function getTimeStep(timestampMs = getAdjustedNowMs()): number {
  return Math.floor(timestampMs / ROLLING_WINDOW_MS);
}

export interface RollingWindowProgress {
  step: number;
  remainingMs: number;
  remainingSeconds: number;
  progressPct: number;
}

export function getStepProgress(timestampMs = getAdjustedNowMs()): RollingWindowProgress {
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

export interface SessionSigningKeyPair {
  publicVerifyKey: JsonWebKey;
  privateSigningKey: JsonWebKey;
}

export async function generateSessionSigningKeyPair(): Promise<SessionSigningKeyPair> {
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable.');
  }
  const pair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const [publicJwk, privateJwk] = await Promise.all([
    subtle.exportKey('jwk', pair.publicKey),
    subtle.exportKey('jwk', pair.privateKey),
  ]);
  return {
    publicVerifyKey: publicJwk,
    privateSigningKey: privateJwk,
  };
}

export async function deriveStaticStepCode(
  privateSigningKey: JsonWebKey,
  sessionId: string,
  step: number
): Promise<string> {
  const keySeed = `${privateSigningKey.d ?? ''}:${privateSigningKey.x ?? ''}`;
  const hmacBytes = await computeHmacBytes(keySeed, `code6:${sessionId}:${step}`);
  return extractSixDigitCode(hmacBytes);
}

export async function signEcdsaRollingStep(params: {
  sessionId: string;
  privateSigningKey: JsonWebKey;
  step?: number;
}): Promise<SignedRollingStep> {
  const { sessionId, privateSigningKey, step = getTimeStep() } = params;
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable.');
  }
  const cryptoKey = await subtle.importKey(
    'jwk',
    privateSigningKey,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const signatureBuf = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    textEncoder.encode(`${sessionId}:${step}`)
  );
  const sig = toBase64Url(new Uint8Array(signatureBuf));
  const code6 = await deriveStaticStepCode(privateSigningKey, sessionId, step);
  const uri = `athena://checkin?s=${encodeURIComponent(sessionId)}&t=${step}&sig=${encodeURIComponent(sig)}`;
  return { sessionId, step, sig, code6, uri };
}

export async function verifyEcdsaRollingQrToken(params: {
  sessionId: string;
  publicVerifyKey: JsonWebKey;
  step: number;
  sig: string;
  nowMs?: number;
}): Promise<RollingVerifyResult> {
  const { sessionId, publicVerifyKey, step, sig, nowMs = getAdjustedNowMs() } = params;
  if (!sessionId || !publicVerifyKey || !Number.isInteger(step) || !sig) {
    return { ok: false, reason: 'invalid', message: 'Invalid or incomplete QR token.' };
  }
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    return { ok: false, reason: 'invalid', message: 'Verification crypto API unavailable.' };
  }

  try {
    const verifyKey = await subtle.importKey(
      'jwk',
      publicVerifyKey,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const sigBytes = fromBase64Url(sig.trim());
    const sigCopy = new Uint8Array(sigBytes.length);
    sigCopy.set(sigBytes);
    const valid = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      sigCopy,
      textEncoder.encode(`${sessionId}:${step}`)
    );
    if (!valid) {
      return { ok: false, reason: 'invalid', message: 'Invalid QR signature.' };
    }
  } catch {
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

async function computePbkdf2VerifierHash(
  sessionId: string,
  step: number,
  code6: string,
  saltB64: string
): Promise<string> {
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable.');
  }
  const baseKey = await subtle.importKey(
    'raw',
    textEncoder.encode(`${sessionId}:${step}:${code6}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = fromBase64Url(saltB64);
  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: CODE_VERIFIER_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    128
  );
  return toBase64Url(new Uint8Array(bits));
}

export async function buildRollingCodeVerifier(params: {
  sessionId: string;
  privateSigningKey: JsonWebKey;
  step: number;
}): Promise<string> {
  const { sessionId, privateSigningKey, step } = params;
  const slots: string[] = [];
  for (const s of [step, step - 1]) {
    if (s < 0) continue;
    const code6 = await deriveStaticStepCode(privateSigningKey, sessionId, s);
    const saltBytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(saltBytes);
    const saltB64 = toBase64Url(saltBytes);
    const hashB64 = await computePbkdf2VerifierHash(sessionId, s, code6, saltB64);
    slots.push(`${s}:${saltB64}:${hashB64}`);
  }
  return slots.join('|');
}

export async function verifyRollingCodeVerifier(params: {
  sessionId: string;
  codeVerifier: string;
  code6: string;
  nowMs?: number;
}): Promise<RollingVerifyResult> {
  const { sessionId, codeVerifier, code6, nowMs = getAdjustedNowMs() } = params;
  const cleanCode = code6.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, reason: 'invalid', message: 'Enter a valid 6-digit rolling code.' };
  }

  const currentStep = getTimeStep(nowMs);
  const entries = codeVerifier
    .split('|')
    .map((part) => part.split(':'))
    .filter((parts) => parts.length === 3)
    .map(([stepStr, saltB64, hashB64]) => ({
      step: Number(stepStr),
      saltB64,
      hashB64,
    }))
    .filter((e) => Number.isInteger(e.step) && e.saltB64 && e.hashB64);

  let foundExpired = false;
  for (const entry of entries) {
    const expectedHash = await computePbkdf2VerifierHash(
      sessionId,
      entry.step,
      cleanCode,
      entry.saltB64
    );
    if (constantTimeEqual(expectedHash, entry.hashB64)) {
      if (entry.step === currentStep || entry.step === currentStep - 1) {
        return { ok: true, matchedStep: entry.step };
      }
      foundExpired = true;
    }
  }

  if (foundExpired) {
    return {
      ok: false,
      reason: 'expired',
      message: 'QR expired — scan the live screen',
    };
  }

  return { ok: false, reason: 'invalid', message: 'Invalid 6-digit rolling code.' };
}

export async function signRollingStep(
  sessionSecret: string,
  sessionIdOrStep: string,
  step = getTimeStep()
): Promise<SignedRollingStep> {
  // Preserve signature compatibility (sessionId, sessionSecret, step)
  const hmacBytes = await computeHmacBytes(sessionIdOrStep, `${sessionSecret}:${step}`);
  const sig = toBase64Url(hmacBytes);
  const code6 = extractSixDigitCode(hmacBytes);
  const uri = `athena://checkin?s=${encodeURIComponent(sessionSecret)}&t=${step}&sig=${encodeURIComponent(sig)}`;
  return { sessionId: sessionSecret, step, sig, code6, uri };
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
  const { sessionId, sessionSecret, step, sig, nowMs = getAdjustedNowMs() } = params;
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
  const { sessionId, sessionSecret, code6, nowMs = getAdjustedNowMs() } = params;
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
