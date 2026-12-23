import type { NextRequest } from 'next/server';

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_TRACKED_KEYS = 500;

interface RateEntry {
  failures: number[];
}

const attemptStore = new Map<string, RateEntry>();

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function pruneExpired(now: number) {
  if (attemptStore.size <= MAX_TRACKED_KEYS) return;
  for (const [key, entry] of Array.from(attemptStore.entries())) {
    const fresh = entry.failures.filter((ts) => now - ts < WINDOW_MS);
    if (fresh.length === 0) {
      attemptStore.delete(key);
    } else {
      entry.failures = fresh;
    }
  }
}

export function checkLoginRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = attemptStore.get(ip);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };

  entry.failures = entry.failures.filter((ts) => now - ts < WINDOW_MS);
  if (entry.failures.length === 0) {
    attemptStore.delete(ip);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.failures.length >= MAX_FAILED_ATTEMPTS) {
    const oldest = entry.failures[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  pruneExpired(now);
  const existing = attemptStore.get(ip);
  if (existing) {
    existing.failures = existing.failures.filter((ts) => now - ts < WINDOW_MS);
    existing.failures.push(now);
  } else {
    attemptStore.set(ip, { failures: [now] });
  }
}

export function clearLoginAttempts(ip: string): void {
  attemptStore.delete(ip);
}
