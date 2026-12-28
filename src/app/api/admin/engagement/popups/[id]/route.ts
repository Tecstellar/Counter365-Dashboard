import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  EngagementAudienceSegment,
  getEngagementSupabase,
  normalizeFrequencyFromDb,
  parseRowMeta,
  toDbAudience,
} from '../../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const id = String(context?.params?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Invalid pop-up ID.' }, { status: 400 });
    }

    const body = await req.json();
    const supabase = getEngagementSupabase();

    const { data: existing, error: fetchErr } = await supabase
      .from('app_broadcasts')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ success: false, message: 'Pop-up not found.' }, { status: 404 });
    }

    const prevMeta = parseRowMeta(existing);
    const nowIso = new Date().toISOString();

    // Quick active toggle only (Push / Stop buttons)
    const isToggleOnly =
      typeof body?.isActive === 'boolean' &&
      body?.placement === undefined &&
      body?.images === undefined &&
      body?.startDate === undefined;

    if (isToggleOnly) {
      const isActive = Boolean(body.isActive);
      const nextMeta = { ...prevMeta, is_active: isActive };

      const { error } = await supabase
        .from('app_broadcasts')
        .update({
          status: isActive ? 'sent' : 'draft',
          is_active: isActive,
          message: JSON.stringify(nextMeta),
          updated_at: nowIso,
        })
        .eq('id', id);

      if (error) {
        const retry = await supabase
          .from('app_broadcasts')
          .update({
            status: isActive ? 'sent' : 'draft',
            message: JSON.stringify(nextMeta),
            updated_at: nowIso,
          })
          .eq('id', id);
        if (retry.error) {
          return NextResponse.json({ success: false, message: retry.error.message }, { status: 500 });
        }
      }

      return NextResponse.json({ success: true });
    }

    // Full Edit mode
    const title = body?.title !== undefined ? (body.title ? String(body.title).trim() : null) : existing.title;
    const offerText =
      body?.offerText !== undefined
        ? body.offerText
          ? String(body.offerText).trim()
          : null
        : prevMeta.offer_text || null;
    const callNumber =
      body?.callNumber !== undefined
        ? body.callNumber
          ? String(body.callNumber).trim()
          : null
        : prevMeta.call_number || null;
    const targetAudience = (body?.targetAudience ||
      prevMeta.audience_segment ||
      existing.target_audience ||
      'all') as EngagementAudienceSegment;
    const targetShopId =
      body?.targetShopId !== undefined ? (body.targetShopId ? String(body.targetShopId).trim() : null) : existing.target_shop_id;
    const targetState =
      body?.targetState !== undefined ? (body.targetState ? String(body.targetState).trim() : null) : prevMeta.target_state;
    const targetCity =
      body?.targetCity !== undefined ? (body.targetCity ? String(body.targetCity).trim() : null) : existing.target_city;
    const placement = body?.placement === 'banner_25' ? 'banner_25' : 'full_screen_75';
    const displayType = body?.displayType === 'carousel' ? 'carousel' : 'single_image';
    const frequency = normalizeFrequencyFromDb(body?.frequency ?? prevMeta.frequency);
    const images: string[] = Array.isArray(body?.images)
      ? body.images.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
      : Array.isArray(prevMeta.images)
      ? prevMeta.images
      : [];
    const dismissible = body?.dismissible !== undefined ? Boolean(body.dismissible) : existing.is_dismissible !== false;
    const isActive = body?.isActive !== undefined ? Boolean(body.isActive) : true;
    const startDt = body?.startDate ? new Date(String(body.startDate)) : new Date(existing.scheduled_for || existing.created_at);
    const endDt = body?.endDate ? new Date(String(body.endDate)) : new Date(existing.expires_at || Date.now() + 7 * 86400000);

    if (images.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Please keep at least one creative image.' },
        { status: 400 }
      );
    }
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || endDt < startDt) {
      return NextResponse.json(
        { success: false, message: 'Invalid Starts At / Ends At timestamps.' },
        { status: 400 }
      );
    }

    const dbPlacement = placement === 'banner_25' ? 'banner' : 'full_screen';
    const dbDisplayType = displayType === 'carousel' ? 'carousel' : 'single';
    const dbImages = dbDisplayType === 'single' ? images.slice(0, 1) : images.slice(0, 10);
    const dbAudience = toDbAudience(targetAudience);

    const nextMeta = {
      ...prevMeta,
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

    const baseUpdate = {
      title: title || '',
      message: JSON.stringify(nextMeta),
      type: dbPlacement === 'banner' ? 'in_app' : 'popup',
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
      updated_at: nowIso,
    };

    let { error } = await supabase
      .from('app_broadcasts')
      .update({
        ...baseUpdate,
        placement: dbPlacement,
        display_type: dbDisplayType,
        target_state: targetState && targetState !== 'all' ? targetState : 'all',
        images: dbImages,
        is_active: isActive,
        frequency,
        offer_text: offerText,
        call_number: callNumber,
      })
      .eq('id', id);

    if (error) {
      const retry = await supabase.from('app_broadcasts').update(baseUpdate).eq('id', id);
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to update pop-up.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const id = String(context?.params?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Invalid pop-up ID.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    const { error } = await supabase.from('app_broadcasts').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to delete pop-up.' },
      { status: 500 }
    );
  }
}
