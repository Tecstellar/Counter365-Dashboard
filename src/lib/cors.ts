import type { NextRequest } from 'next/server';

const ALLOWED_ORIGINS = new Set<string>([
  'https://counter365-admin.tecstellar.com',
  'https://counter365-dashboard.vercel.app',
]);

if (process.env.NEXT_PUBLIC_DASHBOARD_ORIGIN) {
  ALLOWED_ORIGINS.add(process.env.NEXT_PUBLIC_DASHBOARD_ORIGIN.trim());
}

if (process.env.NODE_ENV !== 'production') {
  ALLOWED_ORIGINS.add('http://localhost:3000');
  ALLOWED_ORIGINS.add('http://127.0.0.1:3000');
}

export function getCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin')?.trim() || '';
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }

  return headers;
}
