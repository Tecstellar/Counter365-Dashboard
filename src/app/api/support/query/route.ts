import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';
import { getSessionFromRequest } from '../../../../lib/session';
import { getCorsHeaders } from '../../../../lib/cors';

export const dynamic = 'force-dynamic';

const SUPPORT_QUERIES_FILE = 'support-queries.json';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizePhone10(phone?: string | null): string {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function fetchLookupContext() {
  const [shopsRes, profilesRes, membersRes] = await Promise.allSettled([
    supabase.from('shops').select('*').limit(1000),
    supabase.from('profiles').select('*').limit(2000),
    supabase.from('shop_members').select('*').limit(2000),
  ]);

  const shops: any[] = shopsRes.status === 'fulfilled' && !shopsRes.value.error ? shopsRes.value.data || [] : [];
  const profiles: any[] = profilesRes.status === 'fulfilled' && !profilesRes.value.error ? profilesRes.value.data || [] : [];
  const members: any[] = membersRes.status === 'fulfilled' && !membersRes.value.error ? membersRes.value.data || [] : [];

  return { shops, profiles, members };
}

function enrichTicket(
  raw: any,
  shops: any[],
  profiles: any[],
  members: any[]
) {
  const cleanPhone = normalizePhone10(raw.contact_info || raw.phone);

  let matchedShop = raw.shop_id
    ? shops.find((s) => s.id === raw.shop_id)
    : undefined;

  let matchedProfile = raw.user_id
    ? profiles.find((p) => p.id === raw.user_id)
    : undefined;

  if (!matchedProfile && cleanPhone) {
    matchedProfile = profiles.find((p) => normalizePhone10(p.phone) === cleanPhone);
  }

  if (!matchedShop && cleanPhone) {
    matchedShop = shops.find((s) => normalizePhone10(s.phone) === cleanPhone);
  }

  if (!matchedShop && matchedProfile) {
    const member = members.find(
      (m) => m.profile_id === matchedProfile.id || m.user_id === matchedProfile.id
    );
    if (member) {
      matchedShop = shops.find((s) => s.id === member.shop_id);
    }
    if (!matchedShop) {
      matchedShop = shops.find((s) => s.owner_id === matchedProfile.id);
    }
  }

  if (!matchedProfile && matchedShop?.owner_id) {
    matchedProfile = profiles.find((p) => p.id === matchedShop.owner_id);
  }

  return {
    ...raw,
    shop_id: raw.shop_id || matchedShop?.id || null,
    user_id: raw.user_id || matchedProfile?.id || matchedShop?.owner_id || null,
    contact_info: cleanPhone || raw.contact_info || matchedShop?.phone || matchedProfile?.phone || '',
    shop_name: raw.shop_name || matchedShop?.name || null,
    owner_name:
      raw.owner_name ||
      matchedShop?.owner_name ||
      matchedProfile?.full_name ||
      matchedProfile?.name ||
      null,
    shop: matchedShop || raw.shop || undefined,
    profile: matchedProfile || raw.profile || undefined,
    answers: Array.isArray(raw.answers) ? raw.answers : [],
  };
}

async function loadMergedTickets() {
  const [{ shops, profiles, members }, tableRes, auditRes, localStore] = await Promise.all([
    fetchLookupContext(),
    supabase
      .from('support_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('audit_logs')
      .select('*')
      .in('action', [
        'support_query.created',
        'support_query.replied',
        'support_query.status_updated',
        'support_query.deleted',
      ])
      .order('created_at', { ascending: true })
      .limit(1000),
    readSafeJsonArray<any>(SUPPORT_QUERIES_FILE),
  ]);

  const map = new Map<string, any>();

  // 1. Seed from support_messages table if available
  if (!tableRes.error && Array.isArray(tableRes.data)) {
    for (const row of tableRes.data) {
      map.set(row.id, {
        ...row,
        answers: Array.isArray(row.answers) ? row.answers : [],
      });
    }
  }

  // 2. Seed from local JSON fallback store
  for (const row of localStore) {
    if (!row?.id) continue;
    const existing = map.get(row.id);
    if (!existing) {
      map.set(row.id, {
        ...row,
        answers: Array.isArray(row.answers) ? row.answers : [],
      });
    } else {
      const mergedAnswers = Array.isArray(row.answers) && row.answers.length > (existing.answers?.length || 0)
        ? row.answers
        : existing.answers || [];
      map.set(row.id, {
        ...existing,
        ...row,
        answers: mergedAnswers,
      });
    }
  }

  // 3. Replay chronological audit_logs mutations so Vercel / cold starts stay 100% consistent
  if (!auditRes.error && Array.isArray(auditRes.data)) {
    for (const log of auditRes.data) {
      const meta = log.metadata || {};
      const ticketId = meta.ticket_id || log.entity_id;
      if (!ticketId) continue;

      if (log.action === 'support_query.deleted') {
        map.delete(ticketId);
        continue;
      }

      if (log.action === 'support_query.created') {
        if (!map.has(ticketId)) {
          map.set(ticketId, {
            id: ticketId,
            shop_id: meta.shop_id || null,
            user_id: meta.user_id || null,
            shop_name: meta.shop_name || null,
            owner_name: meta.owner_name || null,
            contact_info: meta.contact_info || '',
            category: meta.category || 'general',
            message: meta.message || '',
            status: meta.status || 'open',
            answers: Array.isArray(meta.answers) ? meta.answers : [],
            metadata: meta.metadata || {},
            created_at: meta.created_at || log.created_at,
            updated_at: meta.updated_at || log.created_at,
          });
        }
      } else if (log.action === 'support_query.replied' || log.action === 'support_query.status_updated') {
        const existing = map.get(ticketId);
        if (existing) {
          const answers = Array.isArray(existing.answers) ? [...existing.answers] : [];
          if (meta.answer_entry && !answers.some((a: any) => a.id === meta.answer_entry.id)) {
            answers.push(meta.answer_entry);
          }
          map.set(ticketId, {
            ...existing,
            status: meta.status || existing.status,
            answers,
            updated_at: log.created_at || existing.updated_at,
          });
        }
      }
    }
  }

  const enriched = Array.from(map.values())
    .map((item) => enrichTicket(item, shops, profiles, members))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return { tickets: enriched, shops, profiles, members };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(req) });
}

