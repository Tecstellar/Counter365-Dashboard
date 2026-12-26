import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase, SUPABASE_URL } from '../../../../lib/supabase';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';
import { getSessionFromRequest } from '../../../../lib/session';
import { hashPassword } from '../../../../lib/passwordHash';

function getSupabase() {
  if (!SUPABASE_URL) return null;
  return createServiceSupabase();
}

const CRM_USERS_FILE = 'crm-users.json';

function readLocalUsers(): any[] {
  return readSafeJsonArray(CRM_USERS_FILE);
}

function writeLocalUsers(list: any[]) {
  writeSafeJsonArray(CRM_USERS_FILE, list);
}

function sanitizeCrmUser(u: any) {
  if (!u || typeof u !== 'object') return u;
  const { password, passwordHash, password_hash, ...safe } = u;
  return safe;
}

async function requireAdminAuth(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return {
      session: null,
      response: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }),
    };
  }
  const roleLower = String(session.role || '').trim().toLowerCase();
  if (roleLower !== 'super admin' && roleLower !== 'super_admin' && roleLower !== 'admin') {
    return {
      session: null,
      response: NextResponse.json(
        { success: false, error: 'Forbidden: admin role required to manage CRM user accounts.' },
        { status: 403 }
      ),
    };
  }
  return { session, response: null };
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (auth.response) return auth.response;

  try {
    const mergedMap = new Map<string, any>();

    // 1. Load local persistent file
    readLocalUsers().forEach((u) => {
      if (u?.email) mergedMap.set(String(u.email).toLowerCase(), u);
    });

    const supabase = getSupabase();
    if (supabase) {
      // 2. Load from Supabase `crm_user_accounts` (never select password on GET)
      try {
        const { data, error } = await supabase
          .from('crm_user_accounts')
          .select('id, name, email, crm_role, access_type, allowed_modules, created_by, created_at')
          .order('created_at', { ascending: false });

        if (!error && data) {
          data.forEach((row: any) => {
            if (row?.email) {
              const key = String(row.email).toLowerCase();
              const existing = mergedMap.get(key) || {};
              mergedMap.set(key, {
                ...existing,
                id: row.id,
                name: row.name,
                email: row.email,
                crm_role: row.crm_role || 'staff',
                access_type: row.access_type || 'full',
                allowed_modules: Array.isArray(row.allowed_modules) ? row.allowed_modules : [],
                created_by: row.created_by || 'admin',
                created_at: row.created_at,
              });
            }
          });
        }
      } catch {
        // Fallback gracefully if migration not executed yet
      }

      // 3. Inspect `audit_logs` cloud backup without ever exposing passwords
      try {
        const { data: logs, error: logsErr } = await supabase
          .from('audit_logs')
          .select('id, action, entity_id, metadata, created_at')
          .in('action', ['crm_user.created', 'crm_user.updated', 'crm_user.deleted'])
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
                crm_role: meta.crm_role || 'staff',
                access_type: meta.access_type || 'full',
                allowed_modules: Array.isArray(meta.allowed_modules) ? meta.allowed_modules : [],
                created_by: meta.created_by || 'admin',
                created_at: meta.created_at || log.created_at,
              });
            } else if (log.action === 'crm_user.updated') {
              const existing = mergedMap.get(email) || {};
              const safeMeta = sanitizeCrmUser(meta);
              mergedMap.set(email, {
                ...existing,
                ...safeMeta,
                id: safeMeta.id || existing.id || log.entity_id || log.id,
                email,
              });
            } else if (log.action === 'crm_user.deleted') {
              mergedMap.delete(email);
            }
          });
        }
      } catch {
        // ignore backup read failure
      }
    }

    const users = Array.from(mergedMap.values())
      .map(sanitizeCrmUser)
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    return NextResponse.json({ success: true, users });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (auth.response) return auth.response;

  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const crm_role = body.crm_role === 'admin' ? 'admin' : 'staff';
    const access_type = body.access_type === 'strict' ? 'strict' : 'full';
    const allowed_modules = Array.isArray(body.allowed_modules) ? body.allowed_modules : [];
    const created_by = auth.session?.email || 'admin';

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Name, valid email, and password (min 6 chars) are required.' },
        { status: 400 }
      );
    }

    const current = readLocalUsers();
    const supabase = getSupabase();
    let duplicateInDb = false;
    if (supabase) {
      try {
        const { data: existingDb } = await supabase
          .from('crm_user_accounts')
          .select('id')
          .eq('email', email)
          .limit(1);
        if (existingDb && existingDb.length > 0) duplicateInDb = true;
      } catch {
        // ignore if table missing
      }
    }

    if (duplicateInDb || current.some((u) => String(u.email || '').toLowerCase() === email)) {
      return NextResponse.json(
        { success: false, error: 'An account with this email address already exists.' },
        { status: 409 }
      );
    }

    const hashedPassword = hashPassword(password);
    const newAccount: any = {
      id: `crm-usr-${Date.now()}`,
      name,
      email,
      password: hashedPassword,
      crm_role,
      access_type,
      allowed_modules,
      created_by,
      created_at: new Date().toISOString(),
    };

    let syncedToSupabase = false;
    if (supabase) {
      // 1. Insert hashed password into Supabase `crm_user_accounts`
      try {
        const { data, error } = await supabase
          .from('crm_user_accounts')
          .insert([
            {
              name,
              email,
              password: hashedPassword,
              crm_role,
              access_type,
              allowed_modules,
              created_by,
            },
          ])
          .select('id, name, email, crm_role, access_type, allowed_modules, created_by, created_at')
          .single();

        if (!error && data?.id) {
          newAccount.id = data.id;
          newAccount.created_at = data.created_at || newAccount.created_at;
          syncedToSupabase = true;
        }
      } catch {
        // Fallback handled below
      }

      // 2. Write sanitized metadata to `audit_logs` (NEVER log password or hash)
      try {
        await supabase.from('audit_logs').insert([
          {
            action: 'crm_user.created',
            entity_type: 'crm_user_account',
            entity_id: newAccount.id,
            actor_name: auth.session?.name || auth.session?.email || 'Admin',
            metadata: sanitizeCrmUser(newAccount),
          },
        ]);
      } catch {
        // ignore if audit_logs unavailable
      }
    }

    writeLocalUsers([newAccount, ...current]);

    return NextResponse.json({
      success: true,
      user: sanitizeCrmUser(newAccount),
      syncedToSupabase,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (auth.response) return auth.response;

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const crm_role = body.crm_role === 'admin' ? 'admin' : 'staff';
    const access_type = body.access_type === 'strict' ? 'strict' : 'full';
    const allowed_modules = Array.isArray(body.allowed_modules) ? body.allowed_modules : [];
    const newPassword =
      typeof body.password === 'string' && body.password.trim().length >= 6
        ? hashPassword(body.password.trim())
        : undefined;

    if (!id && !email) {
      return NextResponse.json({ success: false, error: 'id or email is required.' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required.' }, { status: 400 });
    }

    const current = readLocalUsers();
    const existing = current.find(
      (u) => (id && u.id === id) || (email && String(u.email).toLowerCase() === email)
    );
    const updatedUser: any = {
      ...(existing || {}),
      id: id || existing?.id || `crm-usr-${Date.now()}`,
      name,
      email: email || existing?.email || '',
      password: newPassword || existing?.password,
      crm_role,
      access_type,
      allowed_modules,
      created_by: existing?.created_by || auth.session?.email || 'admin',
      created_at: existing?.created_at || new Date().toISOString(),
    };

    const supabase = getSupabase();
    if (supabase) {
      try {
        const patchPayload: any = { name, crm_role, access_type, allowed_modules };
        if (newPassword) patchPayload.password = newPassword;
        if (id) await supabase.from('crm_user_accounts').update(patchPayload).eq('id', id);
        else if (email) await supabase.from('crm_user_accounts').update(patchPayload).eq('email', email);
      } catch {
        // ignore if table unavailable
      }

      try {
        await supabase.from('audit_logs').insert([
          {
            action: 'crm_user.updated',
            entity_type: 'crm_user_account',
            entity_id: updatedUser.id,
            actor_name: auth.session?.name || auth.session?.email || 'Admin',
            metadata: sanitizeCrmUser(updatedUser),
          },
        ]);
      } catch {
        // ignore
      }
    }

    const nextList = existing
      ? current.map((u) =>
          u.id === existing.id || String(u.email).toLowerCase() === updatedUser.email
            ? updatedUser
            : u
        )
      : [updatedUser, ...current];
    writeLocalUsers(nextList);

    return NextResponse.json({ success: true, user: sanitizeCrmUser(updatedUser) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const emailParam = searchParams.get('email')?.toLowerCase();

    if (!id && !emailParam) {
      return NextResponse.json({ success: false, error: 'id or email is required' }, { status: 400 });
    }

    const current = readLocalUsers();
    const target = current.find(
      (u) => (id && u.id === id) || (emailParam && String(u.email).toLowerCase() === emailParam)
    );
    const remaining = current.filter(
      (u) => !((id && u.id === id) || (emailParam && String(u.email).toLowerCase() === emailParam))
    );
    writeLocalUsers(remaining);

    const supabase = getSupabase();
    if (supabase) {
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
              actor_name: auth.session?.name || auth.session?.email || 'Admin',
              metadata: { id, email: targetEmail },
            },
          ]);
        }
      } catch {
        // ignore
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
