import crypto from 'crypto';

const SCRYPT_PREFIX = 'scrypt';
const KEY_LENGTH = 64;

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, KEY_LENGTH).toString('hex');
  return `${SCRYPT_PREFIX}:${salt}:${derived}`;
}

export function verifyPassword(
  plain: string,
  stored?: string | null
): { valid: boolean; needsUpgrade: boolean } {
  if (!plain || !stored || typeof stored !== 'string') {
    return { valid: false, needsUpgrade: false };
  }

  if (stored.startsWith(`${SCRYPT_PREFIX}:`)) {
    const parts = stored.split(':');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex) return { valid: false, needsUpgrade: false };

    try {
      const expected = Buffer.from(hashHex, 'hex');
      const actual = crypto.scryptSync(plain, salt, expected.length);
      if (expected.length !== actual.length) return { valid: false, needsUpgrade: false };
      return {
        valid: crypto.timingSafeEqual(expected, actual),
        needsUpgrade: false,
      };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Legacy plaintext row compatibility: compare safely and flag for scrypt upgrade
  const valid = timingSafeStringEqual(plain, stored);
  return { valid, needsUpgrade: valid };
}
