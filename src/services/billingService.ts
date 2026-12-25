import { supabase, fetchAllPaged } from './supabase';
import { isExcludedDemoShopName } from './shopsService';
import { Bill, Payment, Expense } from '../types/database';

export async function fetchBills(): Promise<{ data: Bill[]; error: string | null }> {
  try {
    const { data, error } = await fetchAllPaged<any>('bills', {
      select: '*, shop:shops(id, name, city, phone)',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    });

    if (error) throw error;

    const normalizedBills: Bill[] = (data || [])
      .filter((b: any) => !isExcludedDemoShopName(b.shop?.name))
      .map((b: any) => {
      const tot = Number(b.total_amount || 0);
      const sub = Number(b.subtotal || 0);
      const pend = Number(b.pending_amount || 0);
      const tax = Number(b.gst_amount || b.tax_amount || 0);
      const disc = Number(b.discount_amount || 0);

      return {
        id: b.id,
        shop_id: b.shop_id,
        bill_number: b.bill_number,
        invoice_number: b.bill_number || `INV-${b.id.slice(0, 6)}`,
        customer_id: b.customer_id,
        customer_name: b.customer_name,
        customer_phone: b.customer_phone,
        status: b.is_deleted ? 'deleted' : (b.is_cancelled ? 'cancelled' : (b.status || 'completed')),
        is_cancelled: Boolean(b.is_cancelled),
        is_deleted: Boolean(b.is_deleted),
        created_by_name: b.created_by_name,
        created_by_role: b.created_by_role,
        subtotal: sub,
        subtotal_minor: Math.round(sub * 100),
        tax_minor: Math.round(tax * 100),
        discount_minor: Math.round(disc * 100),
        total_amount: tot,
        total_minor: Math.round(tot * 100),
        paid_amount: Number(b.paid_amount || 0),
        pending_amount: pend,
        due_amount_minor: Math.round(pend * 100),
        payment_mode: b.payment_mode || 'CASH',
        notes: b.notes,
        issued_at: b.completed_at || b.created_at,
        created_at: b.created_at,
        updated_at: b.updated_at,
        shop: b.shop,
        customer: b.customer_name ? {
          id: b.customer_id || b.id,
          shop_id: b.shop_id,
          name: b.customer_name,
          phone: b.customer_phone || '',
          created_at: b.created_at,
        } : undefined,
      };
    });

    return { data: normalizedBills, error: null };
  } catch (err: any) {
    console.error('Error fetching bills:', err);
    return { data: [], error: err.message || 'Unable to load bills' };
  }
}

export async function fetchPayments(): Promise<{ data: Payment[]; error: string | null }> {
  try {
    const { data, error } = await fetchAllPaged<any>('payments', {
      select: '*, shop:shops(id, name, city)',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    });

    if (error) throw error;

    const normalizedPayments: Payment[] = (data || [])
      .filter((p: any) => !isExcludedDemoShopName(p.shop?.name))
      .map((p: any) => {
      const amt = Number(p.amount || 0);
      return {
        id: p.id,
        shop_id: p.shop_id,
        bill_id: p.bill_id,
        payment_method: p.payment_method || p.payment_mode || 'CASH',
        method: (p.payment_method || p.payment_mode || 'CASH').toUpperCase(),
        amount: amt,
        amount_minor: Math.round(amt * 100),
        status: p.status || 'successful',
        reference: p.reference_number || null,
        paid_at: p.paid_at || p.recorded_at || p.created_at,
        created_at: p.created_at,
        shop: p.shop,
      };
    });

    return { data: normalizedPayments, error: null };
  } catch (err: any) {
    console.error('Error fetching payments:', err);
    return { data: [], error: err.message || 'Unable to load payment records' };
  }
}

export async function fetchExpenses(): Promise<{ data: Expense[]; error: string | null }> {
  try {
    const { data, error } = await fetchAllPaged<any>('expenses', {
      orderBy: 'expense_date',
      ascending: false,
      secondaryOrderBy: 'id',
    });

    if (error) throw error;

    const normalizedExpenses: Expense[] = (data || []).map((e: any) => ({
      ...e,
      amount_minor: Math.round(Number(e.amount || 0) * 100),
      note: e.description || '',
    }));

    return { data: normalizedExpenses, error: null };
  } catch (err: any) {
    console.error('Error fetching expenses:', err);
    return { data: [], error: err.message || 'Unable to load expenses' };
  }
}

