import { supabase } from './supabase';
import { readSafeJsonArray, writeSafeJsonArray } from './safeJsonStore';

const RESPONSES_FILE = 'responses.json';

export function readLocalResponses(): any[] {
  return readSafeJsonArray(RESPONSES_FILE);
}

export function writeLocalResponses(list: any[]) {
  writeSafeJsonArray(RESPONSES_FILE, list);
}

function mergeResponseFields(existing: any, incoming: any) {
  return {
    ...existing,
    ...incoming,
    id: existing.id || incoming.id,
    shop_name: existing.shop_name || incoming.shop_name || '',
    employee_name:
      (incoming.employee_name && incoming.employee_name !== 'Admin'
        ? incoming.employee_name
        : existing.employee_name) ||
      incoming.employee_name ||
      'Admin',
    employee_email: existing.employee_email || incoming.employee_email || '',
    deal_tier: existing.deal_tier || incoming.deal_tier || '',
    customer_reason: existing.customer_reason || incoming.customer_reason || '',
    business_type: existing.business_type || incoming.business_type || '',
    incomplete_registration: Boolean(existing.incomplete_registration || incoming.incomplete_registration),
    quick_close_status: existing.quick_close_status || incoming.quick_close_status || '',
    whatsapp_demo_date: existing.whatsapp_demo_date || incoming.whatsapp_demo_date || '',
    whatsapp_demo_hour: existing.whatsapp_demo_hour || incoming.whatsapp_demo_hour || '',
    whatsapp_demo_min: existing.whatsapp_demo_min || incoming.whatsapp_demo_min || '',
    notes: (existing.notes || '').length >= (incoming.notes || '').length ? existing.notes : incoming.notes,
    created_at: existing.created_at || incoming.created_at,
  };
}

function getFingerprintKey(r: any): string {
  const ts = new Date(r.created_at || Date.now()).getTime();
  const bucket = isNaN(ts) ? 0 : Math.floor(ts / 10000);
  return `${r.shop_id || ''}|${bucket}|${(r.response_type || '').toLowerCase()}|${(r.outcome || '').toLowerCase()}`;
}

