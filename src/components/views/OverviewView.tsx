'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  RefreshCw,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import {
  AccountDeletion,
  Bill,
  BillItem,
  Customer,
  Payment,
  Profile,
  Shop,
  ShopMember,
  Staff,
  Subscription,
  SupportMessage,
} from '../../types/database';
import {
  CounterAuxiliaryData,
  EMPTY_COUNTER_AUX_DATA,
  fetchCounterAuxiliaryData,
} from '../../services/counterAppIntelligenceService';
import { fetchAllResponses, AdminResponse } from '../../services/responseService';
import {
  getShopSubscriptionState,
  resolveShopOwnerName,
  SubscriptionBadgeState,
} from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { useAuth } from '../../context/AuthContext';
import {
  classifyCustomerOnboarding,
  computeCustomerScoreResults,
  isValidBillRecord,
  partitionShopActivity,
  toIstDateKeySafe,
  toIstYearMonthSafe,
} from '../../utils/overviewAnalytics';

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
  supportMessages?: SupportMessage[];
  deletions?: AccountDeletion[];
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

interface IncompleteSignupPayload {
  incompleteProfiles: Array<{
    uid: string;
    ownerName?: string;
    phone: string;
    email: string;
    shopId: string | null;
    shopCode: string;
    status: string;
    createdAt: string | null;
    lastSignInAt: string | null;
    platform: string;
    shopObj?: Shop;
    profileObj?: Profile;
  }>;
  otpDropoffs: Array<{
    id: string;
    phone: string;
    status: string;
    otpSent: string | null;
  }>;
}

