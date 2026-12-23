import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '../../../../lib/session';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);

  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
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
}
