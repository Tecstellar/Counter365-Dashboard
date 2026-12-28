import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, SessionPayload } from '../../../../../lib/session';
import { SUPABASE_URL } from '../../../../../lib/supabase';

export const dynamic = 'force-dynamic';

// Backend-only / credential tables that must NEVER be queried through the generic client proxy
const BLOCKED_TABLES = new Set([
  'crm_user_accounts',
  'platform_admins',
  'payment_orders',
  'processed_payu_transactions',
  'server_otp_challenges',
  'server_otp_rate_limits',
  'otp_sessions',
  'api_keys',
]);

// Admin allowlist per table (Super Admin / admin role)
const ADMIN_READ_ONLY_TABLES = new Set([
  'profiles',
  'bills',
  'bill_items',
  'payments',
  'customers',
  'vendors',
  'menu_items',
  'menu_categories',
  'expenses',
  'pending_payments',
  'account_deletions',
  'broadcast_interactions',
  'in_app_popup_dismissals',
  'device_push_tokens',
  'app_version_control',
  'admin_bill_items_summary',
  'admin_shop_order_summary',
]);

const ADMIN_READ_WRITE_TABLES: Record<string, Set<string>> = {
  shops: new Set(['GET', 'HEAD', 'POST', 'PATCH']),
  shop_members: new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']),
  subscriptions: new Set(['GET', 'HEAD', 'POST', 'PATCH']),
  audit_logs: new Set(['GET', 'HEAD', 'POST']),
  support_messages: new Set(['GET', 'HEAD', 'POST', 'PATCH']),
  admin_responses: new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']),
  ad_spend: new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']),
  app_broadcasts: new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']),
  test_accounts: new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']),
};

const ADMIN_ALLOWED_RPCS = new Set(['get_admin_dashboard_totals']);

// Staff allowlist (non-admin CRM users): read-only analytics + limited CRM workflow writes
const STAFF_READ_TABLES = new Set([
  'shops',
  'profiles',
  'shop_members',
  'bills',
  'bill_items',
  'payments',
  'customers',
  'vendors',
  'menu_items',
  'menu_categories',
  'expenses',
  'pending_payments',
  'subscriptions',
  'account_deletions',
  'support_messages',
  'admin_responses',
  'ad_spend',
  'test_accounts',
  'audit_logs',
  'app_broadcasts',
  'device_push_tokens',
  'app_version_control',
  'admin_bill_items_summary',
  'admin_shop_order_summary',
]);

const STAFF_WRITE_TABLES: Record<string, Set<string>> = {
  admin_responses: new Set(['POST', 'PATCH']),
  ad_spend: new Set(['POST', 'PATCH']),
  support_messages: new Set(['POST', 'PATCH']),
  audit_logs: new Set(['POST']),
};

// Module gates enforced when session.access_type === 'strict'
const TABLE_REQUIRED_MODULES: Record<string, string[]> = {
  ad_spend: ['spend_on_ads', 'dashboard', 'revenue_trend'],
  admin_responses: ['customer_tracking', 'overview', 'salons_360'],
  support_messages: ['support_messages'],
  test_accounts: ['test_accounts'],
  app_broadcasts: ['broadcasts', 'scheduled_pushes', 'push_notifications'],
  subscriptions: ['subscription_plans', 'purchases', 'salons_360', 'overview', 'dashboard', 'reports_bi'],
  account_deletions: ['account_deletions', 'overview', 'dashboard', 'reports_bi'],
  bills: ['daily_bills', 'dashboard', 'overview', 'revenue_trend', 'reports_bi', 'salons_360', 'user_details', 'purchases'],
  bill_items: ['daily_bills', 'dashboard', 'overview', 'reports_bi', 'product_analytics', 'salons_360'],
  payments: ['purchases', 'dashboard', 'overview', 'revenue_trend', 'reports_bi', 'salons_360'],
};

function isAdminSession(session: SessionPayload): boolean {
  const r = String(session.role || '').trim().toLowerCase();
  return r === 'super admin' || r === 'super_admin' || r === 'admin';
}

function staffHasModuleAccess(session: SessionPayload, table: string): boolean {
  if (session.access_type !== 'strict') return true;
  const mods = Array.isArray(session.allowed_modules) ? session.allowed_modules : [];
  if (mods.length === 0) return false;

  const required = TABLE_REQUIRED_MODULES[table];
  if (!required) {
    // Core directory/telemetry tables require at least one workspace/analytics module
    return mods.length > 0;
  }
  return required.some((m) => mods.includes(m));
}

