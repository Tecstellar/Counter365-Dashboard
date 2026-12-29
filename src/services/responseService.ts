import { findStranded } from '../lib/strandedResponses';
import { supabase } from '../lib/supabase';

export interface AdminResponse {
  id: string;
  shop_id: string;
  shop_name?: string;
  employee_name: string;
  employee_email?: string;
  response_type: 'Answered' | 'No Answer' | 'Not Reachable' | string;
  outcome: 'Positive' | 'Negative' | 'No Response' | string;
  sentiment: 'Positive' | 'Negative' | 'No Response' | string;
  deal_tier?: 'Hot Deal' | 'Hot Lead' | 'Average' | 'Avg' | 'Okay' | 'Ok' | string;
  notes: string;
  customer_feedback?: string;
  customer_reason?: string;
  business_type?: string;
  incomplete_registration?: boolean;
  quick_close_status?: string;
  service_type?: string;
  lead_source?: string;
  demo_status?: string;
  whatsapp_demo_date?: string;
  whatsapp_demo_hour?: string;
  whatsapp_demo_min?: string;
  timer_duration?: string;
  follow_up_date?: string;
  follow_up_priority?: string;
  created_at: string;
}

export function extractDealTier(
  resp?: Partial<AdminResponse> | { dealTier?: string; notes?: string; outcome?: string } | null
): 'Hot Deal' | 'Average' | 'Okay' | '' {
  if (!resp) return '';
  const raw = ((resp as any).deal_tier || (resp as any).dealTier || '').trim().toLowerCase();
  if (raw === 'hot deal' || raw === 'hot_deal' || raw === 'hot lead' || raw === 'hot_lead') return 'Hot Deal';
  if (raw === 'average' || raw === 'avg') return 'Average';
  if (raw === 'okay' || raw === 'ok') return 'Okay';

  const notes = (resp.notes || '').toLowerCase();
  const match = notes.match(/\[deal:\s*([^\]]+)\]/i);
  const tag = (match?.[1] || '').trim();
  if (tag === 'hot deal' || tag === 'hot lead') return 'Hot Deal';
  if (tag === 'average' || tag === 'avg') return 'Average';
  if (tag === 'okay' || tag === 'ok') return 'Okay';
  return '';
}

export function formatDealTierBadge(tier?: string | null): string {
  const norm = String(tier || '').trim().toLowerCase();
  if (!norm) return '';
  if (norm === 'hot deal' || norm === 'hot_deal' || norm === 'hot lead' || norm === 'hot_lead') return 'Hot Lead';
  if (norm === 'average' || norm === 'avg') return 'Avg';
  if (norm === 'okay' || norm === 'ok') return 'Ok';
  return String(tier);
}

export function extractWhatsappDemoSchedule(
  resp?: Partial<AdminResponse> | {
    whatsappDemoDate?: string;
    whatsappDemoHour?: string;
    whatsappDemoMin?: string;
    notes?: string;
  } | null
): string {
  if (!resp) return '';
  const date = (resp as any).whatsapp_demo_date || (resp as any).whatsappDemoDate || '';
  const hour = (resp as any).whatsapp_demo_hour || (resp as any).whatsappDemoHour || '';
  const min = (resp as any).whatsapp_demo_min || (resp as any).whatsappDemoMin || '';
  if (date) {
    return `${String(date).slice(0, 10)}${hour ? ` ${hour}` : ''}${hour && min ? `:${min}` : ''}`.trim();
  }
  const match = (resp.notes || '').match(/WA Demo Follow-up:\s*([^|]+)/i);
  return match ? match[1].trim() : '';
}

export function normalizeResponseCategory(
  resp?: Partial<AdminResponse> | {
    type?: string;
    response_type?: string;
    outcome?: string;
    sentiment?: string;
    notes?: string;
  } | null
): 'Positive' | 'Negative' | 'No Response' | null {
  if (!resp) return null;
  const callType = ((resp as any).response_type || (resp as any).type || '').trim().toLowerCase();
  const rawOutcome = ((resp as any).outcome || (resp as any).sentiment || '').trim().toLowerCase();
  const notes = (resp.notes || '').toLowerCase();

  if (
    rawOutcome === 'no response' ||
    rawOutcome === 'no_response' ||
    rawOutcome.includes('no response') ||
    callType.includes('no answer') ||
    callType.includes('not reachable') ||
    notes.includes('[no response')
  ) {
    return 'No Response';
  }
  if (rawOutcome.includes('neg') && (notes.includes('[negative - no answer]') || notes.includes('[negative - not reachable]'))) {
    return 'No Response';
  }
  if (rawOutcome.includes('neg')) return 'Negative';
  if (rawOutcome.includes('pos')) return 'Positive';
  if (callType.includes('answer') && !callType.includes('no')) return 'Positive';
  return null;
}

