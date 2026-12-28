'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import {
  Bill,
  BillItem,
  Customer,
  Payment,
  Profile,
  Shop,
  ShopMember,
  Staff,
  Subscription,
} from '../../types/database';
import {
  CounterAuxiliaryData,
  EMPTY_COUNTER_AUX_DATA,
  fetchCounterAuxiliaryData,
} from '../../services/counterAppIntelligenceService';
import {
  getShopSubscriptionState,
  resolveShopOwnerName,
  SubscriptionBadgeState,
} from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';

export interface OverviewViewProps {
  shops: Shop[];
  bills: Bill[];
  billItems?: BillItem[];
  subscriptions: Subscription[];
  payments: Payment[];
  customers?: Customer[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  staff?: Staff[];
  testAccountIds?: Set<string>;
  testPhoneNumbers?: Iterable<string>;
  period?: string;
  loading?: boolean;
  onOpenShopDrawer: (shop: Shop) => void;
  onRefresh?: () => Promise<void> | void;
  onShowToast?: (msg: string) => void;
  onNavigate?: (view: string) => void;
  currentUserLabel?: string;
}

type RangePreset = 'all_time' | 'today' | 'custom';
type PlatformKind = 'android' | 'ios' | 'web';

interface UsageBoxRow {
  shop: Shop;
  id: string;
  name: string;
  phone: string;
  city: string;
  status: SubscriptionBadgeState;
  platforms: PlatformKind[];
  count: number;
  last: string | null;
}

interface UsageBoxItem {
  key: string;
  label: string;
  users: number | null;
  note: string;
  rows: UsageBoxRow[];
}

interface UsageSectionDef {
  title: string;
  caption: string;
  items: UsageBoxItem[];
}

const ROWS_PER_PAGE = 10;

const PLATFORM_META = {
  android: { label: 'Android', Icon: Smartphone },
  ios: { label: 'iPhone', Icon: Apple },
  web: { label: 'Web', Icon: Globe },
} as const;

const togglePillClass = (on: boolean) =>
  `px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
    on
      ? 'bg-neutral-900 text-white border-neutral-900'
      : 'border-transparent text-neutral-600 hover:text-black hover:border-neutral-300'
  }`;

function toIstDateKey(input?: string | Date | null): string {
  if (!input) return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch {
    return '';
  }
}

function toIstYearMonth(input?: string | Date | null): string | null {
  const key = toIstDateKey(input);
  return key && key.length >= 7 ? key.slice(0, 7) : null;
}

function formatIstDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return '—';
  }
}

function inDateRange(iso: string | null | undefined, fromKey: string, toKey: string): boolean {
  if (!fromKey && !toKey) return true;
  const dk = toIstDateKey(iso);
  if (!dk) return false;
  if (fromKey && dk < fromKey) return false;
  if (toKey && dk > toKey) return false;
  return true;
}

function normalizePlatform(raw?: string | null): PlatformKind | null {
  const lower = String(raw || '').trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('ios') || lower.includes('iphone') || lower.includes('apple')) return 'ios';
  if (lower.includes('android')) return 'android';
  if (lower.includes('web')) return 'web';
  return null;
}

