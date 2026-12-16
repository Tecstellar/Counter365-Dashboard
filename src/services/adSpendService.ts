import { supabase } from '../lib/supabase';
import { Shop } from '../types/database';

export type AdRegionKey =
  | 'tamil_nadu'
  | 'kerala'
  | 'karnataka'
  | 'andhra'
  | 'telangana'
  | 'others';

export const SOUTH_INDIA_REGIONS: Array<{
  key: AdRegionKey;
  label: string;
  field:
    | 'tamil_nadu_amount'
    | 'kerala_amount'
    | 'karnataka_amount'
    | 'andhra_amount'
    | 'telangana_amount';
  shortCode: string;
}> = [
  { key: 'tamil_nadu', label: 'Tamil Nadu', field: 'tamil_nadu_amount', shortCode: 'TN' },
  { key: 'kerala', label: 'Kerala', field: 'kerala_amount', shortCode: 'KL' },
  { key: 'karnataka', label: 'Karnataka', field: 'karnataka_amount', shortCode: 'KA' },
  { key: 'andhra', label: 'Andhra', field: 'andhra_amount', shortCode: 'AP' },
  { key: 'telangana', label: 'Telangana', field: 'telangana_amount', shortCode: 'TS' },
];

export interface AdSpendEntry {
  id: string;
  spend_date: string; // YYYY-MM-DD
  total_amount: number;
  tamil_nadu_amount: number;
  kerala_amount: number;
  karnataka_amount: number;
  andhra_amount: number;
  telangana_amount: number;
  notes?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

const AD_SPEND_STORAGE_KEY = 'counterpro_ad_spend_entries';

export function resolveShopAdRegion(shop: Shop): AdRegionKey {
  const state = (shop.state || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const city = (shop.city || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const combined = `${state} ${city}`.trim();

  if (
    state === 'kl' ||
    state.includes('kerala') ||
    /kochi|cochin|trivandrum|thiruvananthapuram|kozhikode|calicut|thrissur|kannur|kollam|palakkad|kottayam/.test(
      city
    )
  ) {
    return 'kerala';
  }

  if (
    state === 'ka' ||
    state.includes('karnataka') ||
    /bengaluru|bangalore|mysuru|mysore|mangalore|mangaluru|hubballi|hubli|belgaum|belagavi|udupi/.test(
      city
    )
  ) {
    return 'karnataka';
  }

  if (
    state === 'ts' ||
    state === 'tg' ||
    state.includes('telangana') ||
    /hyderabad|secunderabad|warangal|nizamabad|karimnagar|khammam/.test(city)
  ) {
    return 'telangana';
  }

  if (
    state === 'ap' ||
    state.includes('andhra') ||
    /vijayawada|visakhapatnam|vizag|tirupati|guntur|nellore|kurnool|rajahmundry|kakinada|amaravati/.test(
      city
    )
  ) {
    return 'andhra';
  }

  const rawCombined = `${shop.state || ''} ${shop.city || ''}`;
  if (
    state === 'tn' ||
    combined.includes('tamil nadu') ||
    combined.includes('tamilnadu') ||
    /chennai|coimbatore|madurai|trichy|tiruchirappalli|salem|tirunelveli|kalugumalai|erode|vellore|thoothukudi|thanjavur|hosur|karur|pollachi|villupuram|tiruppur|kanyakumari|cuddalore|dindigul|namakkal/.test(
      city
    ) ||
    /விழுப்புரம்|தமிழ்நாடு|சென்னை|கோவை|மதுரை/.test(rawCombined)
  ) {
    return 'tamil_nadu';
  }

  return 'others';
}

export function calculateCpr(amountSpent: number, totalUsers: number): number | null {
  if (!totalUsers || totalUsers <= 0) return null;
  if (!amountSpent || amountSpent <= 0) return 0;
  return amountSpent / totalUsers;
}

function readLocalCache(): AdSpendEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(AD_SPEND_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCache(list: AdSpendEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AD_SPEND_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function fetchAdSpendEntries(): Promise<AdSpendEntry[]> {
  const byDate = new Map<string, AdSpendEntry>();

  const ingest = (row: any) => {
    const dateKey = String(row?.spend_date || '').slice(0, 10);
    if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const tn = Number(row.tamil_nadu_amount || 0) || 0;
    const kl = Number(row.kerala_amount || 0) || 0;
    const ka = Number(row.karnataka_amount || 0) || 0;
    const ap = Number(row.andhra_amount || 0) || 0;
    const ts = Number(row.telangana_amount || 0) || 0;
    const regionSum = tn + kl + ka + ap + ts;
    const total = Number(row.total_amount || 0) || regionSum;
    byDate.set(dateKey, {
      id: String(row.id || `ad_${dateKey}`),
      spend_date: dateKey,
      total_amount: Math.round(total * 100) / 100,
      tamil_nadu_amount: Math.round(tn * 100) / 100,
      kerala_amount: Math.round(kl * 100) / 100,
      karnataka_amount: Math.round(ka * 100) / 100,
      andhra_amount: Math.round(ap * 100) / 100,
      telangana_amount: Math.round(ts * 100) / 100,
      notes: String(row.notes || ''),
      updated_by: String(row.updated_by || 'Super Admin'),
      created_at: row.created_at || new Date().toISOString(),
      updated_at: row.updated_at || new Date().toISOString(),
    });
  };

  readLocalCache().forEach(ingest);

  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/admin/ad-spend');
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.entries)) {
          data.entries.forEach(ingest);
        }
      }
    }
  } catch {
    // ignore
  }

