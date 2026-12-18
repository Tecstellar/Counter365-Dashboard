import { createClient } from '@supabase/supabase-js';
import { readSafeJsonArray, writeSafeJsonArray } from './safeJsonStore';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_CkIw1TkmOb9qbIVd8Lb0RA_8FCAHfli';

export const TEST_ACCOUNTS_FILE = 'test-accounts.json';
export const TEST_PHONES_FILE = 'test-phones.json';

export interface ServerTestAccountRecord {
  shop_id: string;
  shop_name?: string;
  phone?: string;
  reason?: string;
  marked_by?: string;
  created_at: string;
}

export interface ServerTestPhoneRecord {
  phone: string; // canonical 10 digits
  reason?: string;
  marked_by?: string;
  created_at: string;
}

export function createServerSupabase() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false },
  });
}

export function normalizeTestPhone10(raw?: string | null): string {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? digits : '';
}

export async function loadServerTestAccountRegistry(
  client = createServerSupabase(),
  options?: {
    shops?: any[];
    profiles?: any[];
    shopMembers?: any[];
    persistSync?: boolean;
  }
): Promise<{
  testAccounts: ServerTestAccountRecord[];
  testPhones: ServerTestPhoneRecord[];
  testAccountIdSet: Set<string>;
  testPhoneSet: Set<string>;
}> {
  const accountMap = new Map<string, ServerTestAccountRecord>();
  const phoneMap = new Map<string, ServerTestPhoneRecord>();

  // 1. Local cache fallback
  readSafeJsonArray<ServerTestAccountRecord>(TEST_ACCOUNTS_FILE).forEach((item) => {
    if (item?.shop_id) accountMap.set(item.shop_id, item);
  });
  readSafeJsonArray<ServerTestPhoneRecord>(TEST_PHONES_FILE).forEach((item) => {
    const p10 = normalizeTestPhone10(item?.phone);
    if (p10) phoneMap.set(p10, { ...item, phone: p10 });
  });

  // 2. Supabase `test_accounts` table + `audit_logs` replay
  const [tableRes, logsRes] = await Promise.allSettled([
    client.from('test_accounts').select('*').order('created_at', { ascending: false }),
    client
      .from('audit_logs')
      .select('*')
      .in('action', [
        'test_account.added',
        'test_account.removed',
        'test_phone.added',
        'test_phone.removed',
      ])
      .order('created_at', { ascending: true }),
  ]);

  if (tableRes.status === 'fulfilled' && !tableRes.value.error && Array.isArray(tableRes.value.data)) {
    tableRes.value.data.forEach((row: any) => {
      if (row?.shop_id) {
        accountMap.set(row.shop_id, {
          shop_id: row.shop_id,
          shop_name: row.shop_name || '',
          phone: row.phone || '',
          reason: row.reason || 'Internal Counter365 test account',
          marked_by: row.marked_by || 'Super Admin',
          created_at: row.created_at || new Date().toISOString(),
        });
      }
      const p10 = normalizeTestPhone10(row?.phone);
      if (p10 && !row?.shop_id) {
        phoneMap.set(p10, {
          phone: p10,
          reason: row.reason || 'Designated test mobile number',
          marked_by: row.marked_by || 'Super Admin',
          created_at: row.created_at || new Date().toISOString(),
        });
      }
    });
  }

  if (logsRes.status === 'fulfilled' && !logsRes.value.error && Array.isArray(logsRes.value.data)) {
    logsRes.value.data.forEach((log: any) => {
      if (log.action === 'test_account.added') {
        const sid = log.shop_id || log.entity_id || log.metadata?.shop_id;
        if (!sid) return;
        accountMap.set(sid, {
          shop_id: sid,
          shop_name: log.metadata?.shop_name || '',
          phone: log.metadata?.phone || '',
          reason: log.metadata?.reason || 'Internal Counter365 test account',
          marked_by: log.metadata?.marked_by || 'Super Admin',
          created_at: log.created_at || new Date().toISOString(),
        });
      } else if (log.action === 'test_account.removed') {
        const sid = log.shop_id || log.entity_id || log.metadata?.shop_id;
        if (sid) accountMap.delete(sid);
      } else if (log.action === 'test_phone.added') {
        const p10 = normalizeTestPhone10(log.metadata?.phone || log.entity_id);
        if (!p10) return;
        phoneMap.set(p10, {
          phone: p10,
          reason: log.metadata?.reason || 'Designated test mobile number',
          marked_by: log.metadata?.marked_by || 'Super Admin',
          created_at: log.metadata?.created_at || log.created_at || new Date().toISOString(),
        });
      } else if (log.action === 'test_phone.removed') {
        const p10 = normalizeTestPhone10(log.metadata?.phone || log.entity_id);
        if (p10) phoneMap.delete(p10);
      }
    });
  }

  // 3. Reconcile designated test phone numbers against current & newly registered shops/profiles
  let shops = options?.shops;
  let profiles = options?.profiles;
  let shopMembers = options?.shopMembers;

  if (!shops && phoneMap.size > 0) {
    const [sRes, pRes, mRes] = await Promise.allSettled([
      client.from('shops').select('*'),
      client.from('profiles').select('id, phone'),
      client.from('shop_members').select('shop_id, user_id, profile_id'),
    ]);
    shops = sRes.status === 'fulfilled' && !sRes.value.error ? sRes.value.data || [] : [];
    profiles = pRes.status === 'fulfilled' && !pRes.value.error ? pRes.value.data || [] : [];
    shopMembers = mRes.status === 'fulfilled' && !mRes.value.error ? mRes.value.data || [] : [];
  }

  if (Array.isArray(shops)) {
    const matchedProfileIds = new Set<string>();
    (profiles || []).forEach((p: any) => {
      const p10 = normalizeTestPhone10(p?.phone);
      if (p?.id && p10 && phoneMap.has(p10)) {
        matchedProfileIds.add(p.id);
      }
    });

    const shopIdsByMemberProfile = new Set<string>();
    (shopMembers || []).forEach((m: any) => {
      const pid = m?.profile_id || m?.user_id;
      if (pid && matchedProfileIds.has(pid) && m?.shop_id) {
        shopIdsByMemberProfile.add(m.shop_id);
      }
    });

    const newlyMatchedShops: Array<{ shop: any; phoneRecord?: ServerTestPhoneRecord }> = [];

    shops.forEach((s: any) => {
      if (!s?.id) return;
      const p10 = normalizeTestPhone10(s.phone);
      const phoneEntry = p10 ? phoneMap.get(p10) : undefined;
      const ownerMatches =
        (s.owner_profile_id && matchedProfileIds.has(s.owner_profile_id)) ||
        (s.owner_id && matchedProfileIds.has(s.owner_id)) ||
        shopIdsByMemberProfile.has(s.id);

      if (s.is_test_account === true || Boolean(phoneEntry) || ownerMatches) {
        if (!accountMap.has(s.id)) {
          const entry: ServerTestAccountRecord = {
            shop_id: s.id,
            shop_name: s.name || '',
            phone: p10 || s.phone || '',
            reason:
              phoneEntry?.reason ||
              (s.is_test_account === true
                ? 'Marked in Supabase as test account'
                : 'Auto-matched by designated test mobile number'),
            marked_by: phoneEntry?.marked_by || 'System Auto-Classify',
            created_at: phoneEntry?.created_at || s.created_at || new Date().toISOString(),
          };
          accountMap.set(s.id, entry);
          if (phoneEntry || ownerMatches) {
            newlyMatchedShops.push({ shop: s, phoneRecord: phoneEntry });
          }
        }
      }
    });

    // Best-effort backend flag propagation for any newly registered shops matching a test number
    if (options?.persistSync && newlyMatchedShops.length > 0) {
      await Promise.allSettled(
        newlyMatchedShops.map(async ({ shop, phoneRecord }) => {
          try {
            if (shop.is_test_account !== true) {
              await client.from('shops').update({ is_test_account: true }).eq('id', shop.id);
            }
            await client.from('test_accounts').upsert(
              [
                {
                  shop_id: shop.id,
                  shop_name: shop.name || '',
                  phone: normalizeTestPhone10(shop.phone) || phoneRecord?.phone || '',
                  reason: phoneRecord?.reason || 'Auto-matched by designated test mobile number',
                  marked_by: phoneRecord?.marked_by || 'System Auto-Classify',
                },
              ],
              { onConflict: 'shop_id' }
            );
          } catch {
            // ignore best-effort sync
          }
        })
      );
    }
  }

  const testAccounts = Array.from(accountMap.values());
  const testPhones = Array.from(phoneMap.values());

  if (options?.persistSync) {
    writeSafeJsonArray(TEST_ACCOUNTS_FILE, testAccounts);
    writeSafeJsonArray(TEST_PHONES_FILE, testPhones);
  }

  return {
    testAccounts,
    testPhones,
    testAccountIdSet: new Set(testAccounts.map((t) => t.shop_id)),
    testPhoneSet: new Set(testPhones.map((p) => p.phone)),
  };
}
