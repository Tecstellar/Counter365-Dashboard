import type { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'counter365_admin_session';
export const LEGACY_SESSION_COOKIE_NAME = 'counterpro_admin_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days (with sliding renewal in /api/auth/me)

export interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
  access_type?: 'full' | 'strict';
  allowed_modules?: string[];
  iat: number;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getSessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.trim().length < 16) return null;
  return secret.trim();
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function computeSignature(data: string, secret: string): Promise<Uint8Array> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(data));
  return new Uint8Array(sig);
}

export async function signSessionToken(
  user: Omit<SessionPayload, 'iat' | 'exp'>,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('ADMIN_SESSION_SECRET is not configured.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...user,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const payloadEncoded = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const signatureBytes = await computeSignature(payloadEncoded, secret);
  const signatureEncoded = bytesToBase64Url(signatureBytes);

  return `${payloadEncoded}.${signatureEncoded}`;
}

export async function verifySessionToken(token?: string | null): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;

  const secret = getSessionSecret();
  if (!secret) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadEncoded, signatureEncoded] = parts;
  if (!payloadEncoded || !signatureEncoded) return null;

  const providedSig = base64UrlToBytes(signatureEncoded);
  if (!providedSig) return null;

  const expectedSig = await computeSignature(payloadEncoded, secret);
  if (!constantTimeEqualBytes(providedSig, expectedSig)) return null;

  const payloadBytes = base64UrlToBytes(payloadEncoded);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as SessionPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.email !== 'string' || !parsed.email.trim()) return null;
    if (typeof parsed.exp !== 'number' || typeof parsed.iat !== 'number') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) return null;

    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionFromRequest(req: NextRequest): Promise<SessionPayload | null> {
  const cookie = req.cookies.get(SESSION_COOKIE_NAME);
  if (!cookie?.value) return null;
  return verifySessionToken(cookie.value);
}

export function setSessionCookie(
  res: NextResponse,
  token: string,
  ttlSeconds: number = SESSION_TTL_SECONDS
): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ttlSeconds,
  });
  // Clear legacy fixed cookie name if present
  res.cookies.set(LEGACY_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  const opts = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 0,
  };
  res.cookies.set(SESSION_COOKIE_NAME, '', opts);
  res.cookies.set(LEGACY_SESSION_COOKIE_NAME, '', opts);
}
