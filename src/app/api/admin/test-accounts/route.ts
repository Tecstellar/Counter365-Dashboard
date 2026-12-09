import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_CkIw1TkmOb9qbIVd8Lb0RA_8FCAHfli';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});

const DATA_DIR = path.join(process.cwd(), 'data');
const TEST_ACCOUNTS_FILE = path.join(DATA_DIR, 'test-accounts.json');

export interface TestAccountRecord {
  shop_id: string;
  shop_name?: string;
  phone?: string;
  reason?: string;
  marked_by?: string;
  created_at: string;
}

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(TEST_ACCOUNTS_FILE)) {
    fs.writeFileSync(TEST_ACCOUNTS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function readLocalTestAccounts(): TestAccountRecord[] {
  ensureFile();
  try {
    const raw = fs.readFileSync(TEST_ACCOUNTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalTestAccounts(list: TestAccountRecord[]) {
  ensureFile();
  try {
    fs.writeFileSync(TEST_ACCOUNTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not write test-accounts.json:', err);
  }
}

export async function GET() {
  try {
    const map = new Map<string, TestAccountRecord>();

    // 1. Local file
    readLocalTestAccounts().forEach((item) => {
      if (item?.shop_id) map.set(item.shop_id, item);
    });

    // 2. Supabase `test_accounts` table
    try {
      const { data, error } = await supabase
        .from('test_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        data.forEach((row: any) => {
          if (row?.shop_id) {
            map.set(row.shop_id, {
              shop_id: row.shop_id,
              shop_name: row.shop_name || '',
              phone: row.phone || '',
              reason: row.reason || 'Test account',
              marked_by: row.marked_by || 'Super Admin',
              created_at: row.created_at,
            });
          }
        });
      }
    } catch {
      // Fallback if table not created yet
    }

    // 3. Audit logs cloud backup
    try {
      const { data: logs, error: logErr } = await supabase
        .from('audit_logs')
        .select('*')
        .in('action', ['test_account.added', 'test_account.removed'])
        .order('created_at', { ascending: true });

      if (!logErr && logs) {
        logs.forEach((log: any) => {
          const shopId = log.shop_id || log.entity_id || log.metadata?.shop_id;
          if (!shopId) return;
          if (log.action === 'test_account.added') {
            map.set(shopId, {
              shop_id: shopId,
              shop_name: log.metadata?.shop_name || '',
              phone: log.metadata?.phone || '',
              reason: log.metadata?.reason || 'Test account',
              marked_by: log.metadata?.marked_by || 'Super Admin',
              created_at: log.created_at,
            });
          } else if (log.action === 'test_account.removed') {
            map.delete(shopId);
          }
        });
      }
    } catch {
      // ignore
    }

    const list = Array.from(map.values());
    writeLocalTestAccounts(list);
    return NextResponse.json({ success: true, testAccounts: list });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const shop_id = String(body.shop_id || '').trim();
    const shop_name = String(body.shop_name || '').trim();
    const phone = String(body.phone || '').trim();
    const reason = String(body.reason || 'Internal Counter365 test account').trim();
    const marked_by = String(body.marked_by || 'Super Admin').trim();

    if (!shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }

    const record: TestAccountRecord = {
      shop_id,
      shop_name,
      phone,
      reason,
      marked_by,
      created_at: new Date().toISOString(),
    };

    const current = readLocalTestAccounts().filter((r) => r.shop_id !== shop_id);
    writeLocalTestAccounts([record, ...current]);

    try {
      await supabase
        .from('test_accounts')
        .upsert([{ shop_id, shop_name, phone, reason, marked_by }], { onConflict: 'shop_id' });
    } catch {
      // ignore if table not created yet
    }

    try {
      await supabase.from('shops').update({ is_test_account: true }).eq('id', shop_id);
    } catch {
      // ignore if column doesn't exist
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          shop_id,
          action: 'test_account.added',
          entity_type: 'shop',
          entity_id: shop_id,
          metadata: record,
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true, record });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const shop_id = searchParams.get('shop_id');
    if (!shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }

    const remaining = readLocalTestAccounts().filter((r) => r.shop_id !== shop_id);
    writeLocalTestAccounts(remaining);

    try {
      await supabase.from('test_accounts').delete().eq('shop_id', shop_id);
    } catch {
      // ignore
    }

    try {
      await supabase.from('shops').update({ is_test_account: false }).eq('id', shop_id);
    } catch {
      // ignore
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          shop_id,
          action: 'test_account.removed',
          entity_type: 'shop',
          entity_id: shop_id,
          metadata: { shop_id },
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
