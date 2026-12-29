import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_TTL_SECONDS,
  getSessionFromRequest,
  setSessionCookie,
  signSessionToken,
} from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);

  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const response = NextResponse.json({
    authenticated: true,
    user: {
      id: session.sub,
      email: session.email,
      role: session.role,
      name: session.name,
      access_type: session.access_type || 'full',
      allowed_modules: session.allowed_modules || [],
      loginAt: new Date(session.iat * 1000).toISOString(),
    },
  });

  // Sliding renewal: refresh cookie automatically when past 20% of TTL (or missing full remaining lifetime)
  const nowSec = Math.floor(Date.now() / 1000);
  const remainingSec = session.exp - nowSec;
  if (remainingSec < SESSION_TTL_SECONDS * 0.8) {
    try {
      const renewedToken = await signSessionToken({
        sub: session.sub,
        email: session.email,
        role: session.role,
        name: session.name,
        access_type: session.access_type || 'full',
        allowed_modules: session.allowed_modules || [],
      });
      setSessionCookie(response, renewedToken, SESSION_TTL_SECONDS);
    } catch {
      // Keep current valid session response even if re-sign fails
    }
  }

  return response;
}
