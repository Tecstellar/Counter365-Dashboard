import { Shop } from '../types/database';
import { supabase } from '../lib/supabase';

export interface TestAccountEntry {
  shop_id: string;
  shop_name?: string;
  phone?: string;
  reason?: string;
  marked_by?: string;
  created_at: string;
}

const TEST_ACCOUNTS_STORAGE_KEY = 'counterpro_test_account_shop_ids';

/**
 * Add any hardcoded shop IDs, exact shop names, or 10-digit phones here once identified.
 */
export const DEFAULT_TEST_ACCOUNT_PATTERNS: {
  ids: string[];
  phones: string[];
  names: string[];
} = {
  ids: [],
  phones: [],
  names: [],
};

function readLocalEntries(): TestAccountEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TEST_ACCOUNTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalEntries(entries: TestAccountEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TEST_ACCOUNTS_STORAGE_KEY, JSON.stringify(entries));
  } catch (e) {
    console.warn('Could not cache test accounts locally:', e);
  }
}

export async function fetchTestAccounts(): Promise<TestAccountEntry[]> {
  const map = new Map<string, TestAccountEntry>();
  readLocalEntries().forEach((e) => {
    if (e?.shop_id) map.set(e.shop_id, e);
  });

  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/test-accounts');
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.testAccounts)) {
          data.testAccounts.forEach((entry: TestAccountEntry) => {
            if (entry?.shop_id) map.set(entry.shop_id, entry);
          });
        }
      }
    }
  } catch {
    // ignore API error
  }

  try {
    const { data, error } = await supabase.from('test_accounts').select('*');
    if (!error && data) {
      data.forEach((row: any) => {
        if (row?.shop_id) {
          map.set(row.shop_id, {
            shop_id: row.shop_id,
            shop_name: row.shop_name || '',
            phone: row.phone || '',
            reason: row.reason || 'Internal Counter365 test account',
            marked_by: row.marked_by || 'Super Admin',
            created_at: row.created_at,
          });
        }
      });
    }
  } catch {
    // ignore if table doesn't exist yet
  }

  const list = Array.from(map.values());
  writeLocalEntries(list);
  return list;
}

export async function markShopAsTestAccount(
  shop: Shop,
  markedBy: string = 'Super Admin',
  reason: string = 'Internal Counter365 test account'
): Promise<boolean> {
  const entry: TestAccountEntry = {
    shop_id: shop.id,
    shop_name: shop.name,
    phone: shop.phone || '',
    reason,
    marked_by: markedBy,
    created_at: new Date().toISOString(),
  };

  const current = readLocalEntries().filter((e) => e.shop_id !== shop.id);
  writeLocalEntries([entry, ...current]);

  try {
    if (typeof window !== 'undefined') {
      await fetch('/api/admin/test-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
      window.dispatchEvent(new CustomEvent('counterpro_test_accounts_updated'));
    }
  } catch (err) {
    console.warn('Error flagging test account:', err);
  }

  return true;
}

export async function unmarkShopAsTestAccount(shopId: string): Promise<boolean> {
  const remaining = readLocalEntries().filter((e) => e.shop_id !== shopId);
  writeLocalEntries(remaining);

  try {
    if (typeof window !== 'undefined') {
      await fetch(`/api/admin/test-accounts?shop_id=${encodeURIComponent(shopId)}`, {
        method: 'DELETE',
      });
      window.dispatchEvent(new CustomEvent('counterpro_test_accounts_updated'));
    }
  } catch (err) {
    console.warn('Error unmarking test account:', err);
  }

  return true;
}

export function isShopTestAccount(shop: Shop, testAccountIds: Set<string>): boolean {
  if (!shop) return false;
  if ((shop as any).is_test_account === true) return true;
  if (testAccountIds.has(shop.id)) return true;
  if (shop.duplicate_ids && shop.duplicate_ids.some((id) => testAccountIds.has(id))) {
    return true;
  }

  if (DEFAULT_TEST_ACCOUNT_PATTERNS.ids.includes(shop.id)) return true;
  const cleanPhone = (shop.phone || '').replace(/\D/g, '').slice(-10);
  if (cleanPhone && DEFAULT_TEST_ACCOUNT_PATTERNS.phones.includes(cleanPhone)) return true;
  const cleanName = (shop.name || '').trim().toLowerCase();
  if (cleanName && DEFAULT_TEST_ACCOUNT_PATTERNS.names.some((n) => cleanName === n.toLowerCase())) {
    return true;
  }

  return false;
}
