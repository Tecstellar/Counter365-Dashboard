import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from './lib/session';
import { getCorsHeaders } from './lib/cors';

export async function middleware(req: NextRequest) {
  if (req.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: getCorsHeaders(req),
    });
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401, headers: getCorsHeaders(req) }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/admin/:path*', '/api/support/query'],
};