export async function fetchSubscriptions(): Promise<{ data: any[]; error: string | null }> {
  try {
    const { data, error } = await fetchAllPaged<any>('subscriptions', {
      select: '*, shop:shops(id, name, city, created_at)',
      orderBy: 'updated_at',
      ascending: false,
      secondaryOrderBy: 'id',
    });

    const dbSubs: any[] = (data || [])
      .filter((s: any) => !isExcludedDemoShopName(s.shop?.name))
      .map((s: any) => {
        const amtRupees = Number(s.amount || 0);
        const isPaid = String(s.plan || '').toLowerCase() !== 'free' && amtRupees > 0;
        return {
          ...s,
          amount: amtRupees,
          amount_minor: typeof s.amount_minor === 'number' ? s.amount_minor : Math.round(amtRupees * 100),
          plan_name:
            s.plan_name ||
            (isPaid ? `${s.interval || 'Pro'} Plan` : 'Free Plan (100 Quota)'),
          subscription_start_date: s.subscription_start_at || s.current_period_start || s.created_at,
          subscription_end_date: s.subscription_end_at || s.current_period_end,
          payment_type: s.payment_method || 'MANUAL',
        };
      });

    // Only overlay localStorage cache if it is strictly newer than the live Supabase row
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem('counterpro_manual_subscriptions_registry');
        if (raw) {
          const manualMap: Record<string, any> = JSON.parse(raw);
          Object.values(manualMap).forEach((mSub: any) => {
            if (!mSub?.shop_id) return;
            const idx = dbSubs.findIndex((s) => s.shop_id === mSub.shop_id);
            if (idx >= 0) {
              const dbTs = new Date(dbSubs[idx].updated_at || dbSubs[idx].created_at || 0).getTime();
              const localTs = new Date(mSub.updated_at || mSub.created_at || 0).getTime();
              if (localTs > dbTs) {
                dbSubs[idx] = { ...dbSubs[idx], ...mSub };
              }
            }
          });
        }
      }
    } catch (e) {
      console.warn('Error reading manual subscriptions registry:', e);
    }

    return { data: dbSubs, error: null };
  } catch (err: any) {
    console.error('Error fetching subscriptions:', err);
    return { data: [], error: err.message || 'Unable to load subscriptions' };
  }
}

export function subscribeToSubscriptions(callback: () => void) {
  const handleCustomUpdate = () => {
    callback();
  };
  let intervalId: ReturnType<typeof setInterval> | null = null;
  if (typeof window !== 'undefined') {
    window.addEventListener('counterpro_subscription_updated', handleCustomUpdate);
    // Poll via authenticated admin proxy (Realtime WebSockets do not traverse the proxy)
    intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        callback();
      }
    }, 30000);
  }

  return () => {
    if (intervalId) clearInterval(intervalId);
    if (typeof window !== 'undefined') {
      window.removeEventListener('counterpro_subscription_updated', handleCustomUpdate);
    }
  };
}

export async function saveManualSubscription(subscription: {
  shop_id: string;
  plan_id: string;
  plan_name?: string;
  duration_months?: number;
  status: string;
  subscription_start_date: string;
  subscription_end_date: string;
  amount?: number;
  amount_minor?: number;
  base_amount?: number;
  currency?: string;
  cashfree_order_id?: string;
  discount_type?: string;
  discount_value?: number;
  discount_amount?: number;
  payment_type?: string;
  payment_status?: string;
  payment_reference?: string;
  is_launch_offer?: boolean;
  note?: string;
  updated_by?: string;
}): Promise<{ success: boolean; data?: any; eligibility?: any; error: string | null }> {
  try {
    const amountRupees =
      typeof subscription.amount === 'number' && !isNaN(subscription.amount)
        ? subscription.amount
        : typeof subscription.amount_minor === 'number' && !isNaN(subscription.amount_minor)
        ? Math.round(subscription.amount_minor / 100)
        : 0;

    const res = await fetch('/api/admin/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...subscription,
        amount: amountRupees,
        amount_minor: Math.round(amountRupees * 100),
      }),
    });

    const json = await res.json();
    if (!res.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || `Failed to persist subscription to database (HTTP ${res.status})`,
      };
    }

    const saved = json.subscription;

    // Clear stale localStorage shadow for this shop now that DB has the authoritative record
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('counterpro_manual_subscriptions_registry');
        if (raw) {
          const map = JSON.parse(raw);
          delete map[subscription.shop_id];
          localStorage.setItem('counterpro_manual_subscriptions_registry', JSON.stringify(map));
        }
      } catch {
        // Ignore storage error
      }
      window.dispatchEvent(new CustomEvent('counterpro_subscription_updated', { detail: saved }));
    }

    return {
      success: true,
      data: saved,
      eligibility: json.eligibility,
      error: null,
    };
  } catch (err: any) {
    console.error('Error saving manual subscription:', err);
    return { success: false, error: err?.message || 'Failed to save manual subscription' };
  }
}