interface UsageBoxRow {
  shop: Shop;
  id: string;
  name: string;
  phone: string;
  city: string;
  ownerName?: string;
  subtitleTag?: string;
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
  countLabel?: string;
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
  const dk = toIstDateKeySafe(iso);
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
  prefix = '',
}: {
  title: string;
  months: string[];
  values: number[];
  notes?: string[];
  unit: string;
  prefix?: string;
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
        className="mt-2 flex items-end gap-1.5 h-28 list-none p-0 m-0"
        aria-label={`${title}, ${unit} per month`}
      >
        {values.map((v, i) => (
          <li
            key={months[i]}
            title={`${months[i]}: ${prefix}${v.toLocaleString('en-IN')} ${unit}${notes?.[i] ? `, ${notes[i]}` : ''}`}
            className="flex-1 min-w-0 h-full flex flex-col justify-end items-center"
          >
            <span className="text-[10px] tabular-nums text-neutral-600 mb-0.5 truncate max-w-full">
              {prefix}
              {v.toLocaleString('en-IN')}
            </span>
            <span
              aria-hidden
              className="w-full max-w-8 rounded-t bg-neutral-900"
              style={{ height: `${Math.max(v > 0 ? 6 : 2, Math.round((v / max) * 68))}%` }}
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
  supportMessages = [],
  loading = false,
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
  onNavigate,
}: OverviewViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const todayIst = useMemo(() => toIstDateKeySafe(new Date()), []);
  const [rangePreset, setRangePreset] = useState<RangePreset>(() => {
    if (typeof window === 'undefined') return 'all_time';
    return (sessionStorage.getItem('counter365_ov_preset') as RangePreset) || 'all_time';
  });
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    if (typeof window === 'undefined') return 'all';
    return sessionStorage.getItem('counter365_ov_month') || 'all';
  });
  const [customStart, setCustomStart] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return sessionStorage.getItem('counter365_ov_start') || '';
  });
  const [customEnd, setCustomEnd] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return sessionStorage.getItem('counter365_ov_end') || '';
  });

  const [tab, setTab] = useState<'data' | 'chart'>(() => {
    if (typeof window === 'undefined') return 'data';
    return sessionStorage.getItem('counter365_ov_tab') === 'chart' ? 'chart' : 'data';
  });
  const [view, setView] = useState<'thumbnail' | 'list'>(() => {
    if (typeof window === 'undefined') return 'thumbnail';
    return sessionStorage.getItem('counter365_ov_view') === 'list' ? 'list' : 'thumbnail';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem('counter365_ov_preset', rangePreset);
    sessionStorage.setItem('counter365_ov_month', selectedMonth);
    sessionStorage.setItem('counter365_ov_start', customStart);
    sessionStorage.setItem('counter365_ov_end', customEnd);
    sessionStorage.setItem('counter365_ov_tab', tab);
    sessionStorage.setItem('counter365_ov_view', view);
  }, [rangePreset, selectedMonth, customStart, customEnd, tab, view]);
  const [selectedBoxKey, setSelectedBoxKey] = useState<string | null>(null);
  const [drawerPage, setDrawerPage] = useState(1);
  const [drawerSearch, setDrawerSearch] = useState('');

  const [auxData, setAuxData] = useState<CounterAuxiliaryData>(EMPTY_COUNTER_AUX_DATA);
  const [incompleteData, setIncompleteData] = useState<IncompleteSignupPayload>({
    incompleteProfiles: [],
    otpDropoffs: [],
  });
  const [adminResponses, setAdminResponses] = useState<AdminResponse[]>([]);
  const [storeDownloadsSummary, setStoreDownloadsSummary] = useState<{
    loaded: boolean;
    playInstalls: number;
    appStoreDownloads: number;
    playStatus: string;
    appStatus: string;
  }>({
    loaded: false,
    playInstalls: 0,
    appStoreDownloads: 0,
    playStatus: 'checking',
    appStatus: 'checking',
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  const loadAux = useCallback(async () => {
    const [auxRes, incRes, respRes] = await Promise.allSettled([
      fetchCounterAuxiliaryData(),
      fetch('/api/admin/incomplete-signups?period=all', { cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetchAllResponses(),
    ]);

    if (auxRes.status === 'fulfilled' && auxRes.value) {
      setAuxData(auxRes.value);
    }
    if (incRes.status === 'fulfilled' && incRes.value?.success) {
      setIncompleteData({
        incompleteProfiles: Array.isArray(incRes.value.incompleteProfiles)
          ? incRes.value.incompleteProfiles
          : [],
        otpDropoffs: Array.isArray(incRes.value.otpDropoffs) ? incRes.value.otpDropoffs : [],
      });
    }
    if (respRes.status === 'fulfilled' && Array.isArray(respRes.value)) {
      setAdminResponses(respRes.value);
    }
  }, []);

  const loadStoreSummary = useCallback(
    async (forceRefresh = false) => {
      try {
        const params = new URLSearchParams();
        if (rangePreset === 'today') {
          params.set('period', 'today');
        } else if (rangePreset === 'custom' && customStart && customEnd) {
          params.set('period', 'custom');
          params.set('startDate', customStart);
          params.set('endDate', customEnd);
        } else {
          params.set('period', 'all_time');
        }
        if (forceRefresh) params.set('refresh', '1');
        const res = await fetch(`/api/admin/store-downloads?${params.toString()}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (json?.success && json.totals) {
          setStoreDownloadsSummary({
            loaded: true,
            playInstalls: Number(json.totals.playInstalls || 0),
            appStoreDownloads: Number(json.totals.appStoreDownloads || 0),
            playStatus: String(json.connections?.play?.status || 'unknown'),
            appStatus: String(json.connections?.appStore?.status || 'unknown'),
          });
        }
      } catch {
        // Keep overview responsive even if store report fetch fails
      }
    },
    [rangePreset, customStart, customEnd]
  );

  useEffect(() => {
    void loadAux();
  }, [loadAux]);

  useEffect(() => {
    void loadStoreSummary(false);
  }, [loadStoreSummary]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Derive available month pills strictly from real Counter365 shop launch date (Oct 2026+)
  const currentYm = useMemo(
    () => toIstYearMonthSafe(new Date()) || todayIst.slice(0, 7),
    [todayIst]
  );
  const monthOptions = useMemo(() => {
    let earliest = '2026-10';
    shops.forEach((s) => {
      const ym = toIstYearMonthSafe(s.created_at);
      if (ym && ym >= '2026-10' && ym < earliest) earliest = ym;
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
  const validBills = useMemo(() => bills.filter(isValidBillRecord), [bills]);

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
            ownerName: meta.ownerName,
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
  const windowPendingPayments = useMemo(
    () =>
      (auxData.pendingPayments || []).filter((p: any) =>
        inDateRange(p?.created_at || p?.settled_at, activeFrom, activeTo)
      ),
    [auxData.pendingPayments, activeFrom, activeTo]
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

  // Deduplicated staff/member records across props (`staff` and `shopMembers` both reflect `shop_members`)
  const mergedTeamRecords = useMemo(() => {
    const seenIds = new Set<string>();
    const out: Array<{ shop_id: string; ts: string }> = [];
    const pushMember = (id: string, sid?: string | null, ts?: string | null) => {
      if (!sid) return;
      const key = `${sid}:${id}`;
      if (seenIds.has(key)) return;
      seenIds.add(key);
      out.push({ shop_id: sid, ts: ts || '' });
    };
    staff.forEach((st) => pushMember(st.id || st.phone || st.name, st.shop_id, st.created_at));
    shopMembers.forEach((m: any) => pushMember(m.id || m.user_id || '', m.shop_id, m.created_at));
    return out;
  }, [staff, shopMembers]);

  // All-time bills & activity maps + last activity timestamp per shop
  const shopActivityMaps = useMemo(() => {
    const billsCountAll = new Map<string, number>();
    const billsCountWin = new Map<string, number>();
    const activityAll = new Map<string, number>();
    const activityWin = new Map<string, number>();
    const lastActiveMs = new Map<string, number>();
    const lastActiveIso = new Map<string, string>();

    const bump = (
      sid: string | null | undefined,
      ts: string | null | undefined,
      isBill: boolean
    ) => {
      if (!sid) return;
      activityAll.set(sid, (activityAll.get(sid) || 0) + 1);
      if (isBill) billsCountAll.set(sid, (billsCountAll.get(sid) || 0) + 1);

      if (inDateRange(ts, activeFrom, activeTo)) {
        activityWin.set(sid, (activityWin.get(sid) || 0) + 1);
        if (isBill) billsCountWin.set(sid, (billsCountWin.get(sid) || 0) + 1);
      }

      if (ts) {
        const ms = new Date(ts).getTime();
        if (!Number.isNaN(ms) && ms > (lastActiveMs.get(sid) || 0)) {
          lastActiveMs.set(sid, ms);
          lastActiveIso.set(sid, ts);
        }
      }
    };

    shops.forEach((s) => {
      if (s.created_at) {
        const ms = new Date(s.created_at).getTime();
        if (!Number.isNaN(ms)) {
          lastActiveMs.set(s.id, ms);
          lastActiveIso.set(s.id, s.created_at);
        }
      }
    });

    validBills.forEach((b) =>
      bump(b.shop_id, (b as any).issued_at || b.completed_at || b.created_at, true)
    );
    customers.forEach((c) => bump(c.shop_id, c.created_at, false));
    payments.forEach((p) => bump(p.shop_id, p.created_at, false));
    auxData.expenses.forEach((e) => bump(e.shop_id, e.created_at, false));
    auxData.cashSessions.forEach((cs: any) => bump(cs?.shop_id, cs?.created_at, false));

    const partition = partitionShopActivity({
      shops,
      billsCountByShop: rangePreset === 'all_time' ? billsCountAll : billsCountWin,
      activityCountByShop: rangePreset === 'all_time' ? activityAll : activityWin,
      lastActiveMsByShop: lastActiveMs,
      useWindowOnly: rangePreset !== 'all_time',
    });

    return {
      billsCountAll,
      billsCountWin,
      activityAll,
      activityWin,
      lastActiveMs,
      lastActiveIso,
      activeShops: partition.active,
      rarelyActiveShops: partition.rarelyActive,
    };
  }, [
    shops,
    validBills,
    customers,
    payments,
    auxData.expenses,
    auxData.cashSessions,
    activeFrom,
    activeTo,
    rangePreset,
  ]);

  // Helper to convert Shop -> UsageBoxRow cleanly
  const toUsageRow = useCallback(
    (s: Shop, countOverride?: number, subtitleTag?: string, lastOverride?: string | null): UsageBoxRow => {
      const meta = shopMetaMap.get(s.id);
      return {
        shop: s,
        id: s.id,
        name: s.name?.trim() || 'Unnamed Shop',
        phone: s.phone?.trim() || '',
        city: s.city?.trim() || '',
        ownerName: meta?.ownerName,
        subtitleTag,
        status: meta?.status || 'never',
        platforms: meta?.platforms || [],
        count:
          countOverride !== undefined
            ? countOverride
            : shopActivityMaps.billsCountAll.get(s.id) || 0,
        last:
          lastOverride !== undefined
            ? lastOverride
            : shopActivityMaps.lastActiveIso.get(s.id) || s.created_at || null,
      };
    },
    [shopMetaMap, shopActivityMaps]
  );

  // Customer Onboarding Classification (Onboarded & Active / Onboarded & Idle / Onboarding Pending)
  const onboardingSummary = useMemo(() => {
    const base = classifyCustomerOnboarding({
      shops,
      validBills,
      profiles,
      shopMembers,
    });

    // Build rows for Onboarded & Active
    const activeRows: UsageBoxRow[] = base.onboardedActive
      .map((s) =>
        toUsageRow(
          s,
          shopActivityMaps.billsCountAll.get(s.id) || 0,
          'Active · Creating bills'
        )
      )
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    // Build rows for Onboarded & Idle (completed setup, 0 bills yet)
    const idleRows: UsageBoxRow[] = base.onboardedIdle
      .map((s) => toUsageRow(s, 0, 'Completed setup · 0 bills'))
      .sort((a, b) => {
        const bt = b.last ? new Date(b.last).getTime() : 0;
        const at = a.last ? new Date(a.last).getTime() : 0;
        return bt - at || a.name.localeCompare(b.name);
      });

    // Build rows for Onboarding Pending (incomplete shops + unlinked profiles from DB / API)
    const pendingRows: UsageBoxRow[] = [];
    const seenPendingIds = new Set<string>();

    base.incompleteShops.forEach((s) => {
      seenPendingIds.add(s.id);
      pendingRows.push(
        toUsageRow(
          s,
          shopActivityMaps.billsCountAll.get(s.id) || 0,
          'Incomplete shop details',
          s.updated_at || s.created_at || null
        )
      );
    });

    // Prefer enriched server incompleteProfiles where available, then fallback to unlinkedProfiles prop
    incompleteData.incompleteProfiles.forEach((inc) => {
      const targetId = inc.shopId || inc.uid;
      if (seenPendingIds.has(targetId)) return;
      seenPendingIds.add(targetId);

      const matchedShop = inc.shopObj || shops.find((s) => s.id === inc.shopId);
      const synthShop: Shop = matchedShop || {
        id: inc.uid,
        name: inc.ownerName?.trim() || inc.shopCode || 'Pending Onboarding',
        phone: inc.phone && inc.phone !== '—' ? inc.phone : '',
        email: inc.email && inc.email !== '—' ? inc.email : null,
        city: '',
        state: '',
        is_active: false,
        owner_profile_id: inc.uid,
        created_at: inc.createdAt || new Date().toISOString(),
        updated_at: inc.lastSignInAt || inc.createdAt || new Date().toISOString(),
      };

      const plat = normalizePlatform(inc.platform);
      pendingRows.push({
        shop: synthShop,
        id: targetId,
        name: synthShop.name,
        phone: synthShop.phone || '',
        city: synthShop.city || 'Setup pending',
        ownerName: inc.ownerName || '',
        subtitleTag: inc.status || 'Incomplete profile',
        status: 'never',
        platforms: plat ? [plat] : [],
        count: 0,
        last: inc.lastSignInAt || inc.createdAt || null,
      });
    });

    base.unlinkedProfiles.forEach((p, idx) => {
      if (seenPendingIds.has(p.id)) return;
      seenPendingIds.add(p.id);
      const synthShop: Shop = {
        id: p.id,
        name: (p.full_name || '').trim() || `Pending Signup #${idx + 1}`,
        phone: p.phone || '',
        email: (p as any).email || null,
        city: '',
        state: '',
        is_active: false,
        owner_profile_id: p.id,
        created_at: p.created_at || new Date().toISOString(),
        updated_at: p.updated_at || p.created_at || new Date().toISOString(),
      };
      pendingRows.push({
        shop: synthShop,
        id: p.id,
        name: synthShop.name,
        phone: synthShop.phone || '',
        city: 'No shop created yet',
        ownerName: (p.full_name || '').trim(),
        subtitleTag: 'Signed up · Shop setup pending',
        status: 'never',
        platforms: [],
        count: 0,
        last: p.updated_at || p.created_at || null,
      });
    });

    pendingRows.sort((a, b) => {
      const bt = b.last ? new Date(b.last).getTime() : 0;
      const at = a.last ? new Date(a.last).getTime() : 0;
      return bt - at || a.name.localeCompare(b.name);
    });

    return {
      activeRows,
      idleRows,
      pendingRows,
      otpDropoffsCount: incompleteData.otpDropoffs.length,
    };
  }, [
    shops,
    validBills,
    profiles,
    shopMembers,
    incompleteData,
    shopActivityMaps,
    toUsageRow,
  ]);

  // Customer Score (0-100 Engagement Health Buckets)
  const customerScoreData = useMemo(() => {
    const scores = computeCustomerScoreResults({
      shops,
      validBills,
      menuItems: auxData.menuItems,
      customers,
    });

    const buckets: Record<
      'highly_engaged' | 'moderately_engaged' | 'at_risk' | 'inactive',
      UsageBoxRow[]
    > = {
      highly_engaged: [],
      moderately_engaged: [],
      at_risk: [],
      inactive: [],
    };

    scores.forEach((res) => {
      buckets[res.bucketId].push(
        toUsageRow(
          res.shop,
          res.score,
          `Score ${res.score}/100 · ${res.billsCount} bills`
        )
      );
    });

    (Object.keys(buckets) as Array<keyof typeof buckets>).forEach((k) => {
      buckets[k].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    });

    return buckets;
  }, [shops, validBills, auxData.menuItems, customers, toUsageRow]);

  // Build Usage Sections (100% real Counter365 Supabase tables)
  const sections = useMemo<UsageSectionDef[]>(() => {
    const makeFlagItem = (
      key: string,
      label: string,
      note: string,
      predicate: (s: Shop) => boolean,
      countLabel = 'Bills'
    ): UsageBoxItem => {
      const rows: UsageBoxRow[] = shops
        .filter(predicate)
        .map((s) => toUsageRow(s))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return { key, label, users: rows.length, note, countLabel, rows };
    };

    const makePlatformItem = (plat: PlatformKind, label: string): UsageBoxItem => {
      const pMap = platformTracking.byPlatformStats.get(plat)!;
      let totalDevices = 0;
      const versionSet = new Set<string>();
      const rows: UsageBoxRow[] = Array.from(pMap.entries())
        .map(([sid, st]) => {
          const shop = shops.find((s) => s.id === sid)!;
          totalDevices += st.count;
          st.versions.forEach((v) => versionSet.add(v));
          return toUsageRow(shop, st.count, undefined, st.last);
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
        countLabel: 'Devices',
        rows,
      };
    };

    const untrackedRows: UsageBoxRow[] = shops
      .filter((s) => !platformTracking.trackedShopIdsAll.has(s.id))
      .map((s) => toUsageRow(s, 0))
      .sort((a, b) => {
        const bt = b.last ? new Date(b.last).getTime() : 0;
        const at = a.last ? new Date(a.last).getTime() : 0;
        return bt - at || a.name.localeCompare(b.name);
      });

    // App Version tracking across all shops (from real device_push_tokens)
    const versionGroups = new Map<
      string,
      Map<string, { count: number; last: string | null }>
    >();
    const shopIdSetForVersions = new Set(shops.map((s) => s.id));
    (auxData.deviceTokens || []).forEach((tok: any) => {
      const rawVer = String(tok?.app_version || '').trim();
      const verKey = rawVer ? `v${rawVer.replace(/^v/i, '')}` : 'Unknown version';
      const ts = tok?.last_seen_at || tok?.created_at || null;
      if (!inDateRange(ts, activeFrom, activeTo)) return;

      const candidateShopIds: string[] = [];
      const directSid = String(tok?.shop_id || '').trim();
      if (directSid && shopIdSetForVersions.has(directSid)) {
        candidateShopIds.push(directSid);
      }
      const pid = String(tok?.profile_id || '').trim();
      if (pid) {
        (shopIdsByUserId.get(pid) || []).forEach((sid) => {
          if (shopIdSetForVersions.has(sid) && !candidateShopIds.includes(sid)) {
            candidateShopIds.push(sid);
          }
        });
      }

      candidateShopIds.forEach((sid) => {
        if (!versionGroups.has(verKey)) versionGroups.set(verKey, new Map());
        const sm = versionGroups.get(verKey)!;
        const prev = sm.get(sid) || { count: 0, last: null };
        const nextLast =
          ts && (!prev.last || new Date(ts).getTime() > new Date(prev.last).getTime())
            ? ts
            : prev.last;
        sm.set(sid, { count: prev.count + 1, last: nextLast });
      });
    });

    const appVersionItems: UsageBoxItem[] = Array.from(versionGroups.entries())
      .sort(([a], [b]) => {
        if (a === 'Unknown version') return 1;
        if (b === 'Unknown version') return -1;
        return b.localeCompare(a, undefined, { numeric: true });
      })
      .map(([verLabel, sm]) => {
        let totalDevices = 0;
        const rows: UsageBoxRow[] = Array.from(sm.entries())
          .map(([sid, st]) => {
            const s = shops.find((sh) => sh.id === sid);
            if (!s) return null;
            totalDevices += st.count;
            return toUsageRow(s, st.count, verLabel, st.last);
          })
          .filter((r): r is UsageBoxRow => Boolean(r))
          .sort((a, b) => {
            const bt = b.last ? new Date(b.last).getTime() : 0;
            const at = a.last ? new Date(a.last).getTime() : 0;
            return bt - at || b.count - a.count || a.name.localeCompare(b.name);
          });
        return {
          key: `app_version_${verLabel.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
          label: verLabel,
          users: rows.length,
          note: `${totalDevices.toLocaleString('en-IN')} ${totalDevices === 1 ? 'device' : 'devices'}`,
          countLabel: 'Devices',
          rows,
        };
      });

    appVersionItems.push({
      key: 'app_version_untracked',
      label: 'Not tracked yet',
      users: untrackedRows.length,
      note: 'No device version recorded',
      countLabel: 'Devices',
      rows: untrackedRows,
    });

    // Payment management & engagement helper sets
    const upiRecords = [
      ...windowBills
        .filter((b) => {
          const m = String(b.payment_mode || '').toLowerCase();
          return m.includes('upi') || m.includes('gpay') || m.includes('online');
        })
        .map((b) => ({
          shop_id: b.shop_id,
          ts: (b as any).issued_at || b.completed_at || b.created_at,
        })),
      ...windowPayments
        .filter((p) => {
          const m = String(p.method || p.payment_method || '').toLowerCase();
          return m.includes('upi') || m.includes('gpay') || m.includes('online');
        })
        .map((p) => ({ shop_id: p.shop_id, ts: p.created_at })),
    ];

    const creditDueRecords: Array<{ shop_id?: string | null; ts?: string | null }> = [];
    windowPendingPayments.forEach((pp: any) => {
      if (String(pp?.status || '').toLowerCase() === 'cancelled') return;
      const rem = Math.max(0, Number(pp?.amount_due || 0) - Number(pp?.amount_paid || 0));
      if (rem > 0) {
        creditDueRecords.push({ shop_id: pp.shop_id, ts: pp.created_at });
      }
    });
    windowBills.forEach((b) => {
      if (Number(b.pending_amount || 0) > 0) {
        creditDueRecords.push({
          shop_id: b.shop_id,
          ts: (b as any).issued_at || b.completed_at || b.created_at,
        });
      }
    });

    const pushEngagedRecords = (auxData.deviceTokens || [])
      .filter((tok: any) => tok?.is_active !== false && tok?.shop_id)
      .map((tok: any) => ({
        shop_id: tok.shop_id,
        ts: tok.last_seen_at || tok.created_at,
      }));

    const outreachRecords = [
      ...supportMessages.map((m) => ({ shop_id: m.shop_id, ts: m.created_at })),
      ...adminResponses.map((r) => ({ shop_id: r.shop_id, ts: r.created_at })),
    ].filter((r) => Boolean(r.shop_id));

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
            countLabel: 'Devices',
            rows: untrackedRows,
          },
        ],
      },
      {
        title: 'App versions',
        caption: 'Installed app version distribution across registered Counter365 shops.',
        items: appVersionItems,
      },
      {
        title: 'Customer onboarding',
        caption: 'Registration completion and first-bill activation funnel across shops & signups.',
        items: [
          {
            key: 'onboarding_active',
            label: 'Onboarded & active',
            users: onboardingSummary.activeRows.length,
            note: 'Completed setup · creating bills',
            countLabel: 'Bills',
            rows: onboardingSummary.activeRows,
          },
          {
            key: 'onboarding_idle',
            label: 'Onboarded & idle',
            users: onboardingSummary.idleRows.length,
            note: 'Setup complete · 0 bills created yet',
            countLabel: 'Bills',
            rows: onboardingSummary.idleRows,
          },
          {
            key: 'onboarding_pending',
            label: 'Onboarding pending',
            users: onboardingSummary.pendingRows.length,
            note:
              onboardingSummary.otpDropoffsCount > 0
                ? `Incomplete setup + ${onboardingSummary.otpDropoffsCount} OTP drop-offs`
                : 'Incomplete shop details or unlinked signup',
            countLabel: 'Bills',
            rows: onboardingSummary.pendingRows,
          },
        ],
      },
      {
        title: 'Customer score',
        caption: '0–100 engagement health score from recency (35), frequency (35), and billing depth (30).',
        items: [
          {
            key: 'score_high',
            label: 'Highly engaged (70–100)',
            users: customerScoreData.highly_engaged.length,
            note: 'Frequent billing & recent usage',
            countLabel: 'Score',
            rows: customerScoreData.highly_engaged,
          },
          {
            key: 'score_moderate',
            label: 'Moderately engaged (40–69)',
            users: customerScoreData.moderately_engaged.length,
            note: 'Regular setup & growing usage',
            countLabel: 'Score',
            rows: customerScoreData.moderately_engaged,
          },
          {
            key: 'score_risk',
            label: 'At risk (15–39)',
            users: customerScoreData.at_risk.length,
            note: 'Low frequency or cooling activity',
            countLabel: 'Score',
            rows: customerScoreData.at_risk,
          },
          {
            key: 'score_inactive',
            label: 'Inactive (0–14)',
            users: customerScoreData.inactive.length,
            note: 'No recent bills or setup idle',
            countLabel: 'Score',
            rows: customerScoreData.inactive,
          },
        ],
      },
      {
        title: 'Core billing & sales',
        caption: 'Shops creating bills, menu items, customers, payments, and khata dues in the selected period.',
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
          buildSectionItemFromRecords(
            'pending_payments',
            'Pending dues / Khata',
            `${windowPendingPayments.length.toLocaleString('en-IN')} ledger entries`,
            windowPendingPayments.map((pp: any) => ({
              shop_id: pp.shop_id,
              ts: pp.created_at || pp.settled_at,
            }))
          ),
        ],
      },
      {
        title: 'Operations & features',
        caption: 'Expenses, cash registers, vendors, team staff, and POS hardware/tax settings.',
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
            `${mergedTeamRecords.length.toLocaleString('en-IN')} team members`,
            mergedTeamRecords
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
        title: 'Payment management, plans & engagement',
        caption: 'Pro subscriptions, 100-bill free quota, UPI/credit payment modes, push reach & outreach.',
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
            'Free shops with 80–99 bills',
            (s) => {
              const cnt = shopActivityMaps.billsCountAll.get(s.id) || 0;
              return !shopMetaMap.get(s.id)?.isPro && cnt >= 80 && cnt < 100;
            }
          ),
          makeFlagItem(
            'quota_reached',
            '100 quota reached',
            'Free shops with 100+ bills',
            (s) =>
              !shopMetaMap.get(s.id)?.isPro &&
              (shopActivityMaps.billsCountAll.get(s.id) || 0) >= 100
          ),
          makeFlagItem(
            'zero_bills',
            'Zero bills',
            'No bills created yet',
            (s) => (shopActivityMaps.billsCountAll.get(s.id) || 0) === 0
          ),
          buildSectionItemFromRecords(
            'upi_payments',
            'UPI / Online pay',
            `${upiRecords.length.toLocaleString('en-IN')} UPI transactions`,
            upiRecords
          ),
          buildSectionItemFromRecords(
            'credit_dues_open',
            'Credit dues open',
            `${creditDueRecords.length.toLocaleString('en-IN')} open due records`,
            creditDueRecords
          ),
          buildSectionItemFromRecords(
            'push_engaged',
            'Push reachable',
            `${pushEngagedRecords.length.toLocaleString('en-IN')} active push tokens`,
            pushEngagedRecords
          ),
          buildSectionItemFromRecords(
            'outreach_logged',
            'Support & CRM calls',
            `${outreachRecords.length.toLocaleString('en-IN')} logged interactions`,
            outreachRecords
          ),
        ],
      },
    ];
  }, [
    shops,
    shopMetaMap,
    platformTracking,
    onboardingSummary,
    customerScoreData,
    buildSectionItemFromRecords,
    windowBills,
    windowMenuItems,
    windowCategories,
    windowCustomers,
    windowPayments,
    windowPendingPayments,
    windowExpenses,
    windowCashSessions,
    windowVendors,
    mergedTeamRecords,
    auxData.deviceTokens,
    supportMessages,
    adminResponses,
    shopActivityMaps,
    toUsageRow,
  ]);

  // Top 4 KPI boxes — Registered shops includes genuine shops + OTP-verified incomplete registrations (never OTP drop-offs)
  const kpiBoxes = useMemo<Record<string, UsageBoxItem>>(() => {
    const existingIds = new Set(shops.map((s) => s.id));
    const verifiedIncompleteRows = onboardingSummary.pendingRows.filter(
      (r) => !existingIds.has(r.id) && r.subtitleTag !== 'OTP drop-off'
    );
    const allShopRows = [
      ...shops.map((s) => toUsageRow(s)),
      ...verifiedIncompleteRows,
    ].sort((a, b) => {
      const bt = b.last ? new Date(b.last).getTime() : 0;
      const at = a.last ? new Date(a.last).getTime() : 0;
      return bt - at || b.count - a.count || a.name.localeCompare(b.name);
    });

    const activeRows = shopActivityMaps.activeShops
      .map((s) => toUsageRow(s, shopActivityMaps.billsCountAll.get(s.id) || 0, 'Active user'))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const rarelyActiveRows = shopActivityMaps.rarelyActiveShops
      .map((s) => toUsageRow(s, shopActivityMaps.billsCountAll.get(s.id) || 0, 'Rarely active'))
      .sort((a, b) => {
        const bt = b.last ? new Date(b.last).getTime() : 0;
        const at = a.last ? new Date(a.last).getTime() : 0;
        return bt - at || a.name.localeCompare(b.name);
      });

    return {
      registered_shops: {
        key: 'registered_shops',
        label: 'Registered shops',
        users: allShopRows.length,
        note: 'All registered shops & OTP-verified incomplete registrations',
        countLabel: 'Bills',
        rows: allShopRows,
      },
      active_users: {
        key: 'active_users',
        label: 'Active users',
        users: activeRows.length,
        note: 'Regular billing & recent activity (last 30d)',
        countLabel: 'Bills',
        rows: activeRows,
      },
      rarely_active: {
        key: 'rarely_active',
        label: 'Rarely active',
        users: rarelyActiveRows.length,
        note: 'Low bill volume or quiet 30+ days',
        countLabel: 'Bills',
        rows: rarelyActiveRows,
      },
    };
  }, [shops, onboardingSummary.pendingRows, shopActivityMaps, toUsageRow]);

  // Top 4 KPI Cards
  const kpis = useMemo(() => {
    const registeredTotal = kpiBoxes.registered_shops.users ?? shops.length;
    const proCount = shops.filter((s) => shopMetaMap.get(s.id)?.isPro).length;
    const nearing100Count = shops.filter(
      (s) =>
        !shopMetaMap.get(s.id)?.isPro &&
        (shopActivityMaps.billsCountAll.get(s.id) || 0) >= 80
    ).length;

    const totalClicks =
      windowBills.length +
      windowCustomers.length +
      windowPayments.length +
      windowMenuItems.length +
      windowExpenses.length +
      windowCashSessions.length;

    return [
      {
        boxKey: 'registered_shops',
        label: 'Registered shops',
        value: registeredTotal.toLocaleString('en-IN'),
        sub: `${proCount} Pro · ${nearing100Count} nearing 100 · Click to list`,
      },
      {
        boxKey: 'active_users',
        label: 'Active users',
        value: shopActivityMaps.activeShops.length.toLocaleString('en-IN'),
        sub: 'Regular usage (2+ bills / recent 30d)',
      },
      {
        boxKey: 'rarely_active',
        label: 'Rarely active',
        value: shopActivityMaps.rarelyActiveShops.length.toLocaleString('en-IN'),
        sub: 'Idle, 0–1 bills, or quiet 30+ days',
      },
      {
        boxKey: 'bills',
        label: 'Total activity',
        value: totalClicks.toLocaleString('en-IN'),
        sub: 'Bills, customers, payments, menu & expenses',
      },
    ];
  }, [
    shops,
    shopMetaMap,
    shopActivityMaps,
    windowBills,
    windowCustomers,
    windowPayments,
    windowMenuItems,
    windowExpenses,
    windowCashSessions,
  ]);

  // Selected box drawer data (KPI list OR Usage by section list)
  const activeBox = useMemo<UsageBoxItem | null>(() => {
    if (!selectedBoxKey) return null;
    if (kpiBoxes[selectedBoxKey]) return kpiBoxes[selectedBoxKey];
    for (const sec of sections) {
      const found = sec.items.find((i) => i.key === selectedBoxKey);
      if (found) return found;
    }
    return null;
  }, [sections, kpiBoxes, selectedBoxKey]);

  const filteredDrawerRows = useMemo(() => {
    if (!activeBox) return [];
    const q = drawerSearch.trim().toLowerCase();
    if (!q) return activeBox.rows;
    return activeBox.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.ownerName || '').toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q)
    );
  }, [activeBox, drawerSearch]);

  const drawerTotalPages = Math.max(1, Math.ceil(filteredDrawerRows.length / ROWS_PER_PAGE));
  const safeDrawerPage = Math.min(drawerPage, drawerTotalPages);
  const drawerRows = useMemo(() => {
    const start = (safeDrawerPage - 1) * ROWS_PER_PAGE;
    return filteredDrawerRows.slice(start, start + ROWS_PER_PAGE);
  }, [filteredDrawerRows, safeDrawerPage]);

  // Chart tab monthly series (chronological, oldest -> newest from launch month Oct 2026+)
  const chartMonthsChrono = useMemo(() => [...monthOptions].reverse(), [monthOptions]);
  const chartLabels = useMemo(() => chartMonthsChrono.map((m) => m.label), [chartMonthsChrono]);

  const countUniqueShopsByMonth = useCallback(
    (records: Array<{ shop_id?: string | null; ts?: string | null }>) =>
      chartMonthsChrono.map((m) => {
        const set = new Set<string>();
        records.forEach((r) => {
          if (r.shop_id && toIstYearMonthSafe(r.ts) === m.id) set.add(r.shop_id);
        });
        return set.size;
      }),
    [chartMonthsChrono]
  );

  const handleOpenDrawerKey = (boxKey: string) => {
    setTab('data');
    setSelectedBoxKey((prev) => (prev === boxKey ? null : boxKey));
    setDrawerPage(1);
    setDrawerSearch('');
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([Promise.resolve(onRefresh?.()), loadAux(), loadStoreSummary(true)]);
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
      {/* 1. Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-black m-0">Overview</h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Live shop activity, onboarding funnel, customer score, and feature adoption ({rangeLabel})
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

            {isAdminOrSuperAdmin && (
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
            )}
          </div>
        </div>
      </header>

      {/* 2. Top 5 Clickable KPI Cards (Registered shops, Active users, Rarely active, Total activity, Store downloads) */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((cell) => {
          const isSelected = selectedBoxKey === cell.boxKey;
          return (
            <button
              key={cell.label}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleOpenDrawerKey(cell.boxKey)}
              className={`text-left rounded-xl border p-5 transition-all cursor-pointer hover:-translate-y-0.5 ${
                isSelected
                  ? 'border-black bg-neutral-50 shadow-xs'
                  : 'border-neutral-200 bg-white hover:border-black'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-black">{cell.label}</span>
                <span className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">
                  {isSelected ? 'Viewing' : 'View list'}
                </span>
              </div>
              <div className="text-3xl font-bold tracking-tight text-black mt-1 tabular-nums">
                {cell.value}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1 truncate">{cell.sub}</div>
            </button>
          );
        })}

        {/* 5th Card: Store downloads (Play Store + App Store), clicks through to Store Downloads view */}
        <button
          type="button"
          onClick={() => onNavigate?.('store_downloads')}
          title="Open Store Downloads & Acquisition Breakdown"
          className="text-left rounded-xl border border-neutral-200 bg-white p-5 transition-all cursor-pointer hover:-translate-y-0.5 hover:border-black flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-black">Store downloads</span>
            <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
          </div>

          <div className="grid grid-cols-2 divide-x divide-neutral-200 mt-3">
            <div className="pr-3">
              <div className="flex items-center gap-1.5 text-xl font-bold tracking-tight text-black tabular-nums">
                <img
                  src="/assets/play-store-icon.png"
                  alt="Play Store"
                  className="w-4 h-4 object-contain shrink-0"
                />
                <span>
                  {storeDownloadsSummary.loaded
                    ? storeDownloadsSummary.playInstalls.toLocaleString('en-IN')
                    : '—'}
                </span>
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">Play Store</div>
            </div>

            <div className="pl-3">
              <div className="flex items-center gap-1.5 text-xl font-bold tracking-tight text-black tabular-nums">
                <img
                  src="/assets/app-store-icon.png"
                  alt="App Store"
                  className="w-4 h-4 object-contain shrink-0"
                />
                <span>
                  {storeDownloadsSummary.loaded
                    ? storeDownloadsSummary.appStoreDownloads.toLocaleString('en-IN')
                    : '—'}
                </span>
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">App Store</div>
            </div>
          </div>
        </button>
      </section>

      {/* 3. Usage by Section */}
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
              Platforms, onboarding stages, customer score, operations &amp; payment engagement (IST).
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
              Shops per month in IST starting from launch (Oct 2026).{' '}
              {chartLabels[chartLabels.length - 1] || 'Current month'} is still in progress.
            </p>

            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
              <ChartCard
                title="New shops registered"
                unit="shops"
                months={chartLabels}
                values={chartMonthsChrono.map(
                  (m) => shops.filter((s) => toIstYearMonthSafe(s.created_at) === m.id).length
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
                  title="Pending dues"
                  unit="shops"
                  months={chartLabels}
                  values={countUniqueShopsByMonth(
                    (auxData.pendingPayments || []).map((pp: any) => ({
                      shop_id: pp.shop_id,
                      ts: pp.created_at || pp.settled_at,
                    }))
                  )}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col min-[1100px]:flex-row items-start gap-4">
            <div className="w-full flex-1 min-w-0 space-y-5">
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
                          : 'grid gap-2 grid-cols-[repeat(auto-fill,minmax(170px,1fr))]'
                      }
                    >
                      {section.items.map((item) => {
                        const isSelected = selectedBoxKey === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleOpenDrawerKey(item.key)}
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
                                view === 'list' ? 'w-52' : ''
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
              <div className="bg-white w-full min-[1100px]:w-[32rem] min-[1100px]:sticky min-[1100px]:top-4 shrink-0 rounded-lg border border-neutral-200 overflow-hidden shadow-xs">
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-neutral-200 bg-neutral-50/70">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-black m-0 truncate">
                      {activeBox.label} ({filteredDrawerRows.length.toLocaleString('en-IN')})
                    </h3>
                    <p className="text-[10.5px] text-neutral-500 m-0 truncate">
                      Click any shop row to inspect complete registered shop details
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close shop list"
                    onClick={() => setSelectedBoxKey(null)}
                    className="p-1 text-neutral-500 hover:text-black cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {activeBox.rows.length > 0 && (
                  <div className="px-3 py-2 border-b border-neutral-100 bg-white">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={drawerSearch}
                        onChange={(e) => {
                          setDrawerSearch(e.target.value);
                          setDrawerPage(1);
                        }}
                        placeholder="Search shop, owner, phone, city..."
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-neutral-200 rounded-md focus:outline-none focus:border-black"
                      />
                    </div>
                  </div>
                )}

                {drawerRows.length === 0 ? (
                  <p className="p-4 text-xs text-neutral-500 m-0">No shops match this filter.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-[10px] uppercase tracking-wide text-neutral-500 border-b border-neutral-100">
                        <tr>
                          <th className="text-left font-semibold px-3 py-2">Shop</th>
                          <th className="text-left font-semibold px-2 py-2">Platform</th>
                          <th className="text-right font-semibold px-2 py-2">
                            {activeBox.countLabel || 'Times'}
                          </th>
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
                                <button type="button" className="font-semibold text-left text-black cursor-pointer">
                                  {row.name}
                                </button>
                              </span>
                              <span className="block text-[11px] text-neutral-500">
                                {[row.ownerName, row.phone, row.city].filter(Boolean).join(' · ') || '—'}
                              </span>
                              {row.subtitleTag && (
                                <span className="inline-block mt-0.5 text-[10px] text-neutral-600 bg-neutral-100 px-1.5 py-0.2 rounded">
                                  {row.subtitleTag}
                                </span>
                              )}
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
                              {row.count || '0'}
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
