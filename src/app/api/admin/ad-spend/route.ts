import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '../../../../lib/supabase';
import { getSessionFromRequest } from '../../../../lib/session';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';

const AD_SPEND_FILE = 'ad-spend.json';

export interface AdSpendRow {
  id: string;
  spend_date: string;
  total_amount: number;
  tamil_nadu_amount: number;
  kerala_amount: number;
  karnataka_amount: number;
  andhra_amount: number;
  telangana_amount: number;
  notes?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

function normalizeRow(row: any): AdSpendRow | null {
  const spendDate = String(row?.spend_date || '').slice(0, 10);
  if (!spendDate || !/^\d{4}-\d{2}-\d{2}$/.test(spendDate)) return null;

  const tamilNadu = Number(row.tamil_nadu_amount || 0) || 0;
  const kerala = Number(row.kerala_amount || 0) || 0;
  const karnataka = Number(row.karnataka_amount || 0) || 0;
  const andhra = Number(row.andhra_amount || 0) || 0;
  const telangana = Number(row.telangana_amount || 0) || 0;
  const regionSum = tamilNadu + kerala + karnataka + andhra + telangana;
  const rawTotal = Number(row.total_amount || 0) || 0;
  const totalAmount = rawTotal > 0 ? rawTotal : regionSum;

  return {
    id: String(row.id || `ad_${spendDate}`),
    spend_date: spendDate,
    total_amount: Math.round(totalAmount * 100) / 100,
    tamil_nadu_amount: Math.round(tamilNadu * 100) / 100,
    kerala_amount: Math.round(kerala * 100) / 100,
    karnataka_amount: Math.round(karnataka * 100) / 100,
    andhra_amount: Math.round(andhra * 100) / 100,
    telangana_amount: Math.round(telangana * 100) / 100,
    notes: String(row.notes || ''),
    updated_by: String(row.updated_by || 'Super Admin'),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = createServiceSupabase();
  try {
    const byDate = new Map<string, AdSpendRow>();

    const ingest = (raw: any) => {
      const normalized = normalizeRow(raw);
      if (normalized) {
        byDate.set(normalized.spend_date, normalized);
      }
    };

    // 1. Serverless-safe local cache
    readSafeJsonArray(AD_SPEND_FILE).forEach(ingest);

    // 2. Audit logs cloud backup (replay oldest -> newest so latest state wins)
    try {
      const { data: logs, error: logErr } = await supabase
        .from('audit_logs')
        .select('*')
        .in('action', ['ad_spend.saved', 'ad_spend.deleted'])
        .order('created_at', { ascending: true });

      if (!logErr && logs) {
        logs.forEach((log: any) => {
          const meta = log.metadata || {};
          const dateKey = String(meta.spend_date || log.entity_id || '').slice(0, 10);
          if (!dateKey) return;
          if (log.action === 'ad_spend.deleted') {
            byDate.delete(dateKey);
          } else {
            ingest({ ...meta, spend_date: dateKey, updated_at: meta.updated_at || log.created_at });
          }
        });
      }
    } catch {
      // ignore
    }

    // 3. Direct Supabase public.ad_spend table (highest priority)
    try {
      const { data, error } = await supabase
        .from('ad_spend')
        .select('*')
        .order('spend_date', { ascending: false });

      if (!error && data) {
        data.forEach(ingest);
      }
    } catch {
      // Table may not exist before migration runs
    }

    const entries = Array.from(byDate.values()).sort((a, b) =>
      b.spend_date.localeCompare(a.spend_date)
    );
    writeSafeJsonArray(AD_SPEND_FILE, entries);

    return NextResponse.json({ success: true, entries });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = createServiceSupabase();
  try {
    const body = await req.json();
    const spendDate = String(body.spend_date || '').slice(0, 10);

    if (!spendDate || !/^\d{4}-\d{2}-\d{2}$/.test(spendDate)) {
      return NextResponse.json(
        { success: false, error: 'Valid spend_date (YYYY-MM-DD) is required.' },
        { status: 400 }
      );
    }

    const tamilNadu = Math.max(0, Number(body.tamil_nadu_amount || 0) || 0);
    const kerala = Math.max(0, Number(body.kerala_amount || 0) || 0);
    const karnataka = Math.max(0, Number(body.karnataka_amount || 0) || 0);
    const andhra = Math.max(0, Number(body.andhra_amount || 0) || 0);
    const telangana = Math.max(0, Number(body.telangana_amount || 0) || 0);
    const regionSum = tamilNadu + kerala + karnataka + andhra + telangana;
    const rawTotal = Math.max(0, Number(body.total_amount ?? 0) || 0);
    const totalAmount = rawTotal > 0 ? rawTotal : regionSum;

    const nowIso = new Date().toISOString();
    const record: AdSpendRow = {
      id: `ad_${spendDate}`,
      spend_date: spendDate,
      total_amount: Math.round(totalAmount * 100) / 100,
      tamil_nadu_amount: Math.round(tamilNadu * 100) / 100,
      kerala_amount: Math.round(kerala * 100) / 100,
      karnataka_amount: Math.round(karnataka * 100) / 100,
      andhra_amount: Math.round(andhra * 100) / 100,
      telangana_amount: Math.round(telangana * 100) / 100,
      notes: String(body.notes || '').trim(),
      updated_by: String(body.updated_by || 'Super Admin').trim(),
      created_at: nowIso,
      updated_at: nowIso,
    };

    // 1. Upsert into Supabase public.ad_spend table
    try {
      const { data: dbData, error: dbErr } = await supabase
        .from('ad_spend')
        .upsert(
          [
            {
              spend_date: record.spend_date,
              total_amount: record.total_amount,
              tamil_nadu_amount: record.tamil_nadu_amount,
              kerala_amount: record.kerala_amount,
              karnataka_amount: record.karnataka_amount,
              andhra_amount: record.andhra_amount,
              telangana_amount: record.telangana_amount,
              notes: record.notes,
              updated_by: record.updated_by,
              updated_at: nowIso,
            },
          ],
          { onConflict: 'spend_date' }
        )
        .select('*')
        .single();

      if (!dbErr && dbData?.id) {
        record.id = dbData.id;
        record.created_at = dbData.created_at || record.created_at;
      }
    } catch {
      // Fallback via audit_logs below
    }

    // 2. Cloud backup in audit_logs
    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'ad_spend.saved',
          entity_type: 'ad_spend',
          entity_id: record.spend_date,
          metadata: record,
        },
      ]);
    } catch {
      // ignore
    }