export async function getMergedServerResponses(shopId?: string | null): Promise<any[]> {
  const byId = new Map<string, any>();
  const fingerprintToId = new Map<string, string>();

  const upsertItem = (item: any) => {
    if (!item?.id) return;
    if (byId.has(item.id)) {
      byId.set(item.id, mergeResponseFields(byId.get(item.id), item));
      return;
    }
    const fp = getFingerprintKey(item);
    const existingId = fingerprintToId.get(fp);
    if (existingId && byId.has(existingId)) {
      byId.set(existingId, mergeResponseFields(byId.get(existingId), item));
      return;
    }
    byId.set(item.id, item);
    fingerprintToId.set(fp, item.id);
  };

  readLocalResponses().forEach(upsertItem);

  const [directRes, auditRes] = await Promise.allSettled([
    (() => {
      let directQuery = supabase
        .from('admin_responses')
        .select('*')
        .order('created_at', { ascending: false });
      if (shopId) directQuery = directQuery.eq('shop_id', shopId);
      return directQuery;
    })(),
    (() => {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .eq('action', 'customer_response.added')
        .order('created_at', { ascending: false });
      if (shopId) query = query.eq('shop_id', shopId);
      return query;
    })(),
  ]);

  if (directRes.status === 'fulfilled' && !directRes.value.error && Array.isArray(directRes.value.data)) {
    directRes.value.data.forEach((row: any) => {
      upsertItem({
        id: row.id,
        shop_id: row.shop_id,
        shop_name: row.shop_name || '',
        employee_name: row.employee_name || 'Admin',
        employee_email: row.employee_email || '',
        response_type: row.response_type || 'Answered',
        outcome: row.outcome || 'Positive',
        sentiment: row.sentiment || row.outcome || 'Positive',
        deal_tier: row.deal_tier || '',
        notes: row.notes || '',
        customer_feedback: row.customer_feedback || '',
        customer_reason: row.customer_reason || '',
        business_type: row.business_type || '',
        incomplete_registration: Boolean(row.incomplete_registration),
        quick_close_status: row.quick_close_status || '',
        service_type: row.service_type || '',
        lead_source: row.lead_source || '',
        demo_status: row.demo_status || '',
        whatsapp_demo_date: row.whatsapp_demo_date || '',
        whatsapp_demo_hour: row.whatsapp_demo_hour || '',
        whatsapp_demo_min: row.whatsapp_demo_min || '',
        timer_duration: row.timer_duration || '',
        follow_up_date: row.follow_up_date || '',
        follow_up_priority: row.follow_up_priority || 'Medium',
        created_at: row.created_at,
      });
    });
  }

  if (auditRes.status === 'fulfilled' && !auditRes.value.error && Array.isArray(auditRes.value.data)) {
    auditRes.value.data.forEach((row: any) => {
      const meta = row.metadata || {};
      const recordId = meta.response_id || row.id;
      upsertItem({
        id: recordId,
        shop_id: row.shop_id || meta.shop_id,
        shop_name: meta.shop_name || '',
        employee_name: meta.employee_name || 'Admin',
        employee_email: meta.employee_email || '',
        response_type: meta.response_type || 'Answered',
        outcome: meta.outcome || 'Positive',
        sentiment: meta.sentiment || meta.outcome || 'Positive',
        deal_tier: meta.deal_tier || '',
        notes: meta.notes || '',
        customer_feedback: meta.customer_feedback || '',
        customer_reason: meta.customer_reason || '',
        business_type: meta.business_type || '',
        incomplete_registration: Boolean(meta.incomplete_registration),
        quick_close_status: meta.quick_close_status || '',
        service_type: meta.service_type || '',
        lead_source: meta.lead_source || '',
        demo_status: meta.demo_status || '',
        whatsapp_demo_date: meta.whatsapp_demo_date || '',
        whatsapp_demo_hour: meta.whatsapp_demo_hour || '',
        whatsapp_demo_min: meta.whatsapp_demo_min || '',
        timer_duration: meta.timer_duration || '',
        follow_up_date: meta.follow_up_date || '',
        follow_up_priority: meta.follow_up_priority || 'Medium',
        created_at: meta.created_at || row.created_at,
      });
    });
  }

  let mergedList = Array.from(byId.values());
  if (!shopId) {
    writeLocalResponses(mergedList);
  } else {
    mergedList = mergedList.filter((r: any) => r.shop_id === shopId);
  }

  mergedList.sort(
    (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return mergedList;
}

export async function persistServerResponse(body: any) {
  const {
    shop_id,
    shop_name,
    employee_name,
    employee_email,
    response_type,
    outcome,
    sentiment,
    deal_tier,
    notes,
    customer_feedback,
    customer_reason,
    business_type,
    incomplete_registration,
    quick_close_status,
    service_type,
    lead_source,
    demo_status,
    whatsapp_demo_date,
    whatsapp_demo_hour,
    whatsapp_demo_min,
    timer_duration,
    follow_up_date,
    follow_up_priority,
    created_at,
  } = body;

  const parsedCreatedAt = created_at ? new Date(created_at) : new Date();
  const validCreatedAt = !isNaN(parsedCreatedAt.getTime())
    ? parsedCreatedAt.toISOString()
    : new Date().toISOString();

  const newResponse = {
    id: `resp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    shop_id,
    shop_name: shop_name || '',
    employee_name: employee_name || 'Admin',
    employee_email: employee_email || '',
    response_type: response_type || 'Answered',
    outcome: outcome || sentiment || 'Positive',
    sentiment: sentiment || outcome || 'Positive',
    deal_tier: deal_tier || '',
    notes: notes || '',
    customer_feedback: customer_feedback || '',
    customer_reason: customer_reason || '',
    business_type: business_type || '',
    incomplete_registration: Boolean(incomplete_registration),
    quick_close_status: quick_close_status || '',
    service_type: service_type || '',
    lead_source: lead_source || '',
    demo_status: demo_status || '',
    whatsapp_demo_date: whatsapp_demo_date || '',
    whatsapp_demo_hour: whatsapp_demo_hour || '',
    whatsapp_demo_min: whatsapp_demo_min || '',
    timer_duration: timer_duration || '',
    follow_up_date: follow_up_date || '',
    follow_up_priority: follow_up_priority || 'Medium',
    created_at: validCreatedAt,
  };

  // supabase-js returns errors instead of throwing
  let savedToCloud = false;

  try {
    const baseInsertPayload = {
      shop_id,
      shop_name: newResponse.shop_name,
      employee_name: newResponse.employee_name,
      employee_email: newResponse.employee_email,
      response_type: newResponse.response_type,
      outcome: newResponse.outcome,
      sentiment: newResponse.sentiment,
      notes: newResponse.notes,
      customer_feedback: newResponse.customer_feedback,
      service_type: newResponse.service_type,
      lead_source: newResponse.lead_source,
      demo_status: newResponse.demo_status,
      timer_duration: newResponse.timer_duration,
      follow_up_date: newResponse.follow_up_date ? newResponse.follow_up_date.slice(0, 10) : null,
      follow_up_priority: newResponse.follow_up_priority,
      created_at: newResponse.created_at,
    };

    const { data: extData, error: extErr } = await supabase
      .from('admin_responses')
      .insert([
        {
          ...baseInsertPayload,
          deal_tier: newResponse.deal_tier || null,
          customer_reason: newResponse.customer_reason || null,
          business_type: newResponse.business_type || null,
          incomplete_registration: newResponse.incomplete_registration || false,
          quick_close_status: newResponse.quick_close_status || null,
          whatsapp_demo_date: newResponse.whatsapp_demo_date ? newResponse.whatsapp_demo_date.slice(0, 10) : null,
          whatsapp_demo_hour: newResponse.whatsapp_demo_hour || null,
          whatsapp_demo_min: newResponse.whatsapp_demo_min || null,
        },
      ])
      .select('id')
      .single();

    if (!extErr && extData?.id) {
      newResponse.id = extData.id;
      savedToCloud = true;
    } else if (extErr) {
      const { data: baseData } = await supabase
        .from('admin_responses')
        .insert([baseInsertPayload])
        .select('id')
        .single();
      if (baseData?.id) {
        newResponse.id = baseData.id;
        savedToCloud = true;
      }
    }
  } catch {
    // Fallback gracefully if admin_responses table doesn't exist
  }

  try {
    const { error } = await supabase.from('audit_logs').insert([
      {
        shop_id,
        action: 'customer_response.added',
        entity_type: 'customer_response',
        metadata: {
          response_id: newResponse.id,
          shop_name: newResponse.shop_name,
          employee_name: newResponse.employee_name,
          employee_email: newResponse.employee_email,
          response_type: newResponse.response_type,
          outcome: newResponse.outcome,
          sentiment: newResponse.sentiment,
          deal_tier: newResponse.deal_tier,
          notes: newResponse.notes,
          customer_feedback: newResponse.customer_feedback,
          customer_reason: newResponse.customer_reason,
          business_type: newResponse.business_type,
          incomplete_registration: newResponse.incomplete_registration,
          quick_close_status: newResponse.quick_close_status,
          service_type: newResponse.service_type,
          lead_source: newResponse.lead_source,
          demo_status: newResponse.demo_status,
          whatsapp_demo_date: newResponse.whatsapp_demo_date,
          whatsapp_demo_hour: newResponse.whatsapp_demo_hour,
          whatsapp_demo_min: newResponse.whatsapp_demo_min,
          timer_duration: newResponse.timer_duration,
          follow_up_date: newResponse.follow_up_date,
          follow_up_priority: newResponse.follow_up_priority,
          created_at: newResponse.created_at,
        },
      },
    ]);
    if (!error) savedToCloud = true;
  } catch (dbErr) {
    console.warn('Supabase audit_logs insert warning:', dbErr);
  }

  if (!savedToCloud) throw new Error('Response could not be saved');
  const localList = readLocalResponses();
  localList.unshift(newResponse);
  writeLocalResponses(localList);

  return newResponse;
}

export async function deleteServerResponseById(id: string) {
  const localList = readLocalResponses().filter((r: any) => r.id !== id);
  writeLocalResponses(localList);

  try {
    await supabase.from('admin_responses').delete().eq('id', id);
  } catch {
    // ignore
  }

  const { error } = await supabase
    .from('audit_logs')
    .delete()
    .eq('action', 'customer_response.added')
    .eq('metadata->>response_id', id);
  if (error) throw new Error(error.message);
}