export interface EffectiveCallResolution {
  category: 'Positive' | 'Negative' | 'No Response' | null;
  effectiveResponse: AdminResponse | null;
  latestChronological: AdminResponse | null;
  noResponseCount: number;
  autoNegativeFromNoResponse: boolean;
}

/**
 * Resolves the effective status across a shop's call history (newest-first):
 * 1. If the merchant has ever answered (Positive or Negative), keep the latest answered
 *    outcome even if subsequent calls went unanswered ("No Response").
 * 2. If they have never answered and have 7+ unanswered calls, mark Negative automatically.
 * 3. Otherwise (1..6 unanswered calls only), mark as "No Response".
 */
export function resolveEffectiveCallResponse(
  responsesNewestFirst: AdminResponse[] = []
): EffectiveCallResolution {
  if (!Array.isArray(responsesNewestFirst) || responsesNewestFirst.length === 0) {
    return {
      category: null,
      effectiveResponse: null,
      latestChronological: null,
      noResponseCount: 0,
      autoNegativeFromNoResponse: false,
    };
  }

  const sorted = [...responsesNewestFirst].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  const noResponseCount = sorted.filter(
    (r) => normalizeResponseCategory(r) === 'No Response'
  ).length;

  const latestAnswered = sorted.find((r) => {
    const cat = normalizeResponseCategory(r);
    return cat === 'Positive' || cat === 'Negative';
  });

  if (latestAnswered) {
    return {
      category: normalizeResponseCategory(latestAnswered),
      effectiveResponse: latestAnswered,
      latestChronological: sorted[0],
      noResponseCount,
      autoNegativeFromNoResponse: false,
    };
  }

  if (noResponseCount >= 7) {
    return {
      category: 'Negative',
      effectiveResponse: sorted[0],
      latestChronological: sorted[0],
      noResponseCount,
      autoNegativeFromNoResponse: true,
    };
  }

  return {
    category: normalizeResponseCategory(sorted[0]) || 'No Response',
    effectiveResponse: sorted[0],
    latestChronological: sorted[0],
    noResponseCount,
    autoNegativeFromNoResponse: false,
  };
}

function cacheResponseLocally(record: AdminResponse) {
  if (typeof window === 'undefined') return;
  try {
    if (record.shop_id) {
      const shopKey = `counterpro_call_responses_${record.shop_id}`;
      const existingShop = localStorage.getItem(shopKey);
      const list: any[] = existingShop ? JSON.parse(existingShop) : [];
      localStorage.setItem(shopKey, JSON.stringify([record, ...list.filter((r) => r?.id !== record.id)]));
    }
    const allKey = 'counterpro_all_responses';
    const existingAll = localStorage.getItem(allKey);
    const allList: any[] = existingAll ? JSON.parse(existingAll) : [];
    localStorage.setItem(allKey, JSON.stringify([record, ...allList.filter((r) => r?.id !== record.id)]));
  } catch {
    // ignore storage errors
  }
}

