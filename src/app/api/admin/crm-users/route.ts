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
const CRM_USERS_FILE = path.join(DATA_DIR, 'crm-users.json');

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CRM_USERS_FILE)) {
    fs.writeFileSync(CRM_USERS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function readLocalUsers(): any[] {
  ensureFile();
  try {
    const raw = fs.readFileSync(CRM_USERS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(list: any[]) {
  ensureFile();
  try {
    fs.writeFileSync(CRM_USERS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not write crm-users.json:', err);
  }
}

export async function GET() {
  try {
    const mergedMap = new Map<string, any>();

    // 1. Load local persistent file
    readLocalUsers().forEach((u) => {
      if (u?.email) mergedMap.set(String(u.email).toLowerCase(), u);
    });

    // 2. Load from Supabase `crm_user_accounts` if available
    try {
      const { data, error } = await supabase
        .from('crm_user_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        data.forEach((row: any) => {
          if (row?.email) {
            mergedMap.set(String(row.email).toLowerCase(), {
              id: row.id,
              name: row.name,
              email: row.email,
              password: row.password,
              crm_role: row.crm_role || 'staff',
              access_type: row.access_type || 'full',
              allowed_modules: Array.isArray(row.allowed_modules) ? row.allowed_modules : [],
              created_by: row.created_by || 'info@tecstellar.com',
              created_at: row.created_at,
            });
          }
        });
      }
    } catch {
      // Fallback gracefully if migration not executed yet
    }

    // 3. Also inspect `audit_logs` cloud backup for `crm_user.created` / `crm_user.deleted`
    try {
      const { data: logs, error: logsErr } = await supabase
        .from('audit_logs')
        .select('*')
        .in('action', ['crm_user.created', 'crm_user.deleted'])
        .order('created_at', { ascending: true });

      if (!logsErr && logs) {
        logs.forEach((log: any) => {
          const meta = log.metadata || {};
          const email = String(meta.email || '').toLowerCase();
          if (!email) return;
          if (log.action === 'crm_user.created' && !mergedMap.has(email)) {
            mergedMap.set(email, {
              id: meta.id || log.entity_id || log.id,
              name: meta.name,
              email,
              password: meta.password,
              crm_role: meta.crm_role || 'staff',
              access_type: meta.access_type || 'full',
              allowed_modules: Array.isArray(meta.allowed_modules) ? meta.allowed_modules : [],
              created_by: meta.created_by || 'info@tecstellar.com',
              created_at: meta.created_at || log.created_at,
            });
          } else if (log.action === 'crm_user.deleted') {
            mergedMap.delete(email);
          }
        });
      }
    } catch {
      // ignore backup read failure
    }

    const users = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
    writeLocalUsers(users);

    return NextResponse.json({ success: true, users });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const crm_role = body.crm_role === 'admin' ? 'admin' : 'staff';
    const access_type = body.access_type === 'strict' ? 'strict' : 'full';
    const allowed_modules = Array.isArray(body.allowed_modules) ? body.allowed_modules : [];
    const created_by = String(body.created_by || 'info@tecstellar.com');

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Name, valid email, and password (min 6 chars) are required.' },
        { status: 400 }
      );
    }

    const current = readLocalUsers();
    if (current.some((u) => String(u.email || '').toLowerCase() === email)) {
      return NextResponse.json(
        { success: false, error: 'An account with this email address already exists.' },
        { status: 409 }
      );
    }

    const newAccount: any = {
      id: `crm-usr-${Date.now()}`,
      name,
      email,
      password,
      crm_role,
      access_type,
      allowed_modules,
      created_by,
      created_at: new Date().toISOString(),
    };

    let syncedToSupabase = false;

    // 1. Insert into Supabase `crm_user_accounts`
    try {
      const { data, error } = await supabase
        .from('crm_user_accounts')
        .insert([
          {
            name,
            email,
            password,
            crm_role,
            access_type,
            allowed_modules,
            created_by,
          },
        ])
        .select('*')
        .single();

      if (!error && data?.id) {
        newAccount.id = data.id;
        newAccount.created_at = data.created_at || newAccount.created_at;
        syncedToSupabase = true;
      }
    } catch {
      // Fallback handled below
    }

    // 2. Write cloud backup in `audit_logs` so logins also work if `crm_user_accounts` migration isn't applied yet
    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'crm_user.created',
          entity_type: 'crm_user_account',
          entity_id: newAccount.id,
          metadata: newAccount,
        },
      ]);
    } catch {
      // ignore if audit_logs unavailable
    }

    writeLocalUsers([newAccount, ...current]);

    return NextResponse.json({ success: true, user: newAccount, syncedToSupabase });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const emailParam = searchParams.get('email')?.toLowerCase();

    if (!id && !emailParam) {
      return NextResponse.json({ success: false, error: 'id or email is required' }, { status: 400 });
    }

    const current = readLocalUsers();
    const target = current.find((u) => (id && u.id === id) || (emailParam && String(u.email).toLowerCase() === emailParam));
    const remaining = current.filter(
      (u) => !((id && u.id === id) || (emailParam && String(u.email).toLowerCase() === emailParam))
    );
    writeLocalUsers(remaining);

    try {
      if (id) await supabase.from('crm_user_accounts').delete().eq('id', id);
      if (emailParam) await supabase.from('crm_user_accounts').delete().eq('email', emailParam);
    } catch {
      // ignore
    }

    try {
      const targetEmail = emailParam || target?.email;
      if (targetEmail) {
        await supabase.from('audit_logs').insert([
          {
            action: 'crm_user.deleted',
            entity_type: 'crm_user_account',
            entity_id: id || targetEmail,
            metadata: { id, email: targetEmail },
          },
        ]);
      }
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