  // Direct Supabase failover so client always reflects cloud truth
  try {
    const { data, error } = await supabase
      .from('ad_spend')
      .select('*')
      .order('spend_date', { ascending: false });
    if (!error && Array.isArray(data)) {
      data.forEach(ingest);
    }
  } catch {
    // ignore if table not migrated yet
  }

  try {
    const { data: logs, error: logErr } = await supabase
      .from('audit_logs')
      .select('*')
      .in('action', ['ad_spend.saved', 'ad_spend.deleted'])
      .order('created_at', { ascending: true });
    if (!logErr && Array.isArray(logs)) {
      logs.forEach((log: any) => {
        const meta = log.metadata || {};
        const dateKey = String(meta.spend_date || log.entity_id || '').slice(0, 10);
        if (!dateKey) return;
        if (log.action === 'ad_spend.deleted') {
          byDate.delete(dateKey);
        } else if (!byDate.has(dateKey)) {
          ingest({ ...meta, spend_date: dateKey });
        }
      });
    }
  } catch {
    // ignore
  }

  const list = Array.from(byDate.values()).sort((a, b) =>
    b.spend_date.localeCompare(a.spend_date)
  );
  writeLocalCache(list);
  return list;
}

export async function saveAdSpendEntry(
  payload: Omit<AdSpendEntry, 'id' | 'created_at' | 'updated_at'>
): Promise<{ success: boolean; entry?: AdSpendEntry; error?: string }> {
  const tn = Math.max(0, Number(payload.tamil_nadu_amount || 0) || 0);
  const kl = Math.max(0, Number(payload.kerala_amount || 0) || 0);
  const ka = Math.max(0, Number(payload.karnataka_amount || 0) || 0);
  const ap = Math.max(0, Number(payload.andhra_amount || 0) || 0);
  const ts = Math.max(0, Number(payload.telangana_amount || 0) || 0);
  const regionSum = tn + kl + ka + ap + ts;
  const totalAmount =
    Number(payload.total_amount || 0) > 0 ? Number(payload.total_amount) : regionSum;

  const cleanPayload = {
    spend_date: payload.spend_date.slice(0, 10),
    total_amount: Math.round(totalAmount * 100) / 100,
    tamil_nadu_amount: Math.round(tn * 100) / 100,
    kerala_amount: Math.round(kl * 100) / 100,
    karnataka_amount: Math.round(ka * 100) / 100,
    andhra_amount: Math.round(ap * 100) / 100,
    telangana_amount: Math.round(ts * 100) / 100,
    notes: payload.notes || '',
    updated_by: payload.updated_by || 'Super Admin',
  };

  let saved: AdSpendEntry | null = null;
  try {
    const res = await fetch('/api/admin/ad-spend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanPayload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.entry) {
        saved = data.entry;
      }
    }
  } catch {
    // use direct Supabase failover below
  }

  if (!saved) {
    const nowIso = new Date().toISOString();
    saved = {
      ...cleanPayload,
      id: `ad_${cleanPayload.spend_date}`,
      created_at: nowIso,
      updated_at: nowIso,
    };

    try {
      await supabase
        .from('ad_spend')
        .upsert([{ ...cleanPayload, updated_at: nowIso }], { onConflict: 'spend_date' });
    } catch {
      // ignore
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'ad_spend.saved',
          entity_type: 'ad_spend',
          entity_id: cleanPayload.spend_date,
          metadata: saved,
        },
      ]);
    } catch {
      // ignore
    }
  }

  const next = [
    saved,
    ...readLocalCache().filter((r) => r.spend_date !== saved!.spend_date),
  ].sort((a, b) => b.spend_date.localeCompare(a.spend_date));
  writeLocalCache(next);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('counterpro_ad_spend_updated', { detail: saved }));
  }

  return { success: true, entry: saved };
}

export async function deleteAdSpendEntry(spendDate: string): Promise<boolean> {
  const cleanDate = spendDate.slice(0, 10);
  writeLocalCache(readLocalCache().filter((r) => r.spend_date !== cleanDate));

  try {
    await fetch(`/api/admin/ad-spend?spend_date=${encodeURIComponent(cleanDate)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }

  try {
    await supabase.from('ad_spend').delete().eq('spend_date', cleanDate);
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('counterpro_ad_spend_updated'));
  }

  return true;
}
