import { supabase } from '../lib/supabase';

export interface CrmUserAccount {
  id: string;
  name: string;
  email: string;
  password?: string;
  crm_role: 'admin' | 'staff';
  access_type: 'full' | 'strict';
  allowed_modules: string[];
  created_by: string;
  created_at: string;
}

const CRM_USERS_STORAGE_KEY = 'counterpro_crm_user_accounts';

export const ALL_AVAILABLE_MODULES: { id: string; label: string; group: string }[] = [
  { id: 'dashboard', label: 'Founder Dashboard', group: 'Workspace' },
  { id: 'product_analytics', label: 'Product Analytics', group: 'Workspace' },
  { id: 'daily_user_metrics', label: 'Daily User Metrics', group: 'Workspace' },
  { id: 'daily_bills', label: 'Daily Order Metrics', group: 'Workspace' },
  { id: 'revenue_trend', label: 'Revenue Trend', group: 'Workspace' },
  { id: 'spend_on_ads', label: 'Spend on Ads', group: 'Workspace' },
  { id: 'overview', label: 'Overview', group: 'Workspace' },
  { id: 'customer_tracking', label: 'Customer Tracking', group: 'Workspace' },
  { id: 'incomplete_signups', label: 'Incomplete Signups', group: 'Workspace' },
  { id: 'account_deletions', label: 'Deleted Users', group: 'Workspace' },
  { id: 'app_telemetry', label: 'Touch Heatmap (App Activity)', group: 'App Activity' },
  { id: 'diagnostic_logs', label: 'App Bugs (App Activity)', group: 'App Activity' },
  { id: 'salons_360', label: 'Shop Directory', group: 'Shop Analytics' },
  { id: 'subscription_plans', label: 'Subscription & 100 Quotas', group: 'Shop Analytics' },
  { id: 'staff_access', label: 'Staff Access Control', group: 'Shop Analytics' },
  { id: 'platform_audit', label: 'Activity Logs', group: 'Shop Analytics' },
  { id: 'user_details', label: 'User Details', group: 'Shop Analytics' },
  { id: 'purchases', label: 'Payment History', group: 'Shop Analytics' },
  { id: 'system_health', label: 'Shop Health', group: 'Shop Analytics' },
  { id: 'reports_bi', label: 'Analytics', group: 'Shop Analytics' },
  { id: 'crm_users', label: 'CRM Added Users', group: 'Workspace' },
  { id: 'test_accounts', label: 'Test Access Accounts', group: 'Workspace' },
  { id: 'support_messages', label: 'Support & Tickets', group: 'Engagement' },
  { id: 'broadcasts', label: 'Broadcasts', group: 'Engagement' },
  { id: 'promo_popups', label: 'Promo Popups', group: 'Engagement' },
  { id: 'scheduled_pushes', label: 'Scheduled Pushes', group: 'Engagement' },
  { id: 'push_notifications', label: 'Push Notifications', group: 'Engagement' },
];

export const SUPER_ADMIN_ACCOUNT: CrmUserAccount = {
  id: 'c707e078-28af-4bf3-bd7f-2ea5be24c958',
  name: 'Tecstellar Super Admin',
  email: 'info@tecstellar.com',
  password: 'tecstellar@123',
  crm_role: 'admin',
  access_type: 'full',
  allowed_modules: ALL_AVAILABLE_MODULES.map((m) => m.id),
  created_by: 'System',
  created_at: '2026-10-17T00:00:00.000Z',
};

const RANDOM_EMPLOYEE_NAMES = ['kesavan', 'jagadeswari', 'kamalesh'];

function getLocalCrmUserAccounts(): CrmUserAccount[] {
  if (typeof window === 'undefined') return [SUPER_ADMIN_ACCOUNT];
  try {
    const raw = localStorage.getItem(CRM_USERS_STORAGE_KEY);
    const parsed: CrmUserAccount[] = raw ? JSON.parse(raw) : [];

    const filtered = parsed.filter(
      (u) =>
        !RANDOM_EMPLOYEE_NAMES.includes((u.name || '').trim().toLowerCase()) &&
        !RANDOM_EMPLOYEE_NAMES.includes((u.email || '').trim().toLowerCase().split('@')[0])
    );

    if (!filtered.some((u) => (u?.email || '').toLowerCase() === 'info@tecstellar.com')) {
      filtered.unshift(SUPER_ADMIN_ACCOUNT);
    }

    return filtered;
  } catch {
    return [SUPER_ADMIN_ACCOUNT];
  }
}

function saveLocalCrmUserAccounts(users: CrmUserAccount[]) {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = users.filter(
      (u) =>
        !RANDOM_EMPLOYEE_NAMES.includes((u.name || '').trim().toLowerCase()) &&
        !RANDOM_EMPLOYEE_NAMES.includes((u.email || '').trim().toLowerCase().split('@')[0])
    );
    localStorage.setItem(CRM_USERS_STORAGE_KEY, JSON.stringify(cleaned));
  } catch (e) {
    console.error('Failed to save CRM user accounts locally:', e);
  }
}

