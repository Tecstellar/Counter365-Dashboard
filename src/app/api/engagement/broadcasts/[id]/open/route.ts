import { NextRequest, NextResponse } from 'next/server';
import { getEngagementSupabase } from '../../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const broadcastId = String(context?.params?.id || '').trim();
    const body = await req.json().catch(() => ({}));
    const shopId = String(body?.shopId || '').trim();
    const action = body?.action === 'viewed' ? 'viewed' : 'clicked';

    if (!broadcastId || !shopId) {
      return NextResponse.json({ success: false, message: 'broadcastId and shopId are required.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    await supabase.from('broadcast_interactions').insert({
      broadcast_id: broadcastId,
      shop_id: shopId,
      status: action,
      created_at: new Date().toISOString(),
    });

    const { data: interactions } = await supabase
      .from('broadcast_interactions')
      .select('shop_id, status')
      .eq('broadcast_id', broadcastId)
      .in('status', ['viewed', 'clicked']);

    const uniqueShops = new Set((interactions || []).map((i: any) => String(i.shop_id)));
    const totalOpens = (interactions || []).length;

    await supabase
      .from('app_broadcasts')
      .update({
        unique_opens: uniqueShops.size,
        total_opens: totalOpens,
      })
      .eq('id', broadcastId);

    return NextResponse.json({
      success: true,
      data: { uniqueOpens: uniqueShops.size, totalOpens },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to record broadcast open.' },
      { status: 500 }
    );
  }
}
