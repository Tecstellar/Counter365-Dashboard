import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  processDueScheduledBroadcasts,
} from '../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const authHeader = (req.headers.get('authorization') || '').trim();
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) return true;
  if (req.headers.get('x-vercel-cron') === '1') return true;
  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    const auth = await authorizeEngagementRequest(req, true);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
  }

  const processed = await processDueScheduledBroadcasts();
  return NextResponse.json({ success: true, processed });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
