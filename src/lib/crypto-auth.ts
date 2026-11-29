import crypto from 'crypto';

/**
 * Pure server-side cryptographic primitives for CHINTAMANI Identity & Owner MFA.
 * Zero external dependencies — built strictly on Node.js `crypto`:
 * - scrypt password hashing with 16-byte random salt + constant-time verify
 * - 256-bit opaque session tokens stored strictly as SHA-256 hashes
 * - Keyed HMAC-SHA256 6-digit Phone OTP hashes + constant-time verify
 * - AES-256-GCM authenticated encryption for stored Owner TOTP secrets
 * - RFC 6238 TOTP (30s window, SHA-1, 6 digits) with ±1 window skew tolerance
 * - Strict India +91 10-digit mobile phone normalization
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SCRYPT_KEY_LENGTH = 64;

let ephemeralSecretKey: Buffer | null = null;

function resolveMasterKey(secretInput?: string): Buffer {
  if (secretInput && secretInput.trim().length > 0) {
    return crypto.createHash('sha256').update(secretInput.trim()).digest();
  }
  if (!ephemeralSecretKey) {
    ephemeralSecretKey = crypto.randomBytes(32);
  }
  return ephemeralSecretKey;
}

/**
 * Normalizes an Indian mobile number to canonical E.164 (`+91XXXXXXXXXX`).
 * Accepts `9876543210`, `+91 98765 43210`, `09876543210`, or `91-9876543210`.
 * Rejects non-Indian prefixes or numbers not starting with 6-9.
 */
export function normalizeIndianPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  let digits = cleaned;

  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number (+91).');
  }

  return `+91${digits}`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `scrypt$16384$8$1$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) || !salt || !expectedHex) {
    return false;
  }

  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH, { N, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

export function hashOtpCode(phoneE164: string, otpCode: string, serverSecret?: string): string {
  const key = resolveMasterKey(serverSecret);
  return crypto.createHmac('sha256', key).update(`${phoneE164}:${otpCode}`).digest('hex');
}

export function verifyOtpCode(
  phoneE164: string,
  otpCode: string,
  expectedHash: string,
  serverSecret?: string,
): boolean {
  const candidate = hashOtpCode(phoneE164, otpCode, serverSecret);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptSecret(plaintext: string, serverSecret?: string): string {
  const key = resolveMasterKey(serverSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptSecret(encoded: string, serverSecret?: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Malformed encrypted secret payload.');
  }
  const key = resolveMasterKey(serverSecret);
  const iv = Buffer.from(parts[1], 'base64url');
  const authTag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

// ============================================================================
// RFC 6238 TOTP (Authenticator App MFA)
// ============================================================================

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function decodeBase32(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

export function generateTotpSecretBase32(): string {
  return encodeBase32(crypto.randomBytes(20));
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountEmail: string;
  secretBase32: string;
}): string {
  const issuer = encodeURIComponent(params.issuer);
  const label = encodeURIComponent(`${params.issuer}:${params.accountEmail}`);
  return `otpauth://totp/${label}?secret=${params.secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const key = decodeBase32(secretBase32);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  candidateCode: string,
  timestampMs = Date.now(),
  allowedSkewWindows = 1,
): boolean {
  const normalized = candidateCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  const candidateBuf = Buffer.from(normalized, 'utf8');
  for (let offset = -allowedSkewWindows; offset <= allowedSkewWindows; offset++) {
    const expected = generateTotpCode(secretBase32, timestampMs + offset * 30_000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(input: string): string {
  return input.trim().toUpperCase();
}
