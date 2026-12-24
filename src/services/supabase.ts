import { createClient } from '@supabase/supabase-js';
import {
  SUPABASE_URL as LIB_URL,
  SUPABASE_PUBLISHABLE_KEY as LIB_KEY,
  supabase as libSupabase,
  createServiceSupabase,
  createPublicAnonSupabase,
  fetchAllPaged,
  fetchAdminDashboardTotals,
} from '../lib/supabase';
export type { AdminDashboardTotals } from '../lib/supabase';

export const SUPABASE_URL = LIB_URL;
export const SUPABASE_PUBLISHABLE_KEY = LIB_KEY;
export const supabase = libSupabase;
export {
  createClient,
  createServiceSupabase,
  createPublicAnonSupabase,
  fetchAllPaged,
  fetchAdminDashboardTotals,
};

export async function checkSupabaseConnection(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = performance.now();
  try {
    const { error } = await supabase.from('shops').select('id').limit(1);
    const latencyMs = Math.round(performance.now() - start);
    if (error) {
      return { ok: false, latencyMs, error: error.message };
    }
    return { ok: true, latencyMs };
  } catch (err: any) {
    return { ok: false, latencyMs: Math.round(performance.now() - start), error: err?.message || 'Unknown network error' };
  }
}
