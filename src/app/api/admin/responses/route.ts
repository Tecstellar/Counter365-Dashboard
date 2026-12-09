import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_CkIw1TkmOb9qbIVd8Lb0RA_8FCAHfli';
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});

const DATA_DIR = path.join(process.cwd(), 'data');
const RESPONSES_FILE = path.join(DATA_DIR, 'responses.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(RESPONSES_FILE)) {
    fs.writeFileSync(RESPONSES_FILE, JSON.stringify([]), 'utf-8');
  }
}

function readLocalResponses(): any[] {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(RESPONSES_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading responses.json:', err);
    return [];
  }
}

function writeLocalResponses(list: any[]) {
  ensureDataFile();
  fs.writeFileSync(RESPONSES_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function mergeResponseFields(existing: any, incoming: any) {
  return {
    ...existing,
    ...incoming,
    id: existing.id || incoming.id,
    shop_name: existing.shop_name || incoming.shop_name || '',
    employee_name:
      (incoming.employee_name && incoming.employee_name !== 'Admin' ? incoming.employee_name : existing.employee_name) ||
      incoming.employee_name ||
      'Admin',
    employee_email: existing.employee_email || incoming.employee_email || '',
    deal_tier: existing.deal_tier || incoming.deal_tier || '',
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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const shopId = searchParams.get('shop_id');

  try {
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

    // 1. Check Supabase public.admin_responses table
    try {
      let directQuery = supabase
        .from('admin_responses')
        .select('*')
        .order('created_at', { ascending: false });

      if (shopId) {
        directQuery = directQuery.eq('shop_id', shopId);
      }

      const { data: directData, error: directErr } = await directQuery;
      if (!directErr && directData && directData.length > 0) {
        directData.forEach((row: any) => {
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
    } catch (e) {
      // Table may not exist until user runs migration
    }

    // 2. Also fetch from Supabase audit_logs as backup cloud storage
    try {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .eq('action', 'customer_response.added')
        .order('created_at', { ascending: false });

      if (shopId) {
        query = query.eq('shop_id', shopId);
      }

      const { data: dbData, error } = await query;
      if (!error && dbData && dbData.length > 0) {
        dbData.forEach((row: any) => {
          const meta = row.metadata || {};
          const recordId = meta.response_id || row.id;
          upsertItem({
            id: recordId,
            shop_id: row.shop_id,
            shop_name: meta.shop_name || '',
            employee_name: meta.employee_name || 'Admin',
            employee_email: meta.employee_email || '',
            response_type: meta.response_type || 'Answered',
            outcome: meta.outcome || 'Positive',
            sentiment: meta.sentiment || meta.outcome || 'Positive',
            deal_tier: meta.deal_tier || '',
            notes: meta.notes || '',
            customer_feedback: meta.customer_feedback || '',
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
    } catch (dbErr) {
      console.warn('Supabase audit_logs fetch warning:', dbErr);
    }

    let mergedList = Array.from(byId.values());
    writeLocalResponses(mergedList);

    if (shopId) {
      mergedList = mergedList.filter((r: any) => r.shop_id === shopId);
    }

    mergedList.sort(
      (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return NextResponse.json({ success: true, responses: mergedList });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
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

    if (!shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }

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

    // 1. Try inserting directly into Supabase public.admin_responses table first so we get canonical UUID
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
        follow_up_date: newResponse.follow_up_date ? newResponse.follow_up_date : null,
        follow_up_priority: newResponse.follow_up_priority,
        created_at: newResponse.created_at,
      };

      const { data: extData, error: extErr } = await supabase
        .from('admin_responses')
        .insert([
          {
            ...baseInsertPayload,
            deal_tier: newResponse.deal_tier || null,
            whatsapp_demo_date: newResponse.whatsapp_demo_date ? newResponse.whatsapp_demo_date.slice(0, 10) : null,
            whatsapp_demo_hour: newResponse.whatsapp_demo_hour || null,
            whatsapp_demo_min: newResponse.whatsapp_demo_min || null,
          },
        ])
        .select('id')
        .single();

      if (!extErr && extData?.id) {
        newResponse.id = extData.id;
      } else if (extErr) {
        const { data: baseData } = await supabase
          .from('admin_responses')
          .insert([baseInsertPayload])
          .select('id')
          .single();
        if (baseData?.id) {
          newResponse.id = baseData.id;
        }
      }
    } catch (dbDirectErr) {
      // Table may not exist yet, fallback gracefully
    }

    // 2. Save to local server persistent database with unified ID
    const localList = readLocalResponses();
    localList.unshift(newResponse);
    writeLocalResponses(localList);

    // 3. Sync to Supabase audit_logs as backup cloud storage
    try {
      await supabase.from('audit_logs').insert([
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
    } catch (dbErr) {
      console.warn('Supabase audit_logs insert warning:', dbErr);
    }

    return NextResponse.json({ success: true, response: newResponse });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'id parameter is required' }, { status: 400 });
    }

    let localList = readLocalResponses();
    localList = localList.filter((r: any) => r.id !== id);
    writeLocalResponses(localList);

    // Try deleting from public.admin_responses table as well
    try {
      await supabase.from('admin_responses').delete().eq('id', id);
    } catch (e) {}

    return NextResponse.json({ success: true, message: 'Response deleted' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
