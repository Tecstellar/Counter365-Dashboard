import { NextRequest, NextResponse } from 'next/server';
import { fetchProductAnalyticsData } from '../../../../lib/productAnalyticsService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    // 1. Query param for bypassing cache
    const { searchParams } = new URL(req.url);
    const forceRefresh = searchParams.get('refresh') === 'true' || searchParams.get('fresh') === '1';

    // 2. Fetch aggregated payload from service layer
    const data = await fetchProductAnalyticsData(forceRefresh);

    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': forceRefresh
          ? 'no-store, no-cache, must-revalidate'
          : 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error: any) {
    console.error('Error fetching Product Analytics:', error);
    return NextResponse.json(
      {
        error: 'Failed to load product analytics data',
        message: error?.message || 'Internal server error',
      },
      { status: 500 }
    );
  }
}