function removeCachedResponse(id: string) {
  if (typeof window !== 'undefined') {
    try {
      const allRaw = localStorage.getItem('counterpro_all_responses');
      if (allRaw) {
        const parsed = JSON.parse(allRaw);
        if (Array.isArray(parsed)) {
          localStorage.setItem('counterpro_all_responses', JSON.stringify(parsed.filter((r) => r?.id !== id)));
        }
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('counterpro_call_responses_')) {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              localStorage.setItem(key, JSON.stringify(parsed.filter((r) => r?.id !== id)));
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }
}

export async function fetchAllResponses(shopId?: string): Promise<AdminResponse[]> {
  const byId = new Map<string, AdminResponse>();

  const ingest = (row: any) => {
    if (!row?.id) return;
    const normalized: AdminResponse = {
      id: row.id,
      shop_id: row.shop_id,
      shop_name: row.shop_name || '',
      employee_name: row.employee_name || row.recordedBy || 'Admin',
      employee_email: row.employee_email || '',
      response_type: row.response_type || row.type || 'Answered',
      outcome: row.outcome || row.sentiment || 'Positive',
      sentiment: row.sentiment || row.outcome || 'Positive',
      deal_tier: row.deal_tier || row.dealTier || '',
      notes: row.notes || '',
      customer_feedback: row.customer_feedback || row.customerFeedback || '',
      customer_reason: row.customer_reason || row.customerReason || '',
      business_type: row.business_type || row.businessType || '',
      incomplete_registration: Boolean(row.incomplete_registration ?? row.incompleteRegistration),
      quick_close_status: row.quick_close_status || row.quickCloseStatus || '',
      service_type: row.service_type || row.serviceType || '',
      lead_source: row.lead_source || row.leadSource || '',
      demo_status: row.demo_status || row.demoStatus || '',
      whatsapp_demo_date: row.whatsapp_demo_date || row.whatsappDemoDate || '',
      whatsapp_demo_hour: row.whatsapp_demo_hour || row.whatsappDemoHour || '',
      whatsapp_demo_min: row.whatsapp_demo_min || row.whatsappDemoMin || '',
      timer_duration: row.timer_duration || row.duration || '',
      follow_up_date: row.follow_up_date || row.followUpDate || '',
      follow_up_priority: row.follow_up_priority || row.priority || 'Medium',
      created_at: row.created_at || row.date || new Date().toISOString(),
    };
    const existing = byId.get(normalized.id);
    if (!existing) {
      byId.set(normalized.id, normalized);
    } else {
      byId.set(normalized.id, {
        ...existing,
        ...normalized,
        deal_tier: existing.deal_tier || normalized.deal_tier || '',
        whatsapp_demo_date: existing.whatsapp_demo_date || normalized.whatsapp_demo_date || '',
        whatsapp_demo_hour: existing.whatsapp_demo_hour || normalized.whatsapp_demo_hour || '',
        whatsapp_demo_min: existing.whatsapp_demo_min || normalized.whatsapp_demo_min || '',
      });
    }
  };

  try {
    const url = shopId ? `/api/admin/responses?shop_id=${encodeURIComponent(shopId)}` : '/api/admin/responses';
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.responses)) {
        data.responses.forEach(ingest);
      }
    }
  } catch (err) {
    console.warn('API responses fetch warning:', err);
  }

  // Always merge direct Supabase admin_responses + audit_logs so Vercel/SSR cold caches never hide data
  try {
    let supaQuery = supabase.from('admin_responses').select('*').order('created_at', { ascending: false });
    if (shopId) supaQuery = supaQuery.eq('shop_id', shopId);
    const { data: supaData, error: supaErr } = await supaQuery;
    if (!supaErr && Array.isArray(supaData)) {
      supaData.forEach(ingest);
    }
  } catch {
    // ignore
  }

  try {
    let auditQuery = supabase
      .from('audit_logs')
      .select('*')
      .eq('action', 'customer_response.added')
      .order('created_at', { ascending: false });
    if (shopId) auditQuery = auditQuery.eq('shop_id', shopId);
    const { data: auditData, error: auditErr } = await auditQuery;
    if (!auditErr && Array.isArray(auditData)) {
      auditData.forEach((row: any) => {
        const meta = row.metadata || {};
        ingest({
          ...meta,
          id: meta.response_id || row.id,
          shop_id: row.shop_id || meta.shop_id,
          created_at: meta.created_at || row.created_at,
        });
      });
    }
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    try {
      const keysToRead = shopId
        ? [`counterpro_call_responses_${shopId}`, 'counterpro_all_responses']
        : ['counterpro_all_responses'];
      keysToRead.forEach((k) => {
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) parsed.forEach(ingest);
        }
      });
      if (!shopId) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('counterpro_call_responses_')) {
            const raw = localStorage.getItem(key);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                const shopIdFromKey = key.replace('counterpro_call_responses_', '');
                parsed.forEach((entry: any) => ingest({ shop_id: shopIdFromKey, ...entry }));
              }
            }
          }
        }
      }
    } catch {
      // ignore localStorage errors
    }
  }

  const list = Array.from(byId.values()).filter((r) => !shopId || r.shop_id === shopId);
  list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return list;
}

