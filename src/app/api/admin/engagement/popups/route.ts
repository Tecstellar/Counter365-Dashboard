import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  EngagementAudienceSegment,
  getEngagementSupabase,
  normalizeFrequencyFromDb,
  toDbAudience,
} from '../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const title = body?.title ? String(body.title).trim() : null;
    const offerText = body?.offerText ? String(body.offerText).trim() : null;
    const callNumber = body?.callNumber ? String(body.callNumber).trim() : null;
    const targetAudience = (body?.targetAudience || 'all') as EngagementAudienceSegment;
    const targetShopId = body?.targetShopId ? String(body.targetShopId).trim() : null;
    const targetState = body?.targetState ? String(body.targetState).trim() : null;
    const targetCity = body?.targetCity ? String(body.targetCity).trim() : null;
    const placement = body?.placement === 'banner_25' ? 'banner_25' : 'full_screen_75';
    const displayType = body?.displayType === 'carousel' ? 'carousel' : 'single_image';
    const frequency = normalizeFrequencyFromDb(body?.frequency);
    const images: string[] = Array.isArray(body?.images)
      ? body.images.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    const dismissible = body?.dismissible !== false;
    const isActive = body?.isActive !== false;
    const startDateRaw = String(body?.startDate || '').trim();
    const endDateRaw = String(body?.endDate || '').trim();

    if (images.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Please upload at least one creative image.' },
        { status: 400 }
      );
    }

    if (targetAudience === 'individual' && !targetShopId) {
      return NextResponse.json(
        { success: false, message: 'Please select an individual user account.' },
        { status: 400 }
      );
    }

    const startDt = startDateRaw ? new Date(startDateRaw) : new Date();
    const endDt = endDateRaw ? new Date(endDateRaw) : new Date(Date.now() + 7 * 86400000);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || endDt < startDt) {
      return NextResponse.json(
        { success: false, message: 'Please provide valid Starts At and Ends At timestamps.' },
        { status: 400 }
      );
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(endDateRaw)) {
      endDt.setUTCHours(23, 59, 59, 999);
    }

    const dbPlacement = placement === 'banner_25' ? 'banner' : 'full_screen';
    const dbDisplayType = displayType === 'carousel' ? 'carousel' : 'single';
    const dbImages = dbDisplayType === 'single' ? images.slice(0, 1) : images.slice(0, 10);
    const nowIso = new Date().toISOString();
    const createdBy = auth.session.email || auth.session.name || 'Super Admin';

    const metaPayload = {
      title: title || '',
      offer_text: offerText || '',
      text: offerText || '',
      call_number: callNumber || '',
      placement: dbPlacement,
      display_type: dbDisplayType,
      target_state: targetState && targetState !== 'all' ? targetState : 'all',
      audience_segment: targetAudience,
      is_active: isActive,
      images: dbImages,
      frequency,
    };

    const dbAudience = toDbAudience(targetAudience);
    const baseRow = {
      title: title || '',
      message: JSON.stringify(metaPayload),
      type: dbPlacement === 'banner' ? 'in_app' : 'popup',
      priority: 'normal',
      target_audience: dbAudience,
      target_shop_id: targetAudience === 'individual' ? targetShopId : null,
      target_city: targetCity && targetCity !== 'all' ? targetCity : null,
      image_url: dbImages.length > 1 ? JSON.stringify(dbImages) : dbImages[0],
      action_label: callNumber ? `Call ${callNumber}` : null,
      action_deep_link: callNumber ? `tel:${callNumber}` : null,
      is_dismissible: dismissible,
      max_impressions: frequency === 'once_ever' ? 1 : null,
      status: isActive ? 'sent' : 'draft',
      scheduled_for: startDt.toISOString(),
      expires_at: endDt.toISOString(),
      sent_at: isActive ? nowIso : null,
      created_by: createdBy,
      updated_at: nowIso,
    };

    const supabase = getEngagementSupabase();
    let { data, error } = await supabase
      .from('app_broadcasts')
      .insert({
        ...baseRow,
        placement: dbPlacement,
        display_type: dbDisplayType,
        target_state: targetState && targetState !== 'all' ? targetState : 'all',
        images: dbImages,
        is_active: isActive,
        frequency,
        offer_text: offerText,
        call_number: callNumber,
        views_count: 0,
      })
      .select('*')
      .single();

    if (error) {
      const retry = await supabase
        .from('app_broadcasts')
        .insert({
          ...baseRow,
          target_audience: targetAudience === 'individual' ? 'specific_shop' : dbAudience,
        })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      return NextResponse.json(
        { success: false, message: error?.message || 'Failed to create promo pop-up.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: data.id,
          title,
          offerText,
          callNumber,
          targetAudience,
          targetShopId,
          targetState: targetState && targetState !== 'all' ? targetState : null,
          targetCity: targetCity && targetCity !== 'all' ? targetCity : null,
          placement,
          displayType,
          frequency,
          images: dbImages,
          dismissible,
          startDate: startDt.toISOString(),
          endDate: endDt.toISOString(),
          isActive,
          viewsCount: 0,
          createdBy,
          createdAt: data.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[Engagement Create Popup] Error:', err);
    return NextResponse.json(
      { success: false, message: err?.message || 'Could not create promo pop-up.' },
      { status: 500 }
    );
  }
}
