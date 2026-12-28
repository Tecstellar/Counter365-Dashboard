import { NextRequest, NextResponse } from 'next/server';
import {
  getEngagementSupabase,
  normalizeAudienceFromDb,
  normalizeFrequencyFromDb,
  parseImagesList,
  parseRowMeta,
  resolveTargetShopIds,
} from '../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const shopId = String(req.nextUrl.searchParams.get('shopId') || '').trim();
    if (!shopId) {
      return NextResponse.json({ success: false, message: 'shopId query parameter is required.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    const now = Date.now();

    const [{ data: rawPopups }, { data: interactions }, { data: dismissals }] = await Promise.all([
      supabase
        .from('app_broadcasts')
        .select('*')
        .in('type', ['popup', 'in_app'])
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('broadcast_interactions')
        .select('broadcast_id, status, created_at')
        .eq('shop_id', shopId),
      supabase
        .from('in_app_popup_dismissals')
        .select('popup_id, dismissed_at')
        .eq('shop_id', shopId),
    ]);

    const permanentlyDismissed = new Set<string>(
      (dismissals || []).map((d: any) => String(d.popup_id))
    );

    const viewDatesByPopup: Record<string, string[]> = {};
    (interactions || []).forEach((item: any) => {
      if (!item?.broadcast_id) return;
      if (item.status === 'dismissed' || item.status === 'clicked') {
        permanentlyDismissed.add(String(item.broadcast_id));
      }
      if (item.status === 'viewed' && item.created_at) {
        const key = String(item.broadcast_id);
        if (!viewDatesByPopup[key]) viewDatesByPopup[key] = [];
        viewDatesByPopup[key].push(String(item.created_at).slice(0, 10));
      }
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const eligible: any[] = [];

    for (const row of rawPopups || []) {
      const meta = parseRowMeta(row);
      const isActive =
        row.is_active !== undefined && row.is_active !== null
          ? Boolean(row.is_active)
          : meta.is_active !== undefined
          ? Boolean(meta.is_active)
          : row.status === 'sent' || row.status === 'scheduled';

      if (!isActive) continue;
      if (row.scheduled_for && new Date(row.scheduled_for).getTime() > now) continue;
      if (row.expires_at && new Date(row.expires_at).getTime() < now) continue;

      const frequency = normalizeFrequencyFromDb(row.frequency ?? meta.frequency);
      if (permanentlyDismissed.has(row.id) && frequency === 'once_ever') continue;
      const views = viewDatesByPopup[row.id] || [];
      if (frequency === 'once_ever' && views.length > 0) continue;
      if (frequency === 'once_per_day' && views.includes(todayStr)) continue;

      const targetAudience = normalizeAudienceFromDb(row, meta);
      const matchedIds = await resolveTargetShopIds({
        targetAudience,
        targetShopId: row.target_shop_id,
        targetState: row.target_state || meta.target_state,
        targetCity: row.target_city,
      });

      if (!matchedIds.includes(shopId)) continue;

      const images = parseImagesList(row, meta);
      const placementRaw =
        row.placement || meta.placement || (row.type === 'in_app' ? 'banner' : 'full_screen');

      eligible.push({
        id: row.id,
        title: row.title || meta.title || null,
        offerText: row.offer_text ?? meta.offer_text ?? meta.text ?? null,
        callNumber: row.call_number ?? meta.call_number ?? null,
        placement: placementRaw === 'banner' || placementRaw === 'banner_25' ? 'banner_25' : 'full_screen_75',
        displayType: (row.display_type || meta.display_type) === 'carousel' ? 'carousel' : 'single_image',
        frequency,
        images,
        canDismiss: row.is_dismissible !== false,
      });
    }

    return NextResponse.json({ success: true, data: eligible });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to load active pop-ups.' },
      { status: 500 }
    );
  }
}
