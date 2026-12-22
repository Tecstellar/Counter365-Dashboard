import { supabase } from '../lib/supabase';

export interface ShopDeviceMeta {
  platform: string;
  appVersion: string;
  versionLabel: string;
}

export function formatPlatformLabel(platform?: string | null): string {
  const raw = (platform || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower === 'android') return 'Android';
  if (lower === 'ios') return 'iOS';
  if (lower === 'web') return 'Web';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatDeviceVersionLabel(
  platform?: string | null,
  appVersion?: string | null
): string {
  const p = formatPlatformLabel(platform);
  const v = (appVersion || '').trim();
  if (p && v) return `${p} · ${v}`;
  if (p) return p;
  if (v) return v;
  return '—';
}

export function formatIstDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  try {
    return d
      .toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })
      .replace(/\bAM\b/g, 'am')
      .replace(/\bPM\b/g, 'pm');
  } catch {
    return '—';
  }
}

export async function fetchDeviceMetaByShop(): Promise<Map<string, ShopDeviceMeta>> {
  const map = new Map<string, ShopDeviceMeta>();
  try {
    const { data, error } = await supabase
      .from('device_push_tokens')
      .select('shop_id, platform, app_version, last_seen_at, created_at')
      .order('last_seen_at', { ascending: false });

    if (error || !Array.isArray(data)) return map;

    data.forEach((row: any) => {
      const shopId = String(row?.shop_id || '').trim();
      if (!shopId || map.has(shopId)) return;
      const platform = String(row?.platform || '').trim();
      const appVersion = String(row?.app_version || '').trim();
      map.set(shopId, {
        platform,
        appVersion,
        versionLabel: formatDeviceVersionLabel(platform, appVersion),
      });
    });
  } catch {
    // Keep strictly empty map on query failure; callers render '—'
  }
  return map;
}
