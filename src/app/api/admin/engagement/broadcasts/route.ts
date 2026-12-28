import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  EngagementAudienceSegment,
  getEngagementSupabase,
  sendExpoPushForBroadcast,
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
    const rawTitle = String(body?.title || '').trim();
    const rawMessage = String(body?.message || '').trim();
    const title = rawTitle || 'Counter365 Update';
    const message = rawMessage || rawTitle;
    const targetAudience = (body?.targetAudience || 'all') as EngagementAudienceSegment;
    const targetShopId = body?.targetShopId ? String(body.targetShopId).trim() : null;
    const targetState = body?.targetState ? String(body.targetState).trim() : null;
    const targetCity = body?.targetCity ? String(body.targetCity).trim() : null;
    const imageUrl = body?.imageUrl ? String(body.imageUrl).trim() : null;
    const deliveryMode = body?.deliveryMode === 'scheduled' ? 'scheduled' : 'immediate';
    const scheduledAtRaw = body?.scheduledAt ? String(body.scheduledAt).trim() : null;

    if (!rawTitle && !rawMessage) {
      return NextResponse.json(
        { success: false, message: 'Title or Message is required to send a push broadcast.' },
        { status: 400 }
      );
    }

    if (targetAudience === 'individual' && !targetShopId) {
      return NextResponse.json(
        { success: false, message: 'Please select an individual user account.' },
        { status: 400 }
      );
    }

    let scheduledDate: Date | null = null;
    if (deliveryMode === 'scheduled') {
      if (!scheduledAtRaw) {
        return NextResponse.json(
          { success: false, message: 'Please pick a future date & time for scheduled delivery.' },
          { status: 400 }
        );
      }
      scheduledDate = new Date(scheduledAtRaw);
      if (Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now()) {
        return NextResponse.json(
          { success: false, message: 'Scheduled Send on time must be strictly in the future.' },
          { status: 400 }
        );
      }
    }

    const shouldSendNow = deliveryMode === 'immediate';
    const nowIso = new Date().toISOString();
    const createdBy = auth.session.email || auth.session.name || 'Super Admin';
    const dbAudience = toDbAudience(targetAudience);
    const metaPayload = {
      title,
      text: message,
      target_state: targetState && targetState !== 'all' ? targetState : 'all',
      audience_segment: targetAudience,
      is_active: true,
      images: imageUrl ? [imageUrl] : [],
      matched_users: 0,
      push_sent_count: 0,
      users_without_token: 0,
      failed_deliveries: 0,
    };

    const insertBase = {
      title,
      message: JSON.stringify(metaPayload),
      type: 'push',
      priority: 'high',
      target_audience: dbAudience,
      target_shop_id: targetAudience === 'individual' ? targetShopId : null,
      target_city: targetCity && targetCity !== 'all' ? targetCity : null,
      image_url: imageUrl,
      action_label: null,
      action_deep_link: null,
      is_dismissible: true,
      max_impressions: 1,
      status: shouldSendNow ? 'sent' : 'scheduled',
      scheduled_for: scheduledDate ? scheduledDate.toISOString() : null,
      sent_at: shouldSendNow ? nowIso : null,
      created_by: createdBy,
      updated_at: nowIso,
    };

    const supabase = getEngagementSupabase();
    let { data, error } = await supabase
      .from('app_broadcasts')
      .insert({
        ...insertBase,
        target_state: targetState && targetState !== 'all' ? targetState : 'all',
        images: imageUrl ? [imageUrl] : [],
      })
      .select('*')
      .single();

    if (error) {
      const retry = await supabase
        .from('app_broadcasts')
        .insert({
          ...insertBase,
          target_audience: targetAudience === 'individual' ? 'specific_shop' : dbAudience,
        })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      return NextResponse.json(
        { success: false, message: error?.message || 'Failed to save push broadcast.' },
        { status: 500 }
      );
    }

    let matchedUsers = 0;
    let pushSentCount = 0;
    let usersWithoutToken = 0;
    let failedDeliveries = 0;

    if (shouldSendNow) {
      const delivery = await sendExpoPushForBroadcast({
        broadcastId: data.id,
        title,
        message,
        targetAudience,
        targetShopId,
        targetState,
        targetCity,
        imageUrl,
      });
      matchedUsers = delivery.matchedUsers;
      pushSentCount = delivery.pushSentCount;
      usersWithoutToken = delivery.usersWithoutToken;
      failedDeliveries = delivery.failedDeliveries;

      const updatedMeta = {
        ...metaPayload,
        matched_users: matchedUsers,
        push_sent_count: pushSentCount,
        users_without_token: usersWithoutToken,
        failed_deliveries: failedDeliveries,
      };
      const upd = await supabase
        .from('app_broadcasts')
        .update({
          message: JSON.stringify(updatedMeta),
          matched_users: matchedUsers,
          push_sent_count: pushSentCount,
          users_without_token: usersWithoutToken,
          failed_deliveries: failedDeliveries,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);

      if (upd.error) {
        await supabase
          .from('app_broadcasts')
          .update({
            message: JSON.stringify(updatedMeta),
            updated_at: new Date().toISOString(),
          })
          .eq('id', data.id);
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: data.id,
          title,
          message,
          targetAudience,
          targetShopId,
          targetState: targetState && targetState !== 'all' ? targetState : null,
          targetCity: targetCity && targetCity !== 'all' ? targetCity : null,
          imageUrl,
          deliveryMode,
          scheduledAt: scheduledDate ? scheduledDate.toISOString() : null,
          sentAt: shouldSendNow ? nowIso : null,
          status: shouldSendNow ? 'sent' : 'scheduled',
          matchedUsers,
          pushSentCount,
          usersWithoutToken,
          failedDeliveries,
          uniqueOpens: 0,
          totalOpens: 0,
          createdBy,
          createdAt: data.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[Engagement Create Broadcast] Error:', err);
    return NextResponse.json(
      { success: false, message: err?.message || 'Could not create push broadcast.' },
      { status: 500 }
    );
  }
}