function ChartCard({
  title,
  months,
  values,
  notes,
  unit,
}: {
  title: string;
  months: string[];
  values: number[];
  notes?: string[];
  unit: string;
}) {
  const max = Math.max(1, ...values);
  const before = values.length >= 3 ? values[values.length - 3] : 0;
  const lastFull = values.length >= 2 ? values[values.length - 2] : 0;
  const change = before > 0 ? Math.round(((lastFull - before) / before) * 100) : null;

  return (
    <figure className="rounded-lg border border-neutral-200 bg-white p-3 m-0">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold text-neutral-700">{title}</span>
        {change !== null && (
          <span className="text-[11px] text-neutral-500 whitespace-nowrap">
            {change > 0 ? '+' : ''}
            {change}% in {months[months.length - 2]}
          </span>
        )}
      </figcaption>
      <ol
        className="mt-2 flex items-end gap-1 h-28 list-none p-0 m-0"
        aria-label={`${title}, ${unit} per month`}
      >
        {values.map((v, i) => (
          <li
            key={months[i]}
            title={`${months[i]}: ${v.toLocaleString('en-IN')} ${unit}${notes?.[i] ? `, ${notes[i]}` : ''}`}
            className="flex-1 min-w-0 h-full flex flex-col justify-end items-center"
          >
            <span className="text-[10px] tabular-nums text-neutral-600 mb-0.5">
              {v.toLocaleString('en-IN')}
            </span>
            <span
              aria-hidden
              className="w-full max-w-6 rounded-t bg-neutral-900"
              style={{ height: `${Math.max(v > 0 ? 4 : 0, Math.round((v / max) * 70))}%` }}
            />
            <span className="text-[10px] text-neutral-500 border-t border-neutral-200 w-full text-center pt-0.5 mt-0.5">
              {months[i]}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export function OverviewView({
  shops = [],
  bills = [],
  subscriptions = [],
  payments = [],
  customers = [],
  profiles = [],
  shopMembers = [],
  staff = [],
  loading = false,
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
}: OverviewViewProps) {
  const todayIst = useMemo(() => toIstDateKey(new Date()), []);
  const [rangePreset, setRangePreset] = useState<RangePreset>('all_time');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');

  const [tab, setTab] = useState<'data' | 'chart'>('data');
  const [view, setView] = useState<'thumbnail' | 'list'>('thumbnail');
  const [selectedBoxKey, setSelectedBoxKey] = useState<string | null>(null);
  const [drawerPage, setDrawerPage] = useState(1);

  const [auxData, setAuxData] = useState<CounterAuxiliaryData>(EMPTY_COUNTER_AUX_DATA);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  const loadAux = useCallback(async () => {
    try {
      const data = await fetchCounterAuxiliaryData();
      setAuxData(data);
    } catch {
      // Keep empty aux data on failure so we never fabricate metrics
    }
  }, []);

  useEffect(() => {
    void loadAux();
  }, [loadAux]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Derive available month pills strictly from real Counter365 shop registration dates
  const currentYm = useMemo(() => toIstYearMonth(new Date()) || todayIst.slice(0, 7), [todayIst]);
  const monthOptions = useMemo(() => {
    let earliest = currentYm;
    shops.forEach((s) => {
      const ym = toIstYearMonth(s.created_at);
      if (ym && ym < earliest) earliest = ym;
    });
    const [endY, endM] = currentYm.split('-').map(Number);
    const [startY, startM] = earliest.split('-').map(Number);
    const out: Array<{ id: string; label: string }> = [];
    let y = endY;
    let m = endM;
    let guard = 0;
    while ((y > startY || (y === startY && m >= startM)) && guard < 18) {
      const id = `${y}-${String(m).padStart(2, '0')}`;
      const label = new Date(y, m - 1, 1).toLocaleString('en-IN', {
        month: 'short',
        year: y !== endY ? '2-digit' : undefined,
      });
      out.push({ id, label });
      m -= 1;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
      guard += 1;
    }
    return out;
  }, [shops, currentYm]);

  const handleSelectMonth = (ym: string) => {
    setSelectedMonth(ym);
    setDrawerPage(1);
    if (ym === 'all') {
      setRangePreset('all_time');
      setCustomStart('');
      setCustomEnd('');
      return;
    }
    const [y, m] = ym.split('-').map(Number);
    if (!y || !m) return;
    const lastDay = new Date(y, m, 0).getDate();
    setCustomStart(`${y}-${String(m).padStart(2, '0')}-01`);
    setCustomEnd(`${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    setRangePreset('custom');
  };

  const activeFrom =
    rangePreset === 'today' ? todayIst : rangePreset === 'custom' ? customStart : '';
  const activeTo =
    rangePreset === 'today' ? todayIst : rangePreset === 'custom' ? customEnd : '';

  const rangeLabel = useMemo(() => {
    if (rangePreset === 'all_time') return 'All time';
    if (rangePreset === 'today') return 'Today';
    if (selectedMonth !== 'all' && selectedMonth !== 'preset') {
      const opt = monthOptions.find((o) => o.id === selectedMonth);
      return opt ? opt.label : selectedMonth;
    }
    return `${activeFrom || 'Start'} – ${activeTo || 'Today'}`;
  }, [rangePreset, selectedMonth, monthOptions, activeFrom, activeTo]);

  // Map user/profile IDs to shop IDs so device tokens linked only by profile_id still attribute properly
  const shopIdsByUserId = useMemo(() => {
    const map = new Map<string, string[]>();
    const addLink = (uid?: string | null, sid?: string | null) => {
      const u = String(uid || '').trim();
      const s = String(sid || '').trim();
      if (!u || !s) return;
      const list = map.get(u) || [];
      if (!list.includes(s)) {
        list.push(s);
        map.set(u, list);
      }
    };
    shops.forEach((s) => {
      addLink((s as any).owner_id, s.id);
      addLink(s.owner_profile_id, s.id);
    });
    shopMembers.forEach((m: any) => {
      addLink(m?.user_id, m?.shop_id);
      addLink(m?.profile_id, m?.shop_id);
    });
    return map;
  }, [shops, shopMembers]);

  // Platform lookup + per-shop device metadata from real device_push_tokens
  const platformTracking = useMemo(() => {
    const shopIdSet = new Set(shops.map((s) => s.id));
    const platformsByShop = new Map<string, PlatformKind[]>();
    const byPlatformStats = new Map<
      PlatformKind,
      Map<string, { count: number; last: string | null; versions: Set<string> }>
    >([
      ['android', new Map()],
      ['ios', new Map()],
      ['web', new Map()],
    ]);
    const trackedShopIdsAll = new Set<string>();
    const seenTokenKeys = new Set<string>();

    (auxData.deviceTokens || []).forEach((tok: any) => {
      const plat = normalizePlatform(tok?.platform);
      if (!plat) return;

      const ts = tok?.last_seen_at || tok?.created_at || null;
      const inRange = inDateRange(ts, activeFrom, activeTo);
      const version = String(tok?.app_version || '').trim();

      const candidateShopIds: string[] = [];
      const directSid = String(tok?.shop_id || '').trim();
      if (directSid && shopIdSet.has(directSid)) {
        candidateShopIds.push(directSid);
      }
      const pid = String(tok?.profile_id || '').trim();
      if (pid) {
        (shopIdsByUserId.get(pid) || []).forEach((sid) => {
          if (shopIdSet.has(sid) && !candidateShopIds.includes(sid)) {
            candidateShopIds.push(sid);
          }
        });
      }

      candidateShopIds.forEach((sid) => {
        const dedupKey = `${tok?.id || `${sid}:${pid}:${plat}`}:${sid}`;
        if (seenTokenKeys.has(dedupKey)) return;
        seenTokenKeys.add(dedupKey);

        trackedShopIdsAll.add(sid);
        const existingPlats = platformsByShop.get(sid) || [];
        if (!existingPlats.includes(plat)) {
          existingPlats.push(plat);
          platformsByShop.set(sid, existingPlats);
        }

        if (!inRange) return;
        const pMap = byPlatformStats.get(plat)!;
        const prev = pMap.get(sid) || { count: 0, last: null, versions: new Set<string>() };
        const nextLast =
          ts && (!prev.last || new Date(ts).getTime() > new Date(prev.last).getTime())
            ? ts
            : prev.last;
        if (version) prev.versions.add(version);
        pMap.set(sid, { count: prev.count + 1, last: nextLast, versions: prev.versions });
      });
    });

    return { platformsByShop, byPlatformStats, trackedShopIdsAll };
  }, [auxData.deviceTokens, shops, shopIdsByUserId, activeFrom, activeTo]);

  const platformsByShop = platformTracking.platformsByShop;

  // Filter valid bills (exclude deleted/cancelled)
  const validBills = useMemo(
    () =>
      bills.filter(
        (b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
      ),
    [bills]
  );

  // Per-shop base metadata & subscription status
  const shopMetaMap = useMemo(() => {
    const map = new Map<
      string,
      {
        shop: Shop;
        ownerName: string;
        status: SubscriptionBadgeState;
        isPro: boolean;
        platforms: PlatformKind[];
      }
    >();
    shops.forEach((s) => {
      const status = getShopSubscriptionState(s.id, subscriptions, s, payments);
      map.set(s.id, {
        shop: s,
        ownerName: resolveShopOwnerName(s, profiles, shopMembers, validBills),
        status,
        isPro: status === 'active',
        platforms: platformsByShop.get(s.id) || [],
      });
    });
    return map;
  }, [shops, subscriptions, payments, profiles, shopMembers, validBills, platformsByShop]);

  // Helper to build a UsageBoxRow list from records grouped by shop_id
  const buildSectionItemFromRecords = useCallback(
    (
      key: string,
      label: string,
      note: string,
      records: Array<{ shop_id?: string | null; ts?: string | null }>
    ): UsageBoxItem => {
      const stats = new Map<string, { count: number; last: string | null }>();
      records.forEach((r) => {
        const sid = String(r.shop_id || '').trim();
        if (!sid || !shopMetaMap.has(sid)) return;
        const prev = stats.get(sid) || { count: 0, last: null };
        const ts = r.ts || null;
        const nextLast =
          ts && (!prev.last || new Date(ts).getTime() > new Date(prev.last).getTime())
            ? ts
            : prev.last;
        stats.set(sid, { count: prev.count + 1, last: nextLast });
      });

      const rows: UsageBoxRow[] = Array.from(stats.entries())
        .map(([sid, st]) => {
          const meta = shopMetaMap.get(sid)!;
          return {
            shop: meta.shop,
            id: sid,
            name: meta.shop.name?.trim() || 'Unnamed Shop',
            phone: meta.shop.phone?.trim() || '',
            city: meta.shop.city?.trim() || '',
            status: meta.status,
            platforms: meta.platforms,
            count: st.count,
            last: st.last,
          };
        })
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

      return { key, label, users: rows.length, note, rows };
    },
    [shopMetaMap]
  );

  // Filter records to active date range
  const windowBills = useMemo(
    () =>
      validBills.filter((b) =>
        inDateRange((b as any).issued_at || b.completed_at || b.created_at, activeFrom, activeTo)
      ),
    [validBills, activeFrom, activeTo]
  );
  const windowCustomers = useMemo(
    () => customers.filter((c) => inDateRange(c.created_at, activeFrom, activeTo)),
    [customers, activeFrom, activeTo]
  );
  const windowPayments = useMemo(
    () => payments.filter((p) => inDateRange(p.created_at, activeFrom, activeTo)),
    [payments, activeFrom, activeTo]
  );
  const windowMenuItems = useMemo(
    () => auxData.menuItems.filter((m) => inDateRange(m.created_at, activeFrom, activeTo)),
    [auxData.menuItems, activeFrom, activeTo]
  );
  const windowCategories = useMemo(
    () => auxData.menuCategories.filter((c) => inDateRange(c.created_at, activeFrom, activeTo)),
    [auxData.menuCategories, activeFrom, activeTo]
  );
  const windowExpenses = useMemo(
    () => auxData.expenses.filter((e) => inDateRange(e.created_at, activeFrom, activeTo)),
    [auxData.expenses, activeFrom, activeTo]
  );
  const windowCashSessions = useMemo(
    () => auxData.cashSessions.filter((cs: any) => inDateRange(cs?.created_at, activeFrom, activeTo)),
    [auxData.cashSessions, activeFrom, activeTo]
  );
  const windowVendors = useMemo(
    () => auxData.vendors.filter((v: any) => inDateRange(v?.created_at, activeFrom, activeTo)),
    [auxData.vendors, activeFrom, activeTo]
  );

  // Build Usage Sections (100% real Counter365 Supabase tables)
  const sections = useMemo<UsageSectionDef[]>(() => {
    const billsCountByShopAll = new Map<string, number>();
    const lastBillByShopAll = new Map<string, string>();
    validBills.forEach((b) => {
      if (!b.shop_id) return;
      billsCountByShopAll.set(b.shop_id, (billsCountByShopAll.get(b.shop_id) || 0) + 1);
      const ts = (b as any).issued_at || b.completed_at || b.created_at;
      const prev = lastBillByShopAll.get(b.shop_id);
      if (ts && (!prev || new Date(ts).getTime() > new Date(prev).getTime())) {
        lastBillByShopAll.set(b.shop_id, ts);
      }
    });

    const makeFlagItem = (
      key: string,
      label: string,
      note: string,
      predicate: (s: Shop) => boolean
    ): UsageBoxItem => {
      const rows: UsageBoxRow[] = shops
        .filter(predicate)
        .map((s) => {
          const meta = shopMetaMap.get(s.id)!;
          return {
            shop: s,
            id: s.id,
            name: s.name?.trim() || 'Unnamed Shop',
            phone: s.phone?.trim() || '',
            city: s.city?.trim() || '',
            status: meta.status,
            platforms: meta.platforms,
            count: billsCountByShopAll.get(s.id) || 0,
            last: lastBillByShopAll.get(s.id) || s.created_at || null,
          };
        })
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return { key, label, users: rows.length, note, rows };
    };

    const staffRecords = staff.map((st) => ({
      shop_id: st.shop_id,
      ts: st.created_at,
    }));

    const makePlatformItem = (
      plat: PlatformKind,
      label: string
    ): UsageBoxItem => {
      const pMap = platformTracking.byPlatformStats.get(plat)!;
      let totalDevices = 0;
      const versionSet = new Set<string>();
      const rows: UsageBoxRow[] = Array.from(pMap.entries())
        .map(([sid, st]) => {
          const meta = shopMetaMap.get(sid)!;
          totalDevices += st.count;
          st.versions.forEach((v) => versionSet.add(v));
          return {
            shop: meta.shop,
            id: sid,
            name: meta.shop.name?.trim() || 'Unnamed Shop',
            phone: meta.shop.phone?.trim() || '',
            city: meta.shop.city?.trim() || '',
            status: meta.status,
            platforms: meta.platforms,
            count: st.count,
            last: st.last,
          };
        })
        .sort((a, b) => {
          const bt = b.last ? new Date(b.last).getTime() : 0;
          const at = a.last ? new Date(a.last).getTime() : 0;
          return bt - at || b.count - a.count || a.name.localeCompare(b.name);
        });

      const versions = Array.from(versionSet).sort().reverse();
      const noteParts: string[] = [
        `${totalDevices.toLocaleString('en-IN')} ${totalDevices === 1 ? 'device' : 'devices'}`,
      ];
      if (versions.length > 0) {
        noteParts.push(`v${versions[0]}`);
      }
      return {
        key: `platform_${plat}`,
        label,
        users: rows.length,
        note: totalDevices > 0 ? noteParts.join(' · ') : 'No device token yet',
        rows,
      };
    };

    const untrackedRows: UsageBoxRow[] = shops
      .filter((s) => !platformTracking.trackedShopIdsAll.has(s.id))
      .map((s) => {
        const meta = shopMetaMap.get(s.id)!;
        return {
          shop: s,
          id: s.id,
          name: s.name?.trim() || 'Unnamed Shop',
          phone: s.phone?.trim() || '',
          city: s.city?.trim() || '',
          status: meta.status,
          platforms: [],
          count: 0,
          last: lastBillByShopAll.get(s.id) || s.created_at || null,
        };
      })
      .sort((a, b) => {
        const bt = b.last ? new Date(b.last).getTime() : 0;
        const at = a.last ? new Date(a.last).getTime() : 0;
        return bt - at || a.name.localeCompare(b.name);
      });

    return [
      {
        title: 'Platforms',
        caption: 'Active device registrations from device_push_tokens (matched by shop & owner profile).',
        items: [
          makePlatformItem('android', 'Android'),
          makePlatformItem('ios', 'iPhone'),
          makePlatformItem('web', 'Web'),
          {
            key: 'platform_none',
            label: 'No device token',
            users: untrackedRows.length,
            note: 'No push token registered',
            rows: untrackedRows,
          },
        ],
      },
      {
        title: 'Core billing & sales',
        caption: 'Shops creating bills, menu items, customers, and payments in the selected period.',
        items: [
          buildSectionItemFromRecords(
            'bills',
            'POS billing',
            `${windowBills.length.toLocaleString('en-IN')} bills`,
            windowBills.map((b) => ({
              shop_id: b.shop_id,
              ts: (b as any).issued_at || b.completed_at || b.created_at,
            }))
          ),
          buildSectionItemFromRecords(
            'menu_items',
            'Menu items',
            `${windowMenuItems.length.toLocaleString('en-IN')} items`,
            windowMenuItems.map((m) => ({ shop_id: m.shop_id, ts: m.created_at }))
          ),
          buildSectionItemFromRecords(
            'menu_categories',
            'Menu categories',
            `${windowCategories.length.toLocaleString('en-IN')} categories`,
            windowCategories.map((c) => ({ shop_id: c.shop_id, ts: c.created_at }))
          ),
          buildSectionItemFromRecords(
            'customers',
            'Customers CRM',
            `${windowCustomers.length.toLocaleString('en-IN')} contacts`,
            windowCustomers.map((c) => ({ shop_id: c.shop_id, ts: c.created_at }))
          ),
          buildSectionItemFromRecords(
            'payments',
            'Payments recorded',
            `${windowPayments.length.toLocaleString('en-IN')} payments`,
            windowPayments.map((p) => ({ shop_id: p.shop_id, ts: p.created_at }))
          ),
        ],
      },
      {
        title: 'Operations & features',
        caption: 'Expenses, cash registers, vendors, staff, and shop configuration flags.',
        items: [
          buildSectionItemFromRecords(
            'expenses',
            'Expenses',
            `${windowExpenses.length.toLocaleString('en-IN')} entries`,
            windowExpenses.map((e) => ({ shop_id: e.shop_id, ts: e.created_at }))
          ),
          buildSectionItemFromRecords(
            'cash_sessions',
            'Cash register',
            `${windowCashSessions.length.toLocaleString('en-IN')} sessions`,
            windowCashSessions.map((cs: any) => ({ shop_id: cs.shop_id, ts: cs.created_at }))
          ),
          buildSectionItemFromRecords(
            'vendors',
            'Vendors',
            `${windowVendors.length.toLocaleString('en-IN')} vendors`,
            windowVendors.map((v: any) => ({ shop_id: v.shop_id, ts: v.created_at }))
          ),
          buildSectionItemFromRecords(
            'staff',
            'Team & staff',
            `${staffRecords.length.toLocaleString('en-IN')} staff records`,
            staffRecords
          ),
          makeFlagItem(
            'gst_enabled',
            'GST billing enabled',
            'Enabled in shop settings',
            (s) => Boolean((s as any).gst_enabled)
          ),
          makeFlagItem(
            'printer_enabled',
            'Thermal printer',
            'Enabled in shop settings',
            (s) => Boolean((s as any).printer_enabled)
          ),
          makeFlagItem(
            'table_management',
            'Table management',
            'Enabled in shop settings',
            (s) => Boolean((s as any).table_management_enabled)
          ),
        ],
      },
      {
        title: 'Plans & engagement',
        caption: 'Subscription tier and 100-bill free quota status.',
        items: [
          makeFlagItem('pro_plan', 'Pro Plan', 'Active paid subscription', (s) =>
            Boolean(shopMetaMap.get(s.id)?.isPro)
          ),
          makeFlagItem('free_plan', 'Free Plan', '100 free bill limit', (s) =>
            !shopMetaMap.get(s.id)?.isPro
          ),
          makeFlagItem(
            'nearing_100',
            'Nearing 100 limit',
            'Free shops with 80+ bills',
            (s) => !shopMetaMap.get(s.id)?.isPro && (billsCountByShopAll.get(s.id) || 0) >= 80
          ),
          makeFlagItem(
            'zero_bills',
            'Zero bills',
            'No bills created yet',
            (s) => (billsCountByShopAll.get(s.id) || 0) === 0
          ),
        ],
      },
    ];
  }, [
    shops,
    validBills,
    staff,
    shopMetaMap,
    platformTracking,
    buildSectionItemFromRecords,
    windowBills,
    windowMenuItems,
    windowCategories,
    windowCustomers,
    windowPayments,
    windowExpenses,
    windowCashSessions,
    windowVendors,
  ]);

  // Top 4 KPI Cards (Exact Shilpi Overview Layout, strictly Counter365 data)
  const kpis = useMemo(() => {
    const proCount = shops.filter((s) => shopMetaMap.get(s.id)?.isPro).length;
    const billsCountByShopAll = new Map<string, number>();
    const billsCountByShopWindow = new Map<string, number>();
    const lastActiveByShop = new Map<string, number>();

    validBills.forEach((b) => {
      if (!b.shop_id) return;
      billsCountByShopAll.set(b.shop_id, (billsCountByShopAll.get(b.shop_id) || 0) + 1);
      const t = new Date((b as any).issued_at || b.completed_at || b.created_at || 0).getTime();
      if (!Number.isNaN(t) && t > (lastActiveByShop.get(b.shop_id) || 0)) {
        lastActiveByShop.set(b.shop_id, t);
      }
    });

    windowBills.forEach((b) => {
      if (!b.shop_id) return;
      billsCountByShopWindow.set(b.shop_id, (billsCountByShopWindow.get(b.shop_id) || 0) + 1);
    });

    const nearing100Count = shops.filter(
      (s) => !shopMetaMap.get(s.id)?.isPro && (billsCountByShopAll.get(s.id) || 0) >= 80
    ).length;

    const totalClicks =
      windowBills.length +
      windowCustomers.length +
      windowPayments.length +
      windowMenuItems.length +
      windowExpenses.length +
      windowCashSessions.length;

    const thirtyDaysAgoMs = Date.now() - 30 * 86400000;
    let activeUsersCount = 0;
    let rarelyActiveCount = 0;
    shops.forEach((s) => {
      const cnt = rangePreset === 'all_time' ? billsCountByShopAll.get(s.id) || 0 : billsCountByShopWindow.get(s.id) || 0;
      const lastMs = lastActiveByShop.get(s.id) || 0;
      if (cnt >= 3 && lastMs >= thirtyDaysAgoMs) {
        activeUsersCount += 1;
      } else if (cnt < 2 || lastMs < thirtyDaysAgoMs) {
        rarelyActiveCount += 1;
      }
    });

    return [
      {
        label: 'Registered shops',
        value: shops.length.toLocaleString('en-IN'),
        sub: `${proCount} Pro · ${nearing100Count} nearing 100`,
      },
      {
        label: 'Total activity',
        value: totalClicks.toLocaleString('en-IN'),
        sub: 'Bills, customers, payments, menu & expenses',
      },
      {
        label: 'Active users',
        value: activeUsersCount.toLocaleString('en-IN'),
        sub: 'Regular usage, 3+ bills in last 30 days',
      },
      {
        label: 'Rarely active',
        value: rarelyActiveCount.toLocaleString('en-IN'),
        sub: 'Under 2 bills or quiet for 30+ days',
      },
    ];
  }, [
    shops,
    shopMetaMap,
    validBills,
    windowBills,
    windowCustomers,
    windowPayments,
    windowMenuItems,
    windowExpenses,
    windowCashSessions,
    rangePreset,
  ]);

  // Selected box drawer data
  const activeBox = useMemo<UsageBoxItem | null>(() => {
    if (!selectedBoxKey) return null;
    for (const sec of sections) {
      const found = sec.items.find((i) => i.key === selectedBoxKey);
      if (found) return found;
    }
    return null;
  }, [sections, selectedBoxKey]);

  const drawerTotalPages = Math.max(1, Math.ceil((activeBox?.rows.length || 0) / ROWS_PER_PAGE));
  const safeDrawerPage = Math.min(drawerPage, drawerTotalPages);
  const drawerRows = useMemo(() => {
    if (!activeBox) return [];
    const start = (safeDrawerPage - 1) * ROWS_PER_PAGE;
    return activeBox.rows.slice(start, start + ROWS_PER_PAGE);
  }, [activeBox, safeDrawerPage]);

  // Chart tab monthly series (chronological, oldest -> newest)
  const chartMonthsChrono = useMemo(() => [...monthOptions].reverse(), [monthOptions]);
  const chartLabels = useMemo(() => chartMonthsChrono.map((m) => m.label), [chartMonthsChrono]);

  const countUniqueShopsByMonth = useCallback(
    (records: Array<{ shop_id?: string | null; ts?: string | null }>) =>
      chartMonthsChrono.map((m) => {
        const set = new Set<string>();
        records.forEach((r) => {
          if (r.shop_id && toIstYearMonth(r.ts) === m.id) set.add(r.shop_id);
        });
        return set.size;
      }),
    [chartMonthsChrono]
  );

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([Promise.resolve(onRefresh?.()), loadAux()]);
      onShowToast?.('Overview refreshed');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDownloadCsv = () => {
    setDownloadMenuOpen(false);
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const headers = ['Shop Name', 'Owner', 'Phone', 'City', 'State', 'Bills', 'Subscription', 'Registered'];
    const rows = shops.map((s) => {
      const meta = shopMetaMap.get(s.id);
      const billCnt = windowBills.filter((b) => b.shop_id === s.id).length;
      return [
        s.name || '',
        meta?.ownerName || '',
        s.phone || '',
        s.city || '',
        s.state || '',
        billCnt,
        meta?.isPro ? 'Pro' : 'Free',
        formatIstDate(s.created_at),
      ]
        .map(esc)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365-overview-${rangePreset}-${todayIst}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    setDownloadMenuOpen(false);
    setIsExportingPdf(true);
    try {
      const printWin = window.open('', '_blank', 'width=1120,height=780');
      if (!printWin) return;
      const escHtml = (val: string) =>
        String(val ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const rowsHtml = shops
        .map((s) => {
          const meta = shopMetaMap.get(s.id);
          const billCnt = windowBills.filter((b) => b.shop_id === s.id).length;
          return `<tr>
            <td><strong>${escHtml(s.name || '—')}</strong><br/><span style="color:#666;font-size:10px;">${escHtml(meta?.ownerName || '')}</span></td>
            <td>${escHtml(s.phone || '—')}</td>
            <td>${escHtml([s.city, s.state].filter(Boolean).join(', ') || '—')}</td>
            <td style="text-align:right">${billCnt}</td>
            <td>${meta?.isPro ? 'PRO' : 'FREE'}</td>
            <td>${escHtml(formatIstDate(s.created_at))}</td>
          </tr>`;
        })
        .join('');
      printWin.document.write(`<!doctype html>
<html>
  <head>
    <title>Counter365 — Overview Report</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; color: #000; padding: 28px; }
      h1 { margin: 0 0 4px; font-size: 20px; }
      .meta { color: #666; font-size: 11px; margin-bottom: 16px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th { background: #000; color: #fff; text-align: left; padding: 7px 8px; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.04em; }
      td { padding: 7px 8px; border-bottom: 1px solid #e4e4e7; vertical-align: top; }
    </style>
  </head>
  <body>
    <h1>Counter365 — Overview Report</h1>
    <div class="meta">Range: ${escHtml(rangeLabel)} · Shops: ${shops.length}</div>
    <table>
      <thead><tr><th>Shop</th><th>Phone</th><th>Location</th><th style="text-align:right">Bills</th><th>Plan</th><th>Registered</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <script>window.onload = function () { window.print(); };</script>
  </body>
</html>`);
      printWin.document.close();
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="text-black space-y-6 pb-10 font-sans">
      {/* 1. Header (Shilpi apps/dashboard Overview Layout) */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-black m-0">Overview</h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Live shop activity, feature adoption, and usage metrics ({rangeLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* All, Today, then months newest first */}
          <div className="inline-flex flex-wrap items-center bg-neutral-100 p-1 rounded-lg border border-neutral-200 gap-0.5">
            {[{ id: 'all', label: 'All' }, { id: 'today', label: 'Today' }, ...monthOptions].map(
              (opt) => {
                const active =
                  opt.id === 'today'
                    ? selectedMonth === 'preset' && rangePreset === 'today'
                    : selectedMonth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (opt.id === 'today') {
                        setSelectedMonth('preset');
                        setRangePreset('today');
                        setDrawerPage(1);
                      } else {
                        handleSelectMonth(opt.id);
                      }
                    }}
                    className={togglePillClass(active)}
                  >
                    {opt.label}
                  </button>
                );
              }
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing || loading}
              title="Refresh live data"
              aria-label="Refresh"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing || loading ? 'animate-spin' : ''}`} />
            </button>

            <div className="relative" ref={downloadMenuRef}>
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((v) => !v)}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-black text-white px-3.5 py-1.5 text-xs font-medium hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingPdf ? 'Exporting...' : 'Download'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>

              {downloadMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-40 rounded-xl border border-neutral-200 bg-white shadow-lg p-1 z-30">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-neutral-600" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-neutral-600" />
                    <span>PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 2. Top 4 KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((cell) => (
          <div key={cell.label} className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="text-sm font-medium text-black">{cell.label}</div>
            <div className="text-3xl font-bold tracking-tight text-black mt-1 tabular-nums">
              {cell.value}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1 truncate">{cell.sub}</div>
          </div>
        ))}
      </section>

      {/* 3. Usage by Section (Exact Shilpi UsageBySection + UsageCharts Layout) */}
      <section
        aria-labelledby="usage-by-section"
        className="rounded-xl border border-neutral-200 bg-white p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="usage-by-section" className="text-base font-bold text-black m-0">
              Usage by section
            </h2>
            <p className="text-[11px] text-neutral-500 m-0 mt-0.5">
              Shops only. Days are in India time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-neutral-100 p-1 rounded-lg border border-neutral-200 gap-0.5">
              {(['data', 'chart'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tab === t}
                  className={togglePillClass(tab === t)}
                  onClick={() => setTab(t)}
                >
                  {t === 'data' ? 'Data' : 'Chart'}
                </button>
              ))}
            </div>

            {tab === 'data' && (
              <div className="inline-flex bg-neutral-100 p-1 rounded-lg border border-neutral-200 gap-0.5">
                {(['thumbnail', 'list'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    className={togglePillClass(view === v)}
                    onClick={() => setView(v)}
                  >
                    {v === 'thumbnail' ? 'Thumbnail view' : 'List view'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {tab === 'chart' ? (
          <div className="space-y-4">
            <p className="text-[11px] text-neutral-500 m-0">
              Shops per month in IST. {chartLabels[chartLabels.length - 1] || 'Current month'} is still in progress.
            </p>

            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
              <ChartCard
                title="New shops registered"
                unit="shops"
                months={chartLabels}
                values={chartMonthsChrono.map(
                  (m) => shops.filter((s) => toIstYearMonth(s.created_at) === m.id).length
                )}
              />
            </div>

            <div>
              <h3 className="text-xs font-bold text-black mb-2 m-0">Core billing &amp; sales</h3>
              <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
                <ChartCard
                  title="POS billing"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    validBills.map((b) => ({
                      shop_id: b.shop_id,
                      ts: (b as any).issued_at || b.completed_at || b.created_at,
                    }))
                  )}
                />
                <ChartCard
                  title="Customers CRM"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    customers.map((c) => ({ shop_id: c.shop_id, ts: c.created_at }))
                  )}
                />
                <ChartCard
                  title="Payments recorded"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    payments.map((p) => ({ shop_id: p.shop_id, ts: p.created_at }))
                  )}
                />
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-black mb-2 m-0">Operations &amp; catalog</h3>
              <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
                <ChartCard
                  title="Menu items"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    auxData.menuItems.map((m) => ({ shop_id: m.shop_id, ts: m.created_at }))
                  )}
                />
                <ChartCard
                  title="Expenses"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    auxData.expenses.map((e) => ({ shop_id: e.shop_id, ts: e.created_at }))
                  )}
                />
                <ChartCard
                  title="Cash register"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    auxData.cashSessions.map((cs: any) => ({
                      shop_id: cs.shop_id,
                      ts: cs.created_at,
                    }))
                  )}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col min-[1100px]:flex-row items-start gap-4">
            <div className="w-full flex-1 min-w-0 space-y-4">
              {sections.map((section) => {
                const max = Math.max(1, ...section.items.map((i) => i.users ?? 0));
                return (
                  <div key={section.title}>
                    <h3 className="text-xs font-bold text-black m-0">{section.title}</h3>
                    <p className="text-[11px] text-neutral-500 mb-2 m-0">{section.caption}</p>
                    <div
                      className={
                        view === 'list'
                          ? 'space-y-1.5'
                          : 'grid gap-2 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]'
                      }
                    >
                      {section.items.map((item) => {
                        const isSelected = selectedBoxKey === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedBoxKey(item.key);
                              setDrawerPage(1);
                            }}
                            className={`w-full text-left rounded-xl border p-4 transition-all cursor-pointer hover:-translate-y-0.5 ${
                              isSelected
                                ? 'border-black bg-neutral-50'
                                : 'border-neutral-200 bg-white hover:border-black'
                            } ${
                              view === 'list'
                                ? 'flex flex-wrap items-center gap-x-4 gap-y-1'
                                : 'flex flex-col gap-1'
                            }`}
                          >
                            <span
                              className={`text-[11px] font-semibold text-neutral-600 ${
                                view === 'list' ? 'w-48' : ''
                              }`}
                            >
                              {item.label}
                            </span>
                            {item.users !== null && (
                              <span className={view === 'list' ? 'w-28' : ''}>
                                <span className="text-2xl font-bold tabular-nums text-black">
                                  {item.users.toLocaleString('en-IN')}
                                </span>{' '}
                                <span className="text-[11px] text-neutral-500">
                                  {item.users === 1 ? 'shop' : 'shops'}
                                </span>
                              </span>
                            )}
                            <span
                              className={`text-[11px] text-neutral-500 ${
                                view === 'list' ? 'w-44' : ''
                              }`}
                            >
                              {item.note}
                            </span>
                            {item.users !== null && (
                              <span
                                aria-hidden
                                className={`block h-1.5 rounded-full bg-neutral-100 ${
                                  view === 'list' ? 'flex-1 min-w-24' : 'w-full'
                                }`}
                              >
                                <span
                                  className="block h-full rounded-full bg-neutral-900"
                                  style={{ width: `${(item.users / max) * 100}%` }}
                                />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {activeBox && (
              <div className="bg-white w-full min-[1100px]:w-[30rem] min-[1100px]:sticky min-[1100px]:top-4 shrink-0 rounded-lg border border-neutral-200 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-neutral-200">
                  <h3 className="text-xs font-bold text-black m-0">
                    {activeBox.label} ({activeBox.rows.length.toLocaleString('en-IN')})
                  </h3>
                  <button
                    type="button"
                    aria-label="Close shop list"
                    onClick={() => setSelectedBoxKey(null)}
                    className="p-0.5 text-neutral-500 hover:text-black cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {drawerRows.length === 0 ? (
                  <p className="p-4 text-xs text-neutral-500 m-0">No shops for this period.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-[10px] uppercase tracking-wide text-neutral-500 border-b border-neutral-100">
                        <tr>
                          <th className="text-left font-semibold px-3 py-2">Shop</th>
                          <th className="text-left font-semibold px-2 py-2">Platform</th>
                          <th className="text-right font-semibold px-2 py-2">Times</th>
                          <th className="text-right font-semibold px-3 py-2">Last used</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {drawerRows.map((row) => (
                          <tr
                            key={row.id}
                            onClick={() => onOpenShopDrawer(row.shop)}
                            className="cursor-pointer hover:bg-neutral-50 transition-colors"
                          >
                            <td className="px-3 py-2">
                              <span className="flex items-center gap-1.5">
                                <SubscriptionStatusIcon state={row.status} size="xs" />
                                <button type="button" className="font-semibold text-left text-black">
                                  {row.name}
                                </button>
                              </span>
                              <span className="block text-[11px] text-neutral-500">
                                {[row.phone, row.city].filter(Boolean).join(' · ') || '—'}
                              </span>
                            </td>
                            <td className="px-2 py-2">
                              <span className="flex gap-1">
                                {row.platforms.length === 0 && (
                                  <span className="text-neutral-400">—</span>
                                )}
                                {row.platforms.map((p) => {
                                  const { label, Icon } = PLATFORM_META[p];
                                  return (
                                    <span key={p} title={label} aria-label={label} role="img">
                                      <Icon className="w-3.5 h-3.5 text-neutral-700" />
                                    </span>
                                  );
                                })}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums text-neutral-800">
                              {row.count || '—'}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap text-neutral-600">
                              {row.last ? formatIstDate(row.last) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {drawerTotalPages > 1 && (
                  <div className="flex items-center justify-between px-3 py-2 border-t border-neutral-200 text-xs">
                    <button
                      type="button"
                      disabled={safeDrawerPage <= 1}
                      onClick={() => setDrawerPage((p) => Math.max(1, p - 1))}
                      className="font-semibold disabled:opacity-30 cursor-pointer"
                    >
                      Previous
                    </button>
                    <span className="text-neutral-500">
                      Page {safeDrawerPage} of {drawerTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeDrawerPage >= drawerTotalPages}
                      onClick={() => setDrawerPage((p) => Math.min(drawerTotalPages, p + 1))}
                      className="font-semibold disabled:opacity-30 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
