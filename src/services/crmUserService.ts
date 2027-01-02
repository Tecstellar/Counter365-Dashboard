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

export const ALL_AVAILABLE_MODULES: { id: string; label: string; group: string }[] = [
  { id: 'dashboard', label: 'Founder Dashboard', group: 'Workspace' },
  { id: 'product_analytics', label: 'Product Analytics', group: 'Workspace' },
  { id: 'ga_analytics', label: 'GA Analytics', group: 'Workspace' },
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
  { id: 'scheduled_pushes', label: 'Scheduled Pushes', group: 'Engagement' },
  { id: 'push_notifications', label: 'Push Notifications', group: 'Engagement' },
];

export async function fetchCrmUserAccounts(): Promise<CrmUserAccount[]> {
  if (typeof window === 'undefined') return [];
  try {
    const res = await fetch('/api/admin/crm-users', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return [];
    const payload = await res.json();
    if (payload?.success && Array.isArray(payload.users)) {
      return payload.users as CrmUserAccount[];
    }
    return [];
  } catch {
    return [];
  }
}

export async function createCrmUserAccount(
  account: Omit<CrmUserAccount, 'id' | 'created_at'>
): Promise<{ success: boolean; user?: CrmUserAccount; error?: string }> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'Unsupported environment.' };
  }
  try {
    const res = await fetch('/api/admin/crm-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(account),
    });
    const payload = await res.json();
    if (res.ok && payload?.success && payload.user) {
      window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
      return { success: true, user: payload.user };
    }
    return { success: false, error: payload?.error || 'Failed to create user account.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to create user account.' };
  }
}

export async function updateCrmUserAccount(
  account: Pick<CrmUserAccount, 'id' | 'email' | 'name' | 'crm_role' | 'access_type' | 'allowed_modules'> & {
    password?: string;
  }
): Promise<{ success: boolean; user?: CrmUserAccount; error?: string }> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'Unsupported environment.' };
  }
  try {
    const res = await fetch('/api/admin/crm-users', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(account),
    });
    const payload = await res.json();
    if (res.ok && payload?.success && payload.user) {
      window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
      return { success: true, user: payload.user };
    }
    return { success: false, error: payload?.error || 'Failed to update user account.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update user account.' };
  }
}

export async function deleteCrmUserAccount(id: string, email?: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const qs = email
      ? `id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`
      : `id=${encodeURIComponent(id)}`;
    const res = await fetch(`/api/admin/crm-users?${qs}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.ok) {
      window.dispatchEvent(new CustomEvent('counterpro_crm_users_updated'));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