function isAuthorizedProxyRequest(
  session: SessionPayload,
  method: string,
  subpath: string
): { allowed: boolean; reason?: string } {
  const admin = isAdminSession(session);
  const cleanSubpath = subpath.split('?')[0].replace(/\/+$/, '');

  // Block storage access completely for non-admins and block storage writes/deletes for everyone via proxy
  if (cleanSubpath.startsWith('storage/v1')) {
    if (!admin) {
      return { allowed: false, reason: 'Storage access via proxy is restricted to admins.' };
    }
    if (!['GET', 'HEAD'].includes(method)) {
      return { allowed: false, reason: 'Storage writes/deletes are not permitted via proxy.' };
    }
    return { allowed: true };
  }

  if (!cleanSubpath.startsWith('rest/v1/')) {
    return { allowed: false, reason: 'Unsupported proxy path.' };
  }

  const restResource = cleanSubpath.slice('rest/v1/'.length);
  if (!restResource || restResource.includes('/')) {
    // Handle RPC paths: rest/v1/rpc/<fn>
    if (restResource.startsWith('rpc/')) {
      const rpcName = restResource.slice('rpc/'.length).trim().toLowerCase();
      if (!admin) {
        return { allowed: false, reason: 'RPC calls via proxy are restricted to admins.' };
      }
      if (!ADMIN_ALLOWED_RPCS.has(rpcName) || method !== 'POST') {
        return { allowed: false, reason: `RPC "${rpcName}" is not allowed via proxy.` };
      }
      return { allowed: true };
    }
    return { allowed: false, reason: 'Invalid REST resource path.' };
  }

  const table = restResource.trim().toLowerCase();
  if (BLOCKED_TABLES.has(table)) {
    return { allowed: false, reason: `Access to "${table}" is forbidden via proxy.` };
  }

  if (admin) {
    if (ADMIN_READ_ONLY_TABLES.has(table)) {
      if (method === 'GET' || method === 'HEAD') return { allowed: true };
      return { allowed: false, reason: `Table "${table}" is read-only via proxy.` };
    }
    const allowedMethods = ADMIN_READ_WRITE_TABLES[table];
    if (allowedMethods && allowedMethods.has(method)) {
      return { allowed: true };
    }
    return { allowed: false, reason: `Operation ${method} on "${table}" is not allowlisted.` };
  }

  // Non-admin CRM staff rules
  if (!staffHasModuleAccess(session, table)) {
    return { allowed: false, reason: `Module access denied for "${table}".` };
  }

  if (method === 'GET' || method === 'HEAD') {
    if (STAFF_READ_TABLES.has(table)) return { allowed: true };
    return { allowed: false, reason: `Read access to "${table}" is not allowed for staff.` };
  }

  const staffWriteMethods = STAFF_WRITE_TABLES[table];
  if (staffWriteMethods && staffWriteMethods.has(method)) {
    return { allowed: true };
  }

  return { allowed: false, reason: `Staff ${method} on "${table}" is forbidden.` };
}

async function handleProxy(
  req: NextRequest,
  context: { params: { path?: string[] } }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!serviceRoleKey) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.' },
      { status: 500 }
    );
  }

  const segments = context.params?.path || [];
  const subpath = segments.join('/');
  if (!subpath || subpath.includes('..')) {
    return NextResponse.json({ success: false, error: 'Invalid proxy path' }, { status: 400 });
  }

  const method = req.method.toUpperCase();
  const authz = isAuthorizedProxyRequest(session, method, subpath);
  if (!authz.allowed) {
    return NextResponse.json(
      { success: false, error: authz.reason || 'Forbidden' },
      { status: 403 }
    );
  }

  const targetUrl = `${SUPABASE_URL}/${subpath}${req.nextUrl.search}`;
  const forwardHeaders = new Headers();
  forwardHeaders.set('apikey', serviceRoleKey);
  forwardHeaders.set('Authorization', `Bearer ${serviceRoleKey}`);

  const passthroughHeaders = [
    'accept',
    'content-type',
    'prefer',
    'range',
    'range-unit',
    'accept-profile',
    'content-profile',
    'x-client-info',
  ];
  for (const h of passthroughHeaders) {
    const val = req.headers.get(h);
    if (val) forwardHeaders.set(h, val);
  }

  const hasBody = !['GET', 'HEAD'].includes(method);
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  const upstreamRes = await fetch(targetUrl, {
    method: req.method,
    headers: forwardHeaders,
    body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    cache: 'no-store',
  });

  const resHeaders = new Headers();
  const contentType = upstreamRes.headers.get('content-type');
  if (contentType) resHeaders.set('Content-Type', contentType);
  const contentRange = upstreamRes.headers.get('content-range');
  if (contentRange) resHeaders.set('Content-Range', contentRange);

  const resBuf = await upstreamRes.arrayBuffer();
  return new NextResponse(resBuf, {
    status: upstreamRes.status,
    headers: resHeaders,
  });
}

export async function GET(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function POST(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function PUT(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function PATCH(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function DELETE(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}