export async function GET(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
  }
  try {
    const { searchParams } = new URL(req.url);
    const phoneParam = normalizePhone10(searchParams.get('phone'));
    const shopIdParam = searchParams.get('shop_id');
    const statusParam = searchParams.get('status');

    const { tickets } = await loadMergedTickets();

    const filtered = tickets.filter((t) => {
      if (phoneParam) {
        const ticketPhone = normalizePhone10(t.contact_info || t.shop?.phone || t.profile?.phone);
        if (ticketPhone !== phoneParam) return false;
      }
      if (shopIdParam && t.shop_id !== shopIdParam) {
        return false;
      }
      if (statusParam && statusParam !== 'all' && t.status !== statusParam) {
        return false;
      }
      return true;
    });

    return NextResponse.json(
      { success: true, count: filtered.length, tickets: filtered },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('GET /api/support/query error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to load support queries' },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
  }
  try {
    const body = await req.json();
    const rawPhone = String(body.phone || body.contact_info || '').trim();
    const cleanPhone = normalizePhone10(rawPhone);
    const message = String(body.message || '').trim();
    const category = String(body.category || 'general').trim() || 'general';
    const platform = body.platform ? String(body.platform) : undefined;
    const appVersion = body.app_version ? String(body.app_version) : undefined;

    if (!cleanPhone || cleanPhone.length < 10) {
      return NextResponse.json(
        { success: false, error: 'A valid 10-digit phone number is required.' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!message) {
      return NextResponse.json(
        { success: false, error: 'Support query message cannot be empty.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const { shops, profiles, members } = await fetchLookupContext();

    const baseRecord = {
      id: generateUuid(),
      shop_id: body.shop_id && UUID_REGEX.test(String(body.shop_id)) ? String(body.shop_id) : null,
      user_id: body.user_id && UUID_REGEX.test(String(body.user_id)) ? String(body.user_id) : null,
      shop_name: body.shop_name ? String(body.shop_name).trim() : null,
      owner_name: body.owner_name ? String(body.owner_name).trim() : null,
      contact_info: cleanPhone,
      category,
      message,
      status: 'open' as const,
      answers: [],
      metadata: {
        ...(typeof body.metadata === 'object' && body.metadata ? body.metadata : {}),
        ...(platform ? { platform } : {}),
        ...(appVersion ? { app_version: appVersion } : {}),
        source: body.source || 'mobile_app',
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const enriched = enrichTicket(baseRecord, shops, profiles, members);

    // 1. Best-effort write to public.support_messages (if created in Supabase)
    await supabase.from('support_messages').insert({
      id: enriched.id,
      shop_id: enriched.shop_id,
      user_id: enriched.user_id,
      shop_name: enriched.shop_name,
      owner_name: enriched.owner_name,
      contact_info: enriched.contact_info,
      category: enriched.category,
      message: enriched.message,
      status: enriched.status,
      answers: [],
      metadata: enriched.metadata,
      created_at: enriched.created_at,
      updated_at: enriched.updated_at,
    });

    // 2. Always persist to audit_logs so SSR / Serverless restarts keep the ticket
    await supabase.from('audit_logs').insert({
      action: 'support_query.created',
      entity_type: 'support_message',
      entity_id: enriched.id,
      actor_name: enriched.owner_name || enriched.shop_name || enriched.contact_info,
      metadata: {
        ticket_id: enriched.id,
        shop_id: enriched.shop_id,
        user_id: enriched.user_id,
        shop_name: enriched.shop_name,
        owner_name: enriched.owner_name,
        contact_info: enriched.contact_info,
        category: enriched.category,
        message: enriched.message,
        status: enriched.status,
        answers: [],
        metadata: enriched.metadata,
        created_at: enriched.created_at,
        updated_at: enriched.updated_at,
      },
    });

    // 3. Persist to local safe JSON store
    const current = await readSafeJsonArray<any>(SUPPORT_QUERIES_FILE);
    const persistRow = {
      id: enriched.id,
      shop_id: enriched.shop_id,
      user_id: enriched.user_id,
      shop_name: enriched.shop_name,
      owner_name: enriched.owner_name,
      contact_info: enriched.contact_info,
      category: enriched.category,
      message: enriched.message,
      status: enriched.status,
      answers: [],
      metadata: enriched.metadata,
      created_at: enriched.created_at,
      updated_at: enriched.updated_at,
    };
    await writeSafeJsonArray(SUPPORT_QUERIES_FILE, [persistRow, ...current.filter((r) => r.id !== enriched.id)].slice(0, 500));

    return NextResponse.json(
      { success: true, ticket: enriched },
      { status: 201, headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('POST /api/support/query error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to submit support query' },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
  }
  try {
    const body = await req.json();
    const ticketId = String(body.ticket_id || body.id || '').trim();
    const answerText = body.answer ? String(body.answer).trim() : '';
    const adminName = String(body.admin_name || 'Counter365 Support').trim();
    const newStatus = body.status ? String(body.status).trim() : undefined;
    const sendNotification = body.send_notification !== false;

    if (!ticketId) {
      return NextResponse.json(
        { success: false, error: 'ticket_id is required' },
        { status: 400, headers: corsHeaders }
      );
    }

    const { tickets } = await loadMergedTickets();
    const existing = tickets.find((t) => t.id === ticketId);

    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Support ticket not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    const nowIso = new Date().toISOString();
    const nextStatus = (newStatus || (answerText ? 'in_progress' : existing.status)) as
      | 'open'
      | 'in_progress'
      | 'hold'
      | 'resolved';

    let answerEntry: any = null;
    const nextAnswers = Array.isArray(existing.answers) ? [...existing.answers] : [];

    if (answerText) {
      answerEntry = {
        id: generateUuid(),
        shop_id: existing.shop_id || '',
        message_id: existing.id,
        admin_name: adminName,
        answer: answerText,
        is_read: false,
        created_at: nowIso,
      };
      nextAnswers.push(answerEntry);
    }

    // 1. Best-effort update in public.support_messages
    await supabase
      .from('support_messages')
      .update({
        status: nextStatus,
        answers: nextAnswers,
        updated_at: nowIso,
      })
      .eq('id', ticketId);

    // 2. Append audit_logs entry
    await supabase.from('audit_logs').insert({
      action: answerEntry ? 'support_query.replied' : 'support_query.status_updated',
      entity_type: 'support_message',
      entity_id: ticketId,
      actor_name: adminName,
      metadata: {
        ticket_id: ticketId,
        status: nextStatus,
        answer_entry: answerEntry,
      },
    });

    // 3. Update local safe JSON store
    const current = await readSafeJsonArray<any>(SUPPORT_QUERIES_FILE);
    const updatedCleanRow = {
      id: existing.id,
      shop_id: existing.shop_id || null,
      user_id: existing.user_id || null,
      shop_name: existing.shop_name || null,
      owner_name: existing.owner_name || null,
      contact_info: existing.contact_info || '',
      category: existing.category || 'general',
      message: existing.message,
      status: nextStatus,
      answers: nextAnswers,
      metadata: existing.metadata || {},
      created_at: existing.created_at,
      updated_at: nowIso,
    };
    const nextList = current.some((r) => r.id === ticketId)
      ? current.map((r) => (r.id === ticketId ? { ...r, ...updatedCleanRow } : r))
      : [updatedCleanRow, ...current];
    await writeSafeJsonArray(SUPPORT_QUERIES_FILE, nextList.slice(0, 500));

    // 4. Dispatch Push + In-App Notification when admin replies
    const notificationResult = {
      attempted: Boolean(answerText && sendNotification),
      broadcastCreated: false,
      tokensFound: 0,
      expoDeliveredCount: 0,
    };

    if (answerText && sendNotification) {
      const targetShopId = existing.shop_id && UUID_REGEX.test(existing.shop_id) ? existing.shop_id : null;
      const targetUserId = existing.user_id && UUID_REGEX.test(existing.user_id) ? existing.user_id : null;

      // 4a. Insert targeted in-app/push record into app_broadcasts when linked to a shop
      if (targetShopId) {
        const { error: broadcastErr } = await supabase.from('app_broadcasts').insert({
          title: 'Counter365 Support Reply',
          message: answerText.length > 220 ? `${answerText.slice(0, 217)}...` : answerText,
          type: 'push',
          target_audience: 'specific_shop',
          target_shop_id: targetShopId,
          action_deep_link: 'counter365://support',
          status: 'sent',
          sent_at: nowIso,
          created_by: adminName,
        });
        if (!broadcastErr) {
          notificationResult.broadcastCreated = true;
        }
      }

      // 4b. Lookup device_push_tokens for this shop or profile and deliver via Expo Push API
      const tokenFilters: string[] = [];
      if (targetShopId) tokenFilters.push(`shop_id.eq.${targetShopId}`);
      if (targetUserId) tokenFilters.push(`profile_id.eq.${targetUserId}`);

      if (tokenFilters.length > 0) {
        const { data: tokensData } = await supabase
          .from('device_push_tokens')
          .select('fcm_token, platform')
          .eq('is_active', true)
          .or(tokenFilters.join(','));

        const activeTokens = (tokensData || [])
          .map((t: any) => String(t.fcm_token || '').trim())
          .filter(Boolean);

        notificationResult.tokensFound = activeTokens.length;

        const expoTokens = activeTokens.filter(
          (tok) => tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken[')
        );

        if (expoTokens.length > 0) {
          try {
            const expoMessages = expoTokens.map((to) => ({
              to,
              sound: 'default',
              title: 'Counter365 Support Reply',
              body: answerText.length > 180 ? `${answerText.slice(0, 177)}...` : answerText,
              data: {
                type: 'support_reply',
                ticket_id: existing.id,
                phone: existing.contact_info || '',
                screen: 'support',
              },
            }));

            const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
              method: 'POST',
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(expoMessages),
            });

            if (expoRes.ok) {
              notificationResult.expoDeliveredCount = expoTokens.length;
            }
          } catch (pushErr) {
            console.warn('Expo push delivery skipped:', pushErr);
          }
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        ticket: { ...existing, status: nextStatus, answers: nextAnswers, updated_at: nowIso },
        notificationResult,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('PATCH /api/support/query error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update support ticket' },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'id query param is required' },
        { status: 400, headers: corsHeaders }
      );
    }

    await supabase.from('support_messages').delete().eq('id', id);
    await supabase.from('audit_logs').insert({
      action: 'support_query.deleted',
      entity_type: 'support_message',
      entity_id: id,
      actor_name: 'Admin',
      metadata: { ticket_id: id },
    });

    const current = await readSafeJsonArray<any>(SUPPORT_QUERIES_FILE);
    await writeSafeJsonArray(
      SUPPORT_QUERIES_FILE,
      current.filter((r) => r.id !== id)
    );

    return NextResponse.json({ success: true }, { headers: corsHeaders });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Delete failed' },
      { status: 500, headers: corsHeaders }
    );
  }
}