    // 3. Serverless-safe local cache
    const current = readSafeJsonArray<AdSpendRow>(AD_SPEND_FILE).filter(
      (r) => r.spend_date !== record.spend_date
    );
    writeSafeJsonArray(AD_SPEND_FILE, [record, ...current]);

    return NextResponse.json({ success: true, entry: record });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const r = String(session.role || '').trim().toLowerCase();
  if (r !== 'super admin' && r !== 'super_admin' && r !== 'admin') {
    return NextResponse.json({ success: false, error: 'Forbidden: admin role required.' }, { status: 403 });
  }
  const supabase = createServiceSupabase();
  try {
    const { searchParams } = new URL(req.url);
    const spendDate = searchParams.get('spend_date')?.slice(0, 10);
    if (!spendDate) {
      return NextResponse.json({ success: false, error: 'spend_date is required' }, { status: 400 });
    }

    const remaining = readSafeJsonArray<AdSpendRow>(AD_SPEND_FILE).filter(
      (r) => r.spend_date !== spendDate
    );
    writeSafeJsonArray(AD_SPEND_FILE, remaining);

    try {
      await supabase.from('ad_spend').delete().eq('spend_date', spendDate);
    } catch {
      // ignore
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'ad_spend.deleted',
          entity_type: 'ad_spend',
          entity_id: spendDate,
          metadata: { spend_date: spendDate },
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
