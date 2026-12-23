import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';
import { hashPassword, timingSafeStringEqual, verifyPassword } from '../../../../lib/passwordHash';
import { setSessionCookie, signSessionToken } from '../../../../lib/session';
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  getClientIp,
  recordFailedLogin,
} from '../../../../lib/rateLimit';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const CRM_USERS_FILE = 'crm-users.json';

function getSupabase() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false },
  });
}

async function findCrmUserByEmail(email: string): Promise<any | null> {
  const mergedMap = new Map<string, any>();

  // 1. Local server JSON store
  readSafeJsonArray<any>(CRM_USERS_FILE).forEach((u) => {
    if (u?.email) mergedMap.set(String(u.email).toLowerCase(), u);
  });

  const supabase = getSupabase();
  if (supabase) {
    // 2. Supabase crm_user_accounts table
    try {
      const { data, error } = await supabase
        .from('crm_user_accounts')
        .select('*')
        .eq('email', email)
        .limit(1);
      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0];
        mergedMap.set(String(row.email).toLowerCase(), {
          id: row.id,
          name: row.name,
          email: String(row.email).toLowerCase(),
          password: row.password,
          crm_role: row.crm_role || 'staff',
          access_type: row.access_type || 'full',
          allowed_modules: Array.isArray(row.allowed_modules) ? row.allowed_modules : [],
          created_by: row.created_by || 'admin',
          created_at: row.created_at,
        });
      }
    } catch {
      // ignore if table unavailable
    }

    // 3. Audit logs fallback (for accounts created before table migration; never logs plaintext passwords going forward)
    if (!mergedMap.has(email)) {
      try {
        const { data: logs, error: logsErr } = await supabase
          .from('audit_logs')
          .select('*')
          .in('action', ['crm_user.created', 'crm_user.updated', 'crm_user.deleted'])
          .order('created_at', { ascending: true });

        if (!logsErr && Array.isArray(logs)) {
          logs.forEach((log: any) => {
            const meta = log.metadata || {};
            const metaEmail = String(meta.email || '').toLowerCase();
            if (metaEmail !== email) return;
            if (log.action === 'crm_user.deleted') {
              mergedMap.delete(email);
            } else if (log.action === 'crm_user.created' || log.action === 'crm_user.updated') {
              const prev = mergedMap.get(email) || {};
              mergedMap.set(email, {
                ...prev,
                ...meta,
                id: meta.id || prev.id || log.entity_id || log.id,
                email,
                password: meta.password || prev.password,
              });
            }
          });
        }
      } catch {
        // ignore
      }
    }
  }

  return mergedMap.get(email) || null;
}

async function upgradeLegacyPasswordHash(user: any, plainPassword: string): Promise<void> {
  try {
    const newHash = hashPassword(plainPassword);
    const supabase = getSupabase();
    if (supabase && user.id) {
      await supabase
        .from('crm_user_accounts')
        .update({ password: newHash })
        .eq('id', user.id);
    }
    const local = readSafeJsonArray<any>(CRM_USERS_FILE);
    const next = local.map((u) =>
      String(u?.email || '').toLowerCase() === String(user.email || '').toLowerCase()
        ? { ...u, password: newHash }
        : u
    );
    writeSafeJsonArray(CRM_USERS_FILE, next);
  } catch {
    // non-fatal upgrade attempt
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: 'Too many failed login attempts. Please try again later.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      }
    );
  }

  try {
    if (!process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET.trim().length < 16) {
      console.error('ADMIN_SESSION_SECRET is missing or too short.');
      return NextResponse.json(
        { success: false, message: 'Server authentication is not configured.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const rawUser = String(body?.username ?? body?.email ?? '');
    const password = String(body?.password ?? '');
    const cleanInputUser = rawUser.trim().toLowerCase();

    if (!cleanInputUser || !password) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { success: false, message: 'Email and password are required.' },
        { status: 400 }
      );
    }

    // 1. Check Super Admin against environment variables only (no hardcoded defaults)
    const envAdminUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
    const envAdminPass = process.env.ADMIN_PASSWORD || '';

    if (
      envAdminUser &&
      envAdminPass &&
      timingSafeStringEqual(cleanInputUser, envAdminUser) &&
      timingSafeStringEqual(password, envAdminPass)
    ) {
      clearLoginAttempts(ip);
      const user = {
        sub: 'super-admin',
        email: envAdminUser,
        role: 'Super Admin',
        name: 'Counter365 Super Admin',
        access_type: 'full' as const,
        allowed_modules: undefined,
      };
      const token = await signSessionToken(user);
      const response = NextResponse.json({
        success: true,
        user: {
          id: user.sub,
          email: user.email,
          role: user.role,
          name: user.name,
          access_type: user.access_type,
          loginAt: new Date().toISOString(),
        },
      });
      setSessionCookie(response, token);
      return response;
    }

    // 2. Check CRM user accounts server-side
    const crmUser = await findCrmUserByEmail(cleanInputUser);
    if (crmUser && crmUser.password) {
      const check = verifyPassword(password, String(crmUser.password));
      if (check.valid) {
        if (check.needsUpgrade) {
          void upgradeLegacyPasswordHash(crmUser, password);
        }
        clearLoginAttempts(ip);
        const sessionUser = {
          sub: String(crmUser.id || crmUser.email),
          email: String(crmUser.email).toLowerCase(),
          role: crmUser.crm_role === 'admin' ? 'admin' : 'staff',
          name: String(crmUser.name || crmUser.email),
          access_type: (crmUser.access_type === 'strict' ? 'strict' : 'full') as 'full' | 'strict',
          allowed_modules: Array.isArray(crmUser.allowed_modules) ? crmUser.allowed_modules : [],
        };
        const token = await signSessionToken(sessionUser);
        const response = NextResponse.json({
          success: true,
          user: {
            id: sessionUser.sub,
            email: sessionUser.email,
            role: sessionUser.role,
            name: sessionUser.name,
            access_type: sessionUser.access_type,
            allowed_modules: sessionUser.allowed_modules,
            loginAt: new Date().toISOString(),
          },
        });
        setSessionCookie(response, token);
        return response;
      }
    }

    recordFailedLogin(ip);
    return NextResponse.json(
      { success: false, message: 'Invalid email or password.' },
      { status: 401 }
    );
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { success: false, message: 'Authentication service error.' },
      { status: 500 }
    );
  }
}
