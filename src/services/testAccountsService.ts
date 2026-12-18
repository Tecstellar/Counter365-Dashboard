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

export interface TestPhoneEntry {
  phone: string; // canonical 10 digits
  reason?: string;
  marked_by?: string;
  created_at: string;
}

const TEST_ACCOUNTS_STORAGE_KEY = 'counterpro_test_account_shop_ids';
const TEST_PHONES_STORAGE_KEY = 'counterpro_test_account_phones';

export const PERMANENT_TEST_ACCOUNT_RULES: Array<{
  id: string;
  owner: string;
  shop: string;
  label: string;
}> = [
  { id: 'kamalesh-chaiwala', owner: 'Kamalesh', shop: 'Chaiwala', label: 'Kamalesh — Chaiwala' },
  {
    id: 'demo-reviewer-kafo',
    owner: 'Demo Reviewer',
    shop: 'Counter 365 Demo / Demo Kafo',
    label: 'Demo Reviewer — Counter 365 Demo Kafo',
  },
  { id: 'divya-dshop', owner: 'Divya', shop: 'D Shop', label: 'Divya — D Shop' },
  { id: 'naveen-tson', owner: 'Naveen', shop: 'T Son', label: 'Naveen — T Son' },
  { id: 'k7-brew', owner: 'K7', shop: 'K7 Brew', label: 'K7 — K7 Brew' },
  { id: 'priya-teju', owner: 'Priya', shop: 'Teju Tea Stall', label: 'Priya — Teju Tea Stall' },
];

export const DEFAULT_TEST_ACCOUNT_PATTERNS: {
  ids: string[];
  phones: string[];
  names: string[];
} = {
  ids: [],
  phones: [],
  names: [
    'chaiwala',
    'chai wala',
    'kamalesh chaiwala',
    'counter 365 demo',
    'counter365 demo',
    'demo kafo',
    'counter 365 demo kafo',
    'd shop',
    'divya d shop',
    't son',
    'naveen t son',
    'k7 brew',
    'k7 k7 brew',
    'teju tea stall',
    'priya teju tea stall',
  ],
};

function normalizeMatchText(value?: string | null): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isPermanentTestAccount(shop: Shop, resolvedOwnerName?: string): boolean {
  if (!shop) return false;
  const shopNorm = normalizeMatchText(shop.name);
  const ownerNorm = normalizeMatchText(resolvedOwnerName || (shop as any).owner_name);
  const combined = `${ownerNorm} ${shopNorm}`.trim();

  if (!combined) return false;

  // 1. Kamalesh - Chaiwala / Chai Wala
  if (
    (combined.includes('kamalesh') && (combined.includes('chaiwala') || combined.includes('chai wala'))) ||
    shopNorm === 'chaiwala' ||
    shopNorm === 'chai wala' ||
    shopNorm === 'kamalesh chaiwala'
  ) {
    return true;
  }

  // 2. Demo Reviewer - Counter 365 Demo / Demo Kafo
  if (
    combined.includes('demo reviewer') ||
    combined.includes('counter 365 demo') ||
    combined.includes('counter365 demo') ||
    combined.includes('demo kafo') ||
    (shopNorm.includes('kafo') && combined.includes('demo'))
  ) {
    return true;
  }

  // 3. Divya - D Shop
  if (
    (combined.includes('divya') && (shopNorm.includes('d shop') || combined.includes('d shop'))) ||
    shopNorm === 'd shop' ||
    shopNorm === 'divya d shop'
  ) {
    return true;
  }

  // 4. Naveen - T Son
  if (
    (combined.includes('naveen') && (shopNorm.includes('t son') || combined.includes('t son') || combined.includes('tson'))) ||
    shopNorm === 't son' ||
    shopNorm === 'tson' ||
    shopNorm === 'naveen t son'
  ) {
    return true;
  }

  // 5. K7 - K7 Brew
  if (
    shopNorm.includes('k7 brew') ||
    combined.includes('k7 brew') ||
    shopNorm === 'k7 k7 brew' ||
    (ownerNorm === 'k7' && shopNorm.includes('brew'))
  ) {
    return true;
  }

  // 6. Priya - Teju Tea Stall
  if (
    shopNorm.includes('teju tea stall') ||
    combined.includes('teju tea stall') ||
    (combined.includes('priya') && combined.includes('teju')) ||
    shopNorm === 'priya teju tea stall'
  ) {
    return true;
  }

  return false;
}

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

function readLocalPhoneEntries(): TestPhoneEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TEST_PHONES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPhoneEntries(entries: TestPhoneEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TEST_PHONES_STORAGE_KEY, JSON.stringify(entries));
  } catch (e) {
    console.warn('Could not cache test phones locally:', e);
  }
}

