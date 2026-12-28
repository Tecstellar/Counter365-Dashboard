import { NextRequest, NextResponse } from 'next/server';
import { authorizeEngagementRequest, fetchEngagementOverviewData } from '../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authorizeEngagementRequest(req, false);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const data = await fetchEngagementOverviewData();
    return NextResponse.json(
      { success: true, data },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          Pragma: 'no-cache',
        },
      }
    );
  } catch (err: any) {
    console.error('[Engagement Overview] Error:', err);
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to load engagement data.' },
      { status: 500 }
    );
  }
}
