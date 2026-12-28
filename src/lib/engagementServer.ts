import { NextRequest } from 'next/server';
import { createServiceSupabase, createPublicAnonSupabase } from './supabase';
import { getSessionFromRequest, SessionPayload } from './session';

export type EngagementAudienceSegment =
  | 'all'
  | 'active_7d'
  | 'inactive_7d'
  | 'no_orders'
  | 'has_orders'
  | 'active_today'
  | 'individual';

export type PopupPlacementType = 'full_screen_75' | 'banner_25';
export type PopupDisplayType = 'single_image' | 'carousel';
export type PopupFrequencyType = 'once_ever' | 'once_per_day' | 'every_launch';

export function getEngagementSupabase() {
  if ((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) {
    return createServiceSupabase();
  }
  return createPublicAnonSupabase();
}

export async function authorizeEngagementRequest(
  req: NextRequest,
  requireWrite = false
): Promise<{ ok: true; session: SessionPayload } | { ok: false; status: number; message: string }> {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return { ok: false, status: 401, message: 'Unauthorized' };
  }

  const role = String(session.role || '').trim().toLowerCase();
  const isAdmin = role === 'super admin' || role === 'super_admin' || role === 'admin';

  if (requireWrite && !isAdmin) {
    if (session.access_type === 'strict') {
      const mods = Array.isArray(session.allowed_modules) ? session.allowed_modules : [];
      const hasEngagementMod = mods.some((m) =>
        ['broadcasts', 'promo_popups', 'push_notifications', 'scheduled_pushes'].includes(m)
      );
      if (!hasEngagementMod) {
        return { ok: false, status: 403, message: 'Forbidden: Engagement access required.' };
      }
    }
  }

  return { ok: true, session };
}

export function normalizeAudienceFromDb(row: any, meta: any): EngagementAudienceSegment {
  const raw = String(meta?.audience_segment || row?.target_audience || 'all').trim().toLowerCase();
  if (raw === 'individual' || raw === 'individual_user' || raw === 'specific_shop') return 'individual';
  if (raw === 'active_7d') return 'active_7d';
  if (raw === 'inactive_7d') return 'inactive_7d';
  if (raw === 'no_orders') return 'no_orders';
  if (raw === 'has_orders') return 'has_orders';
  if (raw === 'active_today') return 'active_today';
  return 'all';
}

export function normalizeFrequencyFromDb(rawFreq: any): PopupFrequencyType {
  const val = String(rawFreq || '').trim().toLowerCase();
  if (val === 'once_per_day' || val === 'daily') return 'once_per_day';
  if (val === 'every_launch' || val === 'every_session' || val === 'every session') return 'every_launch';
  return 'once_ever';
}

export function toDbAudience(segment: EngagementAudienceSegment): string {
  if (segment === 'individual') return 'individual_user';
  return segment;
}

export function parseRowMeta(row: any): Record<string, any> {
  if (typeof row?.message === 'string' && row.message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(row.message);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
  }
  return {};
}

export function parseImagesList(row: any, meta: Record<string, any>): string[] {
  if (Array.isArray(row?.images) && row.images.length > 0) {
    return row.images.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0);
  }
  if (Array.isArray(meta?.images) && meta.images.length > 0) {
    return meta.images.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0);
  }
  if (typeof row?.image_url === 'string' && row.image_url.trim()) {
    const raw = row.image_url.trim();
    if (raw.startsWith('[')) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return arr.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0);
        }
      } catch {}
    }
    return [raw];
  }
  return [];
}

function getStartOfTodayIstMs(): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(Date.now() + istOffsetMs);
  return Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - istOffsetMs;
}

