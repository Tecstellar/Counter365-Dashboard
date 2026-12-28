import { NextRequest, NextResponse } from 'next/server';
import { getEngagementSupabase } from '../../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const popupId = String(context?.params?.id || '').trim();
    const body = await req.json().catch(() => ({}));
    const shopId = String(body?.shopId || '').trim();

    if (!popupId || !shopId) {
      return NextResponse.json({ success: false, message: 'popupId and shopId are required.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    await supabase.from('broadcast_interactions').insert({
      broadcast_id: popupId,
      shop_id: shopId,
      status: 'viewed',
      created_at: new Date().toISOString(),
    });

    const { data: row } = await supabase
      .from('app_broadcasts')
      .select('id, views_count')
      .eq('id', popupId)
      .maybeSingle();

    if (row) {
      await supabase
        .from('app_broadcasts')
        .update({ views_count: Number(row.views_count || 0) + 1 })
        .eq('id', popupId);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to record popup view.' },
      { status: 500 }
    );
  }
}
