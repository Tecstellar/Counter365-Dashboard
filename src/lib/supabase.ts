import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_CkIw1TkmOb9qbIVd8Lb0RA_8FCAHfli';

export function createServiceSupabase() {
  if (typeof window !== 'undefined') {
    throw new Error('createServiceSupabase must only be used on the server.');
  }
  const serverKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!serverKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }
  return createClient<any>(SUPABASE_URL, serverKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createPublicAnonSupabase() {
  return createClient<any>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

const isBrowser = typeof window !== 'undefined';

export const supabase: SupabaseClient<any> = isBrowser
  ? createClient<any>(`${window.location.origin}/api/admin/supabase-proxy`, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : new Proxy({} as SupabaseClient<any>, {
      get(_target, prop) {
        const client = createServiceSupabase() as any;
        const val = client[prop];
        return typeof val === 'function' ? val.bind(client) : val;
      },
    });

export interface AdminDashboardTotals {
  counts?: {
    total_shops?: number;
    total_bills?: number;
    completed_bills?: number;
    cancelled_bills?: number;
    total_bill_items?: number;
    total_bill_item_units?: number;
    total_gmv?: number;
    total_revenue?: number;
  };
  bill_item_counts?: Record<string, number>;
  per_shop?: Record<
    string,
    {
      total_bills: number;
      active_bills?: number;
      completed_bills?: number;
      total_gmv?: number;
      gmv?: number;
      total_items?: number;
      total_units?: number;
    }
  >;
  top_items?: Array<{
    name: string;
    units_sold: number;
    total_gmv: number;
    times_ordered: number;
  }>;
  computed_at?: string;
}

/**
 * Fetch all rows from a Supabase table using deterministic `.range()` pagination
 * so results are never silently truncated at PostgREST's 1000-row cap.
 */
export async function fetchAllPaged<T = any>(
  table: string,
  options?: {
    select?: string;
    orderBy?: string;
    ascending?: boolean;
    secondaryOrderBy?: string;
    pageSize?: number;
    maxPages?: number;
    applyFilter?: (query: any) => any;
  }
): Promise<{ data: T[]; error: any }> {
  const selectCols = options?.select || '*';
  const pageSize = Math.max(100, Math.min(options?.pageSize || 1000, 1000));
  const maxPages = Math.max(1, options?.maxPages || 100);
  const rows: T[] = [];
  let offset = 0;

  for (let page = 0; page < maxPages; page++) {
    let query: any = supabase.from(table).select(selectCols);
    if (options?.applyFilter) {
      query = options.applyFilter(query);
    }
    if (options?.orderBy) {
      query = query.order(options.orderBy, { ascending: options?.ascending ?? false });
    }
    if (options?.secondaryOrderBy) {
      query = query.order(options.secondaryOrderBy, { ascending: true });
    }

    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) {
      return { data: rows, error };
    }
    if (!Array.isArray(data) || data.length === 0) {
      break;
    }
    rows.push(...(data as T[]));
    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return { data: rows, error: null };
}

/**
 * Fetch authoritative SQL-aggregated dashboard totals from Postgres via RPC.
 */
export async function fetchAdminDashboardTotals(): Promise<AdminDashboardTotals | null> {
  try {
    const { data, error } = await supabase.rpc('get_admin_dashboard_totals');
    if (error || !data) return null;
    return data as AdminDashboardTotals;
  } catch {
    return null;
  }
}