export async function resolveTargetShopIds(params: {
  targetAudience: string;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
}): Promise<string[]> {
  const supabase = getEngagementSupabase();
  const audience = String(params.targetAudience || 'all').trim().toLowerCase();

  if (
    (audience === 'individual' || audience === 'individual_user' || audience === 'specific_shop') &&
    params.targetShopId
  ) {
    return [params.targetShopId];
  }

  const { data: shopsRaw, error: shopsErr } = await supabase
    .from('shops')
    .select('id, state, city, is_test_account')
    .order('created_at', { ascending: false });

  if (shopsErr || !Array.isArray(shopsRaw)) return [];

  const normState = String(params.targetState || '').trim().toLowerCase();
  const normCity = String(params.targetCity || '').trim().toLowerCase();

  const geoFiltered = shopsRaw.filter((s: any) => {
    if (s.is_test_account) return false;
    if (normState && normState !== 'all' && normState !== 'all states') {
      if (String(s.state || '').trim().toLowerCase() !== normState) return false;
    }
    if (normCity && normCity !== 'all' && normCity !== 'all cities') {
      if (String(s.city || '').trim().toLowerCase() !== normCity) return false;
    }
    return true;
  });

  if (audience === 'all' || audience === 'all_users') {
    return geoFiltered.map((s: any) => s.id);
  }

  const shopIds = geoFiltered.map((s: any) => s.id);
  if (shopIds.length === 0) return [];

  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const todayIstIso = new Date(getStartOfTodayIstMs()).toISOString();

  if (audience === 'active_today' || audience === 'active_7d' || audience === 'inactive_7d') {
    const sinceIso = audience === 'active_today' ? todayIstIso : sevenDaysAgoIso;
    const [{ data: recentBills }, { data: recentTokens }] = await Promise.all([
      supabase.from('bills').select('shop_id').gte('created_at', sinceIso).in('shop_id', shopIds),
      supabase
        .from('device_push_tokens')
        .select('shop_id')
        .gte('last_seen_at', sinceIso)
        .in('shop_id', shopIds),
    ]);

    const activeSet = new Set<string>();
    (recentBills || []).forEach((b: any) => b?.shop_id && activeSet.add(b.shop_id));
    (recentTokens || []).forEach((t: any) => t?.shop_id && activeSet.add(t.shop_id));

    if (audience === 'inactive_7d') {
      return shopIds.filter((id: string) => !activeSet.has(id));
    }
    return shopIds.filter((id: string) => activeSet.has(id));
  }

  if (audience === 'no_orders' || audience === 'has_orders') {
    const { data: anyBills } = await supabase.from('bills').select('shop_id').in('shop_id', shopIds);
    const hasBillsSet = new Set((anyBills || []).map((b: any) => b.shop_id));
    return audience === 'has_orders'
      ? shopIds.filter((id: string) => hasBillsSet.has(id))
      : shopIds.filter((id: string) => !hasBillsSet.has(id));
  }

  return shopIds;
}

