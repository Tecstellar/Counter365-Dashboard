import fs from 'fs';
import path from 'path';
import os from 'os';

/**
 * Reads a JSON array from `<cwd>/data/<fileName>` with fallback to OS temp directory.
 * Never throws on read-only serverless filesystems (e.g. Vercel /var/task).
 */
export function readSafeJsonArray<T = any>(fileName: string): T[] {
  const candidates = [
    path.join(process.cwd(), 'data', fileName),
    path.join(os.tmpdir(), 'counter365-data', fileName),
  ];

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore read/parse errors and try next location
    }
  }
  return [];
}

/**
 * Best-effort persistence of a JSON array to `<cwd>/data/<fileName>` or `/tmp/counter365-data/<fileName>`.
 * Silently no-ops if filesystem is read-only so API handlers never fail with EROFS 500.
 */
export function writeSafeJsonArray<T = any>(fileName: string, list: T[]): void {
  const dirs = [
    path.join(process.cwd(), 'data'),
    path.join(os.tmpdir(), 'counter365-data'),
  ];

  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(path.join(dir, fileName), JSON.stringify(list, null, 2), 'utf-8');
      return;
    } catch {
      // Read-only filesystem (e.g. Vercel) — fall through to /tmp or ignore
    }
  }
}
