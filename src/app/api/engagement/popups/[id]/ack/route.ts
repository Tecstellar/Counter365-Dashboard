import { NextRequest, NextResponse } from 'next/server';
import { getEngagementSupabase, normalizeFrequencyFromDb, parseRowMeta } from '../../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const popupId = String(context?.params?.id || '').trim();
    const body = await req.json().catch(() => ({}));
    const shopId = String(body?.shopId || '').trim();
    const action = body?.action === 'clicked' ? 'clicked' : 'dismissed';

    if (!popupId || !shopId) {
      return NextResponse.json({ success: false, message: 'popupId and shopId are required.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    await supabase.from('broadcast_interactions').insert({
      broadcast_id: popupId,
      shop_id: shopId,
      status: action,
      created_at: new Date().toISOString(),
    });

    const { data: row } = await supabase
      .from('app_broadcasts')
      .select('id, frequency, message')
      .eq('id', popupId)
      .maybeSingle();

    if (row) {
      const freq = normalizeFrequencyFromDb(row.frequency ?? parseRowMeta(row).frequency);
      if (freq === 'once_ever') {
        await supabase
          .from('in_app_popup_dismissals')
          .upsert(
            { popup_id: popupId, shop_id: shopId, dismissed_at: new Date().toISOString() },
            { onConflict: 'popup_id,shop_id' }
          );
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to record popup ack.' },
      { status: 500 }
    );
  }
}