export async function sendExpoPushForBroadcast(params: {
  broadcastId: string;
  title: string;
  message: string;
  targetAudience: string;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
  imageUrl?: string | null;
}): Promise<{
  matchedUsers: number;
  pushSentCount: number;
  usersWithoutToken: number;
  failedDeliveries: number;
}> {
  const supabase = getEngagementSupabase();
  const shopIds = await resolveTargetShopIds({
    targetAudience: params.targetAudience,
    targetShopId: params.targetShopId,
    targetState: params.targetState,
    targetCity: params.targetCity,
  });

  if (shopIds.length === 0) {
    return { matchedUsers: 0, pushSentCount: 0, usersWithoutToken: 0, failedDeliveries: 0 };
  }

  const { data: tokenRows } = await supabase
    .from('device_push_tokens')
    .select('fcm_token, shop_id')
    .eq('is_active', true)
    .in('shop_id', shopIds);

  const shopsWithValidToken = new Set<string>();
  const uniqueExpoTokens: string[] = [];
  const seenTokens = new Set<string>();

  for (const row of tokenRows || []) {
    const tok = String(row?.fcm_token || '').trim();
    if (!tok.startsWith('ExponentPushToken[') && !tok.startsWith('ExpoPushToken[')) continue;
    if (row?.shop_id) shopsWithValidToken.add(String(row.shop_id));
    if (!seenTokens.has(tok)) {
      seenTokens.add(tok);
      uniqueExpoTokens.push(tok);
    }
  }

  const matchedUsers = shopIds.length;
  const usersWithoutToken = shopIds.filter((id) => !shopsWithValidToken.has(id)).length;

  let pushSentCount = 0;
  let failedDeliveries = 0;
  const chunkSize = 100;
  const imageUrl = params.imageUrl && /^https?:\/\//i.test(params.imageUrl) ? params.imageUrl : null;

  for (let i = 0; i < uniqueExpoTokens.length; i += chunkSize) {
    const chunk = uniqueExpoTokens.slice(i, i + chunkSize);
    const messages = chunk.map((to) => ({
      to,
      sound: 'default',
      priority: 'high',
      channelId: 'broadcasts_v2',
      _displayInForeground: true,
      interruptionLevel: 'active',
      mutableContent: true,
      ttl: 86400,
      title: params.title,
      body: params.message,
      data: {
        type: 'push_broadcast',
        broadcastId: params.broadcastId,
        title: params.title,
        body: params.message,
        imageUrl: params.imageUrl || null,
      },
      ...(imageUrl ? { richContent: { image: imageUrl } } : {}),
    }));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const deadTokens: string[] = [];
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json && Array.isArray(json.data)) {
          json.data.forEach((ticket: any, idx: number) => {
            if (ticket?.status === 'ok') {
              pushSentCount++;
            } else {
              failedDeliveries++;
              const errCode = ticket?.details?.error;
              console.warn('[Engagement] Expo push ticket error:', errCode || ticket?.message);
              if (errCode === 'DeviceNotRegistered' && chunk[idx]) {
                deadTokens.push(chunk[idx]);
              }
            }
          });
        } else {
          pushSentCount += chunk.length;
        }
      } else {
        failedDeliveries += chunk.length;
      }
      if (deadTokens.length > 0) {
        await supabase
          .from('device_push_tokens')
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .in('fcm_token', deadTokens);
      }
    } catch (err) {
      failedDeliveries += chunk.length;
      console.warn('[Engagement] Expo push batch error:', err);
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    matchedUsers,
    pushSentCount,
    usersWithoutToken,
    failedDeliveries,
  };
}

let isProcessingScheduled = false;