export async function fetchTestAccountState(): Promise<{
  testAccounts: TestAccountEntry[];
  testPhones: TestPhoneEntry[];
}> {
  const accountMap = new Map<string, TestAccountEntry>();
  const phoneMap = new Map<string, TestPhoneEntry>();

  readLocalEntries().forEach((e) => {
    if (e?.shop_id) accountMap.set(e.shop_id, e);
  });
  readLocalPhoneEntries().forEach((p) => {
    if (p?.phone) phoneMap.set(p.phone, p);
  });

  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/test-accounts', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          if (Array.isArray(data.testAccounts)) {
            accountMap.clear();
            data.testAccounts.forEach((entry: TestAccountEntry) => {
              if (entry?.shop_id) accountMap.set(entry.shop_id, entry);
            });
          }
          if (Array.isArray(data.testPhones)) {
            phoneMap.clear();
            data.testPhones.forEach((entry: TestPhoneEntry) => {
              if (entry?.phone) phoneMap.set(entry.phone, entry);
            });
          }
        }
      }
    }
  } catch {
    // ignore API error and fallback to local/direct cache
  }

  try {
    const { data, error } = await supabase.from('test_accounts').select('*');
    if (!error && data) {
      data.forEach((row: any) => {
        if (row?.shop_id && !accountMap.has(row.shop_id)) {
          accountMap.set(row.shop_id, {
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

  const testAccounts = Array.from(accountMap.values());
  const testPhones = Array.from(phoneMap.values());
  writeLocalEntries(testAccounts);
  writeLocalPhoneEntries(testPhones);
  return { testAccounts, testPhones };
}

export async function fetchTestAccounts(): Promise<TestAccountEntry[]> {
  const { testAccounts } = await fetchTestAccountState();
  return testAccounts;
}

export async function markPhoneAsTestAccount(
  phone: string,
  markedBy: string = 'Super Admin',
  reason: string = 'Designated test mobile number'
): Promise<{
  success: boolean;
  error?: string;
  duplicate?: boolean;
  message?: string;
  matchedCount?: number;
}> {
  try {
    const res = await fetch('/api/admin/test-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        marked_by: markedBy,
        reason,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        success: false,
        duplicate: Boolean(data?.duplicate),
        error: data?.error || 'Failed to mark mobile number as test account.',
      };
    }

    if (data?.phoneEntry?.phone) {
      const next = [
        data.phoneEntry as TestPhoneEntry,
        ...readLocalPhoneEntries().filter((p) => p.phone !== data.phoneEntry.phone),
      ];
      writeLocalPhoneEntries(next);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('counterpro_test_accounts_updated'));
    }

    return {
      success: true,
      message: data.message,
      matchedCount: Array.isArray(data.matchedShops) ? data.matchedShops.length : 0,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while marking mobile number.',
    };
  }
}

export async function unmarkPhoneAsTestAccount(phone: string): Promise<boolean> {
  const digits = phone.replace(/\D/g, '').slice(-10);
  writeLocalPhoneEntries(readLocalPhoneEntries().filter((p) => p.phone !== digits));
  try {
    if (typeof window !== 'undefined') {
      await fetch(`/api/admin/test-accounts?phone=${encodeURIComponent(digits || phone)}`, {
        method: 'DELETE',
      });
      window.dispatchEvent(new CustomEvent('counterpro_test_accounts_updated'));
    }
    return true;
  } catch (err) {
    console.warn('Error unmarking test phone:', err);
    return false;
  }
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

export function isShopTestAccount(
  shop: Shop,
  testAccountIds: Set<string>,
  resolvedOwnerName?: string,
  testPhoneSet?: Set<string>
): boolean {
  if (!shop) return false;
  if (isPermanentTestAccount(shop, resolvedOwnerName)) return true;
  if ((shop as any).is_test_account === true) return true;
  if (testAccountIds.has(shop.id)) return true;
  if (shop.duplicate_ids && shop.duplicate_ids.some((id) => testAccountIds.has(id))) {
    return true;
  }

  if (DEFAULT_TEST_ACCOUNT_PATTERNS.ids.includes(shop.id)) return true;
  const cleanPhone = (shop.phone || '').replace(/\D/g, '').slice(-10);
  if (cleanPhone && DEFAULT_TEST_ACCOUNT_PATTERNS.phones.includes(cleanPhone)) return true;
  if (cleanPhone && testPhoneSet && testPhoneSet.has(cleanPhone)) return true;
  const cleanName = normalizeMatchText(shop.name);
  if (cleanName && DEFAULT_TEST_ACCOUNT_PATTERNS.names.some((n) => cleanName === n.toLowerCase())) {
    return true;
  }

  return false;
}