export async function createResponse(
  payload: Omit<AdminResponse, 'id' | 'created_at'> & { created_at?: string }
): Promise<AdminResponse> {
  const createdAtIso = payload.created_at || new Date().toISOString();
  let savedResponse: AdminResponse | null = null;

  try {
    const res = await fetch('/api/admin/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, created_at: createdAtIso }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.response) {
        savedResponse = data.response;
      }
    }
  } catch (err) {
    console.warn('API response save failed, using direct Supabase fallback:', err);
  }

  if (!savedResponse) {
    const fallbackId = `resp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    savedResponse = {
      ...payload,
      id: fallbackId,
      created_at: createdAtIso,
    };

    try {
      const baseInsert = {
        shop_id: payload.shop_id,
        shop_name: payload.shop_name || '',
        employee_name: payload.employee_name || 'Admin',
        employee_email: payload.employee_email || '',
        response_type: payload.response_type || 'Answered',
        outcome: payload.outcome || 'Positive',
        sentiment: payload.sentiment || payload.outcome || 'Positive',
        notes: payload.notes || '',
        customer_feedback: payload.customer_feedback || '',
        customer_reason: payload.customer_reason || '',
        business_type: payload.business_type || '',
        incomplete_registration: Boolean(payload.incomplete_registration),
        quick_close_status: payload.quick_close_status || '',
        service_type: payload.service_type || '',
        lead_source: payload.lead_source || '',
        demo_status: payload.demo_status || '',
        timer_duration: payload.timer_duration || '',
        follow_up_date: payload.follow_up_date ? payload.follow_up_date.slice(0, 10) : null,
        follow_up_priority: payload.follow_up_priority || 'Medium',
        created_at: createdAtIso,
      };
      const { data: extRow, error: extErr } = await supabase
        .from('admin_responses')
        .insert([
          {
            ...baseInsert,
            deal_tier: payload.deal_tier || null,
            whatsapp_demo_date: payload.whatsapp_demo_date ? payload.whatsapp_demo_date.slice(0, 10) : null,
            whatsapp_demo_hour: payload.whatsapp_demo_hour || null,
            whatsapp_demo_min: payload.whatsapp_demo_min || null,
          },
        ])
        .select('id')
        .single();

      if (!extErr && extRow?.id) {
        savedResponse.id = extRow.id;
      } else if (extErr) {
        const { data: baseRow } = await supabase
          .from('admin_responses')
          .insert([baseInsert])
          .select('id')
          .single();
        if (baseRow?.id) savedResponse.id = baseRow.id;
      }

      const { error: auditErr } = await supabase.from('audit_logs').insert([
        {
          shop_id: payload.shop_id,
          action: 'customer_response.added',
          entity_type: 'customer_response',
          metadata: { ...savedResponse, response_id: savedResponse.id },
        },
      ]);
      if (auditErr) throw new Error(auditErr.message);
    } catch (supaErr) {
      console.warn('Direct Supabase fallback warning:', supaErr);
      throw new Error('Response was not saved. Please try again.');
    }
  }

  cacheResponseLocally(savedResponse);
  return savedResponse;
}

// One-time recovery: before 29 Dec 2026 a failed save stayed only in the saver's browser
let strandedUpload: Promise<number> | null = null;

export function uploadStrandedResponses(shopIds: Set<string>): Promise<number> {
  // Two overlapping page loads must not upload the same rows twice
  strandedUpload ??= runStrandedUpload(shopIds).finally(() => (strandedUpload = null));
  return strandedUpload;
}

async function runStrandedUpload(shopIds: Set<string>): Promise<number> {
  const doneKey = 'counter365_stranded_uploaded';
  if (typeof window === 'undefined' || localStorage.getItem(doneKey)) return 0;

  const prefix = 'counterpro_call_responses_';
  const local: any[] = [];
  for (const key of Object.keys(localStorage).sort()) {
    if (key !== 'counterpro_all_responses' && !key.startsWith(prefix)) continue;
    try {
      const rows = JSON.parse(localStorage.getItem(key) || '[]');
      for (const r of rows) {
        local.push({
          ...r,
          shop_id: r.shop_id || key.replace(prefix, ''),
          created_at: r.created_at || r.date,
          response_type: r.response_type || r.type,
          employee_name: r.employee_name || r.recordedBy,
        });
      }
    } catch {
      // skip an unreadable cache entry
    }
  }

  const server: any[] = [];
  for (const id of Array.from(new Set(local.map((r) => r.shop_id))).filter((id) => shopIds.has(id))) {
    const res = await fetch(`/api/admin/responses?shop_id=${encodeURIComponent(id)}`);
    // Without the server's copy we cannot tell what is missing, so try again next load
    if (!res.ok) return 0;
    server.push(...((await res.json()).responses || []));
  }

  let uploaded = 0;
  let failed = 0;
  for (const { id, ...payload } of findStranded(local, server, shopIds, Date.parse('2026-12-30T00:00:00Z'))) {
    try {
      await createResponse(payload as any);
      removeCachedResponse(id);
      uploaded++;
    } catch {
      failed++; // the browser copy stays for a retry; one rejected row must not block the rest
    }
  }
  if (failed) throw new Error(`${failed} responses could not be saved`);
  localStorage.setItem(doneKey, new Date().toISOString());
  return uploaded;
}

export async function deleteResponseById(id: string): Promise<boolean> {
  removeCachedResponse(id);

  try {
    await supabase.from('admin_responses').delete().eq('id', id);
  } catch {
    // ignore
  }

  try {
    const res = await fetch(`/api/admin/responses?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch (err) {
    console.warn('Failed to delete response from API:', err);
    return false;
  }
}