export async function processDueScheduledBroadcasts(): Promise<number> {
  if (isProcessingScheduled) return 0;
  isProcessingScheduled = true;

  try {
    const supabase = getEngagementSupabase();
    const nowIso = new Date().toISOString();

    const { data: dueRows, error } = await supabase
      .from('app_broadcasts')
      .select('*')
      .eq('type', 'push')
      .eq('status', 'scheduled')
      .lte('scheduled_for', nowIso);

    if (error || !Array.isArray(dueRows) || dueRows.length === 0) return 0;

    let processed = 0;
    for (const row of dueRows) {
      const meta = parseRowMeta(row);

      // Atomically claim row as 'processing' (fallback to 'sent' if DB constraint hasn't migrated yet)
      let claimedRows: any[] | null = null;
      const claimProcessing = await supabase
        .from('app_broadcasts')
        .update({ status: 'processing', updated_at: nowIso })
        .eq('id', row.id)
        .eq('status', 'scheduled')
        .select('id');

      if (claimProcessing.error) {
        const claimFallback = await supabase
          .from('app_broadcasts')
          .update({ status: 'sent', sent_at: nowIso, updated_at: nowIso })
          .eq('id', row.id)
          .eq('status', 'scheduled')
          .select('id');
        claimedRows = claimFallback.data;
      } else {
        claimedRows = claimProcessing.data;
      }

      if (!claimedRows || claimedRows.length === 0) continue;

      const audience = normalizeAudienceFromDb(row, meta);
      const messageText = typeof meta.text === 'string' ? meta.text : String(row.message || '');
      const titleText = String(row.title || meta.title || 'Counter365');

      try {
        const delivery = await sendExpoPushForBroadcast({
          broadcastId: row.id,
          title: titleText,
          message: messageText,
          targetAudience: audience,
          targetShopId: row.target_shop_id,
          targetState: row.target_state || meta.target_state,
          targetCity: row.target_city,
          imageUrl: parseImagesList(row, meta)[0] || null,
        });

        const nextMeta = {
          ...meta,
          text: messageText,
          matched_users: delivery.matchedUsers,
          push_sent_count: delivery.pushSentCount,
          users_without_token: delivery.usersWithoutToken,
          failed_deliveries: delivery.failedDeliveries,
        };

        const finishIso = new Date().toISOString();
        const upd = await supabase
          .from('app_broadcasts')
          .update({
            status: 'sent',
            sent_at: finishIso,
            message: JSON.stringify(nextMeta),
            matched_users: delivery.matchedUsers,
            push_sent_count: delivery.pushSentCount,
            users_without_token: delivery.usersWithoutToken,
            failed_deliveries: delivery.failedDeliveries,
            updated_at: finishIso,
          })
          .eq('id', row.id);

        if (upd.error) {
          await supabase
            .from('app_broadcasts')
            .update({
              status: 'sent',
              sent_at: finishIso,
              message: JSON.stringify(nextMeta),
              updated_at: finishIso,
            })
            .eq('id', row.id);
        }

        processed++;
      } catch (sendErr) {
        console.error('[Engagement] Scheduled push dispatch error:', sendErr);
        await supabase
          .from('app_broadcasts')
          .update({
            status: 'failed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
      }
    }

    return processed;
  } finally {
    isProcessingScheduled = false;
  }
}

export function ensureScheduledPushWorkerStarted() {
  if (typeof window !== 'undefined') return;
  if (process.env.NODE_ENV === 'test' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const g = globalThis as any;
  if (g.__counter365ScheduledPushTimer) return;
  g.__counter365ScheduledPushTimer = setInterval(() => {
    void processDueScheduledBroadcasts().catch(() => {});
  }, 20_000);
}

export async function fetchEngagementOverviewData() {
  ensureScheduledPushWorkerStarted();
  try {
    await processDueScheduledBroadcasts();
  } catch {}

  const supabase = getEngagementSupabase();
  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: rawBroadcasts },
    { data: rawShops },
    { data: rawTokens },
    { data: rawInteractions },
    { data: recentBills30d },
    { data: anyOrderShops },
  ] = await Promise.all([
    supabase.from('app_broadcasts').select('*').order('created_at', { ascending: false }).limit(250),
    supabase
      .from('shops')
      .select('id, name, owner_name, phone, city, state, is_test_account, created_at')
      .order('created_at', { ascending: false }),
    supabase.from('device_push_tokens').select('id, fcm_token, platform, shop_id, is_active, last_seen_at').eq('is_active', true),
    supabase.from('broadcast_interactions').select('broadcast_id, shop_id, status'),
    supabase.from('bills').select('shop_id, created_at').gte('created_at', thirtyDaysAgoIso),
    supabase.from('bills').select('shop_id').limit(10000),
  ]);

  const activeShops = (rawShops || []).filter((s: any) => !s.is_test_account);
  const activeShopIds = new Set(activeShops.map((s: any) => s.id));
  const testShopIds = new Set((rawShops || []).filter((s: any) => s.is_test_account).map((s: any) => s.id));

  // Activity metrics (WAU, MAU, Inactive 7d+, Zero Orders)
  const wauSet = new Set<string>();
  const mauSet = new Set<string>();
  const sevenDaysMs = new Date(sevenDaysAgoIso).getTime();

  for (const b of recentBills30d || []) {
    if (!b?.shop_id || !activeShopIds.has(b.shop_id)) continue;
    mauSet.add(b.shop_id);
    if (b.created_at && new Date(b.created_at).getTime() >= sevenDaysMs) {
      wauSet.add(b.shop_id);
    }
  }
  const thirtyDaysMs = new Date(thirtyDaysAgoIso).getTime();
  for (const t of rawTokens || []) {
    if (!t?.shop_id || !activeShopIds.has(t.shop_id) || !t.last_seen_at) continue;
    const seenMs = new Date(t.last_seen_at).getTime();
    if (seenMs >= thirtyDaysMs) mauSet.add(t.shop_id);
    if (seenMs >= sevenDaysMs) wauSet.add(t.shop_id);
  }

  const shopsWithOrdersSet = new Set<string>();
  (anyOrderShops || []).forEach((b: any) => {
    if (b?.shop_id && activeShopIds.has(b.shop_id)) shopsWithOrdersSet.add(b.shop_id);
  });

  const inactive7dCount = Math.max(0, activeShops.length - wauSet.size);
  const zeroOrdersCount = Math.max(0, activeShops.length - shopsWithOrdersSet.size);

  // Telemetry maps from broadcast_interactions
  const popupViewsMap: Record<string, number> = {};
  const openTotalMap: Record<string, number> = {};
  const openUniqueShopMap: Record<string, Set<string>> = {};

  for (const item of rawInteractions || []) {
    const bId = item?.broadcast_id;
    if (!bId) continue;
    if (item.status === 'viewed') {
      popupViewsMap[bId] = (popupViewsMap[bId] || 0) + 1;
    }
    if (item.status === 'viewed' || item.status === 'clicked') {
      openTotalMap[bId] = (openTotalMap[bId] || 0) + 1;
      if (item.shop_id) {
        if (!openUniqueShopMap[bId]) openUniqueShopMap[bId] = new Set();
        openUniqueShopMap[bId].add(String(item.shop_id));
      }
    }
  }

  const popups: any[] = [];
  const broadcasts: any[] = [];
  const now = Date.now();
  let totalUniqueOpensAll = 0;
  let totalPushOpensAll = 0;

  for (const row of rawBroadcasts || []) {
    const meta = parseRowMeta(row);
    const images = parseImagesList(row, meta);
    const targetAudience = normalizeAudienceFromDb(row, meta);
    const targetState = row.target_state && row.target_state !== 'all'
      ? row.target_state
      : meta.target_state && meta.target_state !== 'all'
      ? meta.target_state
      : null;
    const targetCity = row.target_city && row.target_city !== 'all' ? row.target_city : null;

    if (row.type === 'push') {
      const msgText =
        typeof meta.text === 'string'
          ? meta.text
          : typeof row.message === 'string'
          ? row.message
          : '';
      const mappedStatus =
        row.status === 'archived' || row.status === 'draft' ? 'cancelled' : row.status || 'sent';

      const matchedUsers = Number(row.matched_users ?? meta.matched_users ?? meta.recipient_count ?? 0);
      const pushSentCount = Number(row.push_sent_count ?? meta.push_sent_count ?? meta.sent_device_count ?? 0);
      const usersWithoutToken = Number(
        row.users_without_token ?? meta.users_without_token ?? Math.max(0, matchedUsers - pushSentCount)
      );
      const failedDeliveries = Number(row.failed_deliveries ?? meta.failed_deliveries ?? 0);
      const uniqueOpens = Math.max(
        Number(row.unique_opens ?? 0),
        openUniqueShopMap[row.id] ? openUniqueShopMap[row.id].size : 0
      );
      const totalOpens = Math.max(Number(row.total_opens ?? 0), openTotalMap[row.id] || 0);

      totalUniqueOpensAll += uniqueOpens;
      totalPushOpensAll += totalOpens;

      broadcasts.push({
        id: row.id,
        title: row.title || meta.title || 'Push Broadcast',
        message: msgText,
        targetAudience,
        targetShopId: row.target_shop_id || null,
        targetState,
        targetCity,
        imageUrl: images[0] || null,
        deliveryMode: row.scheduled_for ? 'scheduled' : 'immediate',
        scheduledAt: row.scheduled_for || null,
        sentAt: row.sent_at || (mappedStatus === 'sent' ? row.created_at : null),
        status: mappedStatus,
        matchedUsers,
        pushSentCount,
        usersWithoutToken,
        failedDeliveries,
        uniqueOpens,
        totalOpens,
        createdBy: row.created_by || 'admin',
        createdAt: row.created_at,
      });
    } else {
      const placementRaw =
        row.placement || meta.placement || (row.type === 'in_app' ? 'banner' : 'full_screen');
      const placement: PopupPlacementType =
        placementRaw === 'banner' || placementRaw === 'banner_25' ? 'banner_25' : 'full_screen_75';
      const displayRaw =
        row.display_type || meta.display_type || (images.length > 1 ? 'carousel' : 'single');
      const displayType: PopupDisplayType = displayRaw === 'carousel' ? 'carousel' : 'single_image';
      const frequency = normalizeFrequencyFromDb(row.frequency ?? meta.frequency);
      const isActive =
        row.is_active !== undefined && row.is_active !== null
          ? Boolean(row.is_active)
          : meta.is_active !== undefined
          ? Boolean(meta.is_active)
          : row.status === 'sent' || row.status === 'active' || row.status === 'scheduled';

      const offerText = row.offer_text ?? meta.offer_text ?? meta.text ?? null;
      const callNumber = row.call_number ?? meta.call_number ?? null;
      const viewsCount = Math.max(Number(row.views_count ?? 0), popupViewsMap[row.id] || 0);

      popups.push({
        id: row.id,
        title: row.title || meta.title || null,
        offerText: offerText ? String(offerText) : null,
        callNumber: callNumber ? String(callNumber) : null,
        targetAudience,
        targetShopId: row.target_shop_id || null,
        targetState,
        targetCity,
        placement,
        displayType,
        frequency,
        images,
        dismissible: row.is_dismissible !== false,
        startDate: row.scheduled_for || row.created_at,
        endDate:
          row.expires_at ||
          new Date(new Date(row.created_at).getTime() + 7 * 86400000).toISOString(),
        isActive,
        viewsCount,
        createdBy: row.created_by || 'admin',
        createdAt: row.created_at,
      });
    }
  }

  const livePopups = popups.filter((p) => {
    if (!p.isActive) return false;
    const start = new Date(p.startDate).getTime();
    const end = new Date(p.endDate).getTime();
    return (!Number.isFinite(start) || start <= now) && (!Number.isFinite(end) || end >= now);
  }).length;

  const validTokenRows = (rawTokens || []).filter((t: any) => !t.shop_id || !testShopIds.has(t.shop_id));
  const fcmShopIds = new Set<string>();
  validTokenRows.forEach((t: any) => {
    const tok = String(t.fcm_token || '');
    if (tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken[')) {
      if (t.shop_id) fcmShopIds.add(String(t.shop_id));
    }
  });
  const fcmActiveDevices = fcmShopIds.size || validTokenRows.length;
  const registeredMerchants = activeShops.length;
  const withoutPushTokenCount = Math.max(0, registeredMerchants - fcmActiveDevices);
  const pushReachRate =
    registeredMerchants > 0 ? Math.round((fcmActiveDevices / registeredMerchants) * 100) : 0;

  const stateSet = new Set<string>();
  const citySet = new Set<string>();
  const stateCityMap: Record<string, string[]> = {};
  const cityTrackByState: Record<string, Set<string>> = {};

  for (const s of activeShops) {
    const st = s.state && String(s.state).trim() ? String(s.state).trim() : '';
    const ct = s.city && String(s.city).trim() ? String(s.city).trim() : '';
    if (st) stateSet.add(st);
    if (ct) citySet.add(ct);
    if (st && ct) {
      if (!cityTrackByState[st]) cityTrackByState[st] = new Set();
      cityTrackByState[st].add(ct);
    }
  }
  Object.entries(cityTrackByState).forEach(([st, set]) => {
    stateCityMap[st] = Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  return {
    kpis: {
      livePopups,
      totalPopups: popups.length,
      pushBroadcasts: broadcasts.length,
      scheduledBroadcasts: broadcasts.filter((b) => b.status === 'scheduled').length,
      registeredMerchants,
      fcmActiveDevices,
      withoutPushTokenCount,
      pushReachRate,
      wau: wauSet.size,
      mau: mauSet.size,
      inactive7dCount,
      zeroOrdersCount,
      totalUniqueOpens: totalUniqueOpensAll,
      totalPushOpens: totalPushOpensAll,
    },
    popups,
    broadcasts,
    filters: {
      states: Array.from(stateSet).sort((a, b) => a.localeCompare(b)),
      cities: Array.from(citySet).sort((a, b) => a.localeCompare(b)),
      stateCityMap,
      merchants: activeShops.map((s: any) => ({
        id: s.id,
        businessName: s.name || 'Unnamed Shop',
        ownerName: s.owner_name || 'Owner',
        phone: s.phone || '',
        city: s.city || '',
        state: s.state || '',
      })),
    },
  };
}
