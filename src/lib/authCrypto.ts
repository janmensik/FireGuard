import crypto from 'crypto';

const SESSION_PREFIX = 'fg1';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024; // 64 MB (N=32768, r=8 needs ~33.5 MB)

// Ephemeral fallback secret generated once per process if SESSION_SECRET is not set
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

// Pre-formatted dummy hash used to run constant-time scrypt when user is not found on login
export const DUMMY_PASSWORD_HASH =
  `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$` +
  '00112233445566778899aabbccddeeff$' +
  '0'.repeat(128);

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export function warnIfInsecureSessionConfig(): void {
  const configured = process.env.SESSION_SECRET?.trim() ?? '';
  if (process.env.NODE_ENV === 'production') {
    if (!configured) {
      console.warn(
        '[SECURITY] SESSION_SECRET is not set in production — using an ephemeral per-instance secret. Password sessions will invalidate across restarts/replicas. Configure a >=32-char random SESSION_SECRET.'
      );
    } else if (configured.length < 32) {
      console.warn(
        '[SECURITY] SESSION_SECRET is shorter than 32 characters. Generate a stronger secret (e.g., `openssl rand -hex 32`).'
      );
    }
  }
}

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export function needsPasswordRehash(storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return true;
  return (
    Number(parts[1]) < SCRYPT_N ||
    Number(parts[2]) !== SCRYPT_R ||
    Number(parts[3]) !== SCRYPT_P
  );
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');

  // Legacy 3-part format: scrypt$<salt>$<hash> (Node default N=16384, r=8, p=1)
  if (parts.length === 3 && parts[0] === 'scrypt') {
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const derivedBuf = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
        N: 16384,
        r: 8,
        p: 1,
        maxmem: SCRYPT_MAXMEM,
      });
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (derivedBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  // Modern 6-part format: scrypt$<N>$<r>$<p>$<salt>$<hash>
  if (parts.length === 6 && parts[0] === 'scrypt') {
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4];
    const expectedHex = parts[5];
    if (
      !Number.isInteger(N) ||
      N < 16384 ||
      N > 131072 ||
      !Number.isInteger(r) ||
      r < 1 ||
      r > 16 ||
      !Number.isInteger(p) ||
      p < 1 ||
      p > 4 ||
      !salt ||
      !expectedHex
    ) {
      return false;
    }
    try {
      const derivedBuf = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
        N,
        r,
        p,
        maxmem: Math.max(SCRYPT_MAXMEM, 256 * N * r),
      });
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (derivedBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  return false;
}

export interface SessionTokenPayload {
  uid: string;
  email: string;
  tv: number;
  exp: number;
}

export function signSessionToken(params: {
  uid: string;
  email: string;
  tokenVersion?: number;
}): string {
  const payload: SessionTokenPayload = {
    uid: params.uid,
    email: params.email,
    tv: typeof params.tokenVersion === 'number' ? params.tokenVersion : 1,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${SESSION_PREFIX}.${payloadB64}`)
    .digest('base64url');
  return `${SESSION_PREFIX}.${payloadB64}.${sig}`;
}

export function isSessionToken(token: string): boolean {
  return token.startsWith(`${SESSION_PREFIX}.`);
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== SESSION_PREFIX) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${SESSION_PREFIX}.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<SessionTokenPayload>;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      tv: typeof parsed.tv === 'number' ? parsed.tv : 1,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function generateInviteToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function generateLocalUid(): string {
  return `local-${crypto.randomBytes(16).toString('hex')}`;
}

export function generateStationId(): string {
  return `station-${crypto.randomBytes(6).toString('hex')}`;
}

export function isValidEmail(raw: string): boolean {
  const email = raw.trim();
  if (!email || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