export async function fetchCrmUserAccounts(): Promise<CrmUserAccount[]> {
  // 1. Primary fetch via server API (merges Supabase `crm_user_accounts` + `audit_logs` + server JSON)
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/crm-users', { cache: 'no-store' });
      if (res.ok) {
        const payload = await res.json();
        if (payload?.success && Array.isArray(payload.users)) {
          const mergedMap = new Map<string, CrmUserAccount>();
          mergedMap.set(SUPER_ADMIN_ACCOUNT.email.toLowerCase(), SUPER_ADMIN_ACCOUNT);
          payload.users.forEach((u: CrmUserAccount) => {
            if (u?.email) mergedMap.set(u.email.toLowerCase(), u);
          });
          const merged = Array.from(mergedMap.values());
          saveLocalCrmUserAccounts(merged);
          return merged;
        }
      }
    }
  } catch {
    // fallback to direct supabase query
  }

  const localItems = getLocalCrmUserAccounts();
  const mergedMap = new Map<string, CrmUserAccount>();
  localItems.forEach((u) => {
    if (u?.email) mergedMap.set(u.email.toLowerCase(), u);
  });

  // 2. Direct Supabase `crm_user_accounts` query as additional sync check
  try {
    const { data, error } = await supabase
      .from('crm_user_accounts')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data && data.length > 0) {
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
  } catch (err) {
    console.warn('Could not query crm_user_accounts from DB:', err);
  }

  const merged = Array.from(mergedMap.values());
  saveLocalCrmUserAccounts(merged);
  return merged;
}

export async function createCrmUserAccount(
  account: Omit<CrmUserAccount, 'id' | 'created_at'>
): Promise<{ success: boolean; user?: CrmUserAccount; error?: string }> {
  const emailClean = (account.email || '').trim().toLowerCase();
  const newId = `crm-usr-${Date.now()}`;
  const now = new Date().toISOString();

  const newAccount: CrmUserAccount = {
    ...account,
    id: newId,
    email: emailClean,
    created_at: now,
  };

  const current = await fetchCrmUserAccounts();
  if (current.some((u) => (u?.email || '').toLowerCase() === emailClean)) {
    return { success: false, error: 'An account with this email address already exists.' };
  }

  // 1. Save via server API (writes to Supabase `crm_user_accounts` + `audit_logs` + server JSON)
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/crm-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(account),
      });
      const payload = await res.json();
      if (res.ok && payload?.success && payload.user) {
        saveLocalCrmUserAccounts([payload.user, ...current]);
        window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
        return { success: true, user: payload.user };
      }
      if (res.status === 409) {
        return { success: false, error: payload?.error || 'An account with this email address already exists.' };
      }
    }
  } catch (err) {
    console.warn('API /api/admin/crm-users POST fallback:', err);
  }

  // 2. Direct fallback to Supabase + local storage
  try {
    const { data, error } = await supabase
      .from('crm_user_accounts')
      .insert([
        {
          name: newAccount.name,
          email: newAccount.email,
          password: newAccount.password,
          crm_role: newAccount.crm_role,
          access_type: newAccount.access_type,
          allowed_modules: newAccount.allowed_modules,
          created_by: newAccount.created_by,
        },
      ])
      .select()
      .single();

    if (!error && data?.id) {
      newAccount.id = data.id;
    }
  } catch (err: any) {
    console.warn('Database write to crm_user_accounts fallback:', err.message);
  }

  saveLocalCrmUserAccounts([newAccount, ...current]);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
  }

  return { success: true, user: newAccount };
}

export async function updateCrmUserAccount(
  account: Pick<CrmUserAccount, 'id' | 'email' | 'name' | 'crm_role' | 'access_type' | 'allowed_modules'> & {
    password?: string;
  }
): Promise<{ success: boolean; user?: CrmUserAccount; error?: string }> {
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/crm-users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(account),
      });
      const payload = await res.json();
      if (res.ok && payload?.success && payload.user) {
        const current = getLocalCrmUserAccounts();
        const next = current.map((u) => (u.id === account.id || u.email.toLowerCase() === account.email.toLowerCase() ? payload.user : u));
        saveLocalCrmUserAccounts(next);
        window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
        return { success: true, user: payload.user };
      }
      return { success: false, error: payload?.error || 'Failed to update user account.' };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update user account.' };
  }
  return { success: false, error: 'Unsupported environment.' };
}

export async function deleteCrmUserAccount(id: string): Promise<boolean> {
  const current = getLocalCrmUserAccounts();
  const target = current.find((u) => u.id === id);
  const updated = current.filter((u) => u.id !== id);
  saveLocalCrmUserAccounts(updated);

  try {
    if (typeof window !== 'undefined') {
      const qs = target?.email
        ? `id=${encodeURIComponent(id)}&email=${encodeURIComponent(target.email)}`
        : `id=${encodeURIComponent(id)}`;
      await fetch(`/api/admin/crm-users?${qs}`, { method: 'DELETE' });
    }
  } catch (err) {
    console.warn('Could not delete from API:', err);
  }

  try {
    await supabase.from('crm_user_accounts').delete().eq('id', id);
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
  }

  return true;
}
