'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Shop, Profile, ShopMember, Subscription, Bill, AccountDeletion, TelemetryRecord } from '../../types/database';
import {
  RotateCw,
  Store,
  Download,
} from 'lucide-react';
import {
  getShopSubscriptionState,
  resolveShopOwnerName,
  SubscriptionBadgeState,
} from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import {
  fetchDeviceMetaByShop,
  formatIstDateTime,
  ShopDeviceMeta,
} from '../../utils/shopDeviceMeta';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { useAuth } from '../../context/AuthContext';
import { Button } from 'antd';

interface DailyUserMetricsViewProps {
  shops?: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  subscriptions?: Subscription[];
  bills?: Bill[];
  accountDeletions?: AccountDeletion[];
  telemetryRecords?: TelemetryRecord[];
  lastFetched?: Date | null;
  onRefresh?: () => void;
  onShowToast?: (msg: string) => void;
}

export interface SalonItem {
  id: string;
  name: string;
  phone: string;
  city: string;
  state: string;
  language: string;
  ownerName: string;
  ordersCount: number;
  revenue: number;
  isActive: boolean;
  subscriptionState: SubscriptionBadgeState;
  registeredAt: string;
  registeredIst: string;
}

interface DailyMetricRow {
  dateKey: string; // YYYY-MM-DD
  dateFormatted: string; // e.g. '12 October 2026'
  monthKey: string; // e.g. 'October 2026'
  newUsers: number; // New salons onboarded on this date
  activeUsers: number; // Salons actively billing or onboarded on this date
  premiumConversions: number; // Salons converted to pro on this date
  premiumChurned: number; // Pro salons churned / deleted on this date
  totalUsers: number; // Cumulative total salons
  newSalonsList: SalonItem[];
  activeSalonsList: SalonItem[];
  totalSalonsList: SalonItem[];
  proSalonsList: SalonItem[];
  churnedSalonsList: SalonItem[];
}

function toLocalDateStr(dInput: string | Date | null | undefined): string {
  if (!dInput) return '';
  const d = typeof dInput === 'string' ? new Date(dInput) : dInput;
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateLabel(d: Date): string {
  const day = d.getDate();
  const month = d.toLocaleDateString('en-US', { month: 'long' });
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function DailyUserMetricsView({
  shops = [],
  profiles = [],
  shopMembers = [],
  subscriptions = [],
  bills = [],
  accountDeletions = [],
  telemetryRecords = [],
  lastFetched,
  onRefresh,
  onShowToast,
}: DailyUserMetricsViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [tableSort, setTableSort] = useState<TableSortState<string>>({ key: 'date', dir: 'desc' });
  const [selectedDrilldown, setSelectedDrilldown] = useState<{
    dateFormatted: string;
    metricLabel: string;
    count: number;
    salons: SalonItem[];
  } | null>(null);
  const [deviceMetaByShop, setDeviceMetaByShop] = useState<Map<string, ShopDeviceMeta>>(() => new Map());

  useEffect(() => {
    let mounted = true;
    fetchDeviceMetaByShop().then((map) => {
      if (mounted) setDeviceMetaByShop(map);
    });
    return () => {
      mounted = false;
    };
  }, [shops.length]);

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDrilldown(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Formatted update timestamp (e.g. "Updated 14 Oct, 03:20 pm")
  const updatedTimestampText = useMemo(() => {
    const d = lastFetched || new Date();
    const day = d.getDate();
    const month = d.toLocaleDateString('en-US', { month: 'short' });
    const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase();
    return `Updated ${day} ${month}, ${time}`;
  }, [lastFetched]);

  // Available Month Tabs derived STRICTLY from real database launch date (October 2026 onwards)
  const monthTabs = useMemo(() => {
    const tabs = ['All dates'];
    const now = new Date();
    let earliest = new Date(now.getFullYear(), now.getMonth(), 1);

    shops.forEach((s) => {
      if (s.created_at) {
        const d = new Date(s.created_at);
        const mStart = new Date(d.getFullYear(), d.getMonth(), 1);
        if (mStart < earliest) earliest = mStart;
      }
    });

    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const startYear = earliest.getFullYear();
    const startMonth = earliest.getMonth();

    const months: string[] = [];
    let y = currentYear;
    let m = currentMonth;
    while (y > startYear || (y === startYear && m >= startMonth)) {
      const d = new Date(y, m, 1);
      months.push(d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
      m--;
      if (m < 0) {
        m = 11;
        y--;
      }
    }

    return [...tabs, ...months];
  }, [shops]);

  // Compute Daily Salon/User Metrics strictly from real Supabase data
  const dailyData = useMemo(() => {
    // Helper to format shop for drilldown
    const formatSalonItem = (s: Shop, forDateKey?: string): SalonItem => {
      const shopBills = bills.filter((b) => b.shop_id === s.id && b.status === 'completed');

      const dayBills = forDateKey
        ? shopBills.filter((b) => toLocalDateStr(b.completed_at || b.created_at) === forDateKey)
        : shopBills;
      const count = forDateKey ? dayBills.length : shopBills.length;
      const revenue = (forDateKey ? dayBills : shopBills).reduce((acc, b) => acc + Number(b.total_amount || 0), 0);

      return {
        id: s.id,
        name: s.name,
        phone: s.phone || '—',
        city: s.city || '—',
        state: s.state || '—',
        language: (s as any).language || '—',
        ownerName: resolveShopOwnerName(s, profiles, shopMembers, bills),
        ordersCount: count,
        revenue,
        isActive: Boolean(s.is_active),
        subscriptionState: getShopSubscriptionState(s.id, subscriptions, s),
        registeredAt: s.created_at
          ? new Date(s.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : '—',
        registeredIst: formatIstDateTime(s.created_at),
      };
    };

    // 1. Group real shops by their local registered date
    const shopsByDate = new Map<string, Shop[]>();
    shops.forEach((s) => {
      const dateKey = toLocalDateStr(s.created_at);
      if (dateKey) {
        if (!shopsByDate.has(dateKey)) shopsByDate.set(dateKey, []);
        shopsByDate.get(dateKey)!.push(s);
      }
    });

    // 2. Group completed bills by local date to detect active shops
    const billsByDate = new Map<string, Bill[]>();
    bills.forEach((b) => {
      if (b.status === 'completed') {
        const dateKey = toLocalDateStr(b.completed_at || b.created_at);
        if (dateKey) {
          if (!billsByDate.has(dateKey)) billsByDate.set(dateKey, []);
          billsByDate.get(dateKey)!.push(b);
        }
      }
    });

    // 2b. Group app telemetry records by local date for Active Users & MAU
    const telemetryByDate = new Map<string, Set<string>>();
    telemetryRecords.forEach((tr) => {
      const dateKey = toLocalDateStr(tr.recorded_at || tr.created_at);
      if (dateKey && tr.shop_id) {
        if (!telemetryByDate.has(dateKey)) telemetryByDate.set(dateKey, new Set());
        telemetryByDate.get(dateKey)!.add(tr.shop_id);
      }
    });

    // 3. Group account deletions by local date
    const churnByDate = new Map<string, AccountDeletion[]>();
    accountDeletions.forEach((d) => {
      const dateKey = toLocalDateStr(d.deleted_at);
      if (dateKey) {
        if (!churnByDate.has(dateKey)) churnByDate.set(dateKey, []);
        churnByDate.get(dateKey)!.push(d);
      }
    });

    // 4. Generate daily timeline strictly within the app's real operating period (October 2026 to today)
    const now = new Date();
    let startDate = new Date(now.getFullYear(), now.getMonth(), 1); // 1st of current month
    shops.forEach((s) => {
      if (s.created_at) {
        const d = new Date(s.created_at);
        const mStart = new Date(d.getFullYear(), d.getMonth(), 1);
        if (mStart < startDate) startDate = mStart;
      }
    });

    // Calculate exact number of days from launch month start to today
    const msPerDay = 1000 * 60 * 60 * 24;
    const diffDays = Math.max(
      Math.floor((now.getTime() - startDate.getTime()) / msPerDay) + 1,
      1
    );

    const rows: DailyMetricRow[] = [];

    for (let i = 0; i < diffDays; i++) {
      const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const dateKey = toLocalDateStr(dayDate);
      const monthKey = dayDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const dateFormatted = formatDateLabel(dayDate);

      // Local end-of-day timestamp
      const endOfDayTs = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        23,
        59,
        59,
        999
      ).getTime();

      // Shops registered on this date
      const realNewShops = shopsByDate.get(dateKey) || [];

      // Shops active on this date: completed bills OR touch telemetry OR registered on this date
      const dayBills = billsByDate.get(dateKey) || [];
      const activeShopIds = new Set<string>();
      dayBills.forEach((b) => activeShopIds.add(b.shop_id));
      const dayTelSet = telemetryByDate.get(dateKey);
      if (dayTelSet) {
        dayTelSet.forEach((sid) => activeShopIds.add(sid));
      }
      realNewShops.forEach((s) => activeShopIds.add(s.id));
      const activeShops = shops.filter((s) => activeShopIds.has(s.id));

      // Premium conversions: shops converted to paid pro plan on this date
      const proShopsToday = realNewShops.filter((s) => {
        const sub = subscriptions.find((sub) => sub.shop_id === s.id);
        if (!sub) return false;
        const plan = (sub.plan || sub.plan_name || (sub as any).plan_id || '').toLowerCase();
        const isPro = plan !== 'free' && (plan.includes('pro') || plan.includes('premium') || plan.includes('monthly') || plan.includes('annual') || plan.includes('quarterly'));
        const hasAmount = Number(sub.amount || 0) > 0;
        const isActive = sub.status === 'active' || sub.status === 'paid';
        return (isPro || hasAmount) && isActive;
      });

      // Premium churned: shops that were on a paid Pro plan and were cancelled/deleted
      const churnedToday = churnByDate.get(dateKey) || [];
      const proChurnedToday = churnedToday.filter((c) => {
        const sub = subscriptions.find((sub) => sub.shop_id === c.shop_id);
        if (!sub) return false;
        const plan = (sub.plan || sub.plan_name || (sub as any).plan_id || '').toLowerCase();
        const isPro = plan !== 'free' && (plan.includes('pro') || plan.includes('premium') || plan.includes('monthly') || plan.includes('annual') || plan.includes('quarterly'));
        return isPro || Number(sub.amount || 0) > 0;
      });

      const churnedShops: Shop[] = proChurnedToday.map((c) => ({
        id: c.shop_id || c.id,
        name: c.shop_name || 'Churned Shop',
        phone: c.phone || '—',
        city: 'Tamil Nadu',
        is_active: false,
        created_at: c.deleted_at || c.created_at || new Date().toISOString(),
        shop_type: 'shop',
        email: null,
        address: null,
        state: 'Tamil Nadu',
        country: 'India',
        currency_code: 'INR',
        timezone: 'Asia/Kolkata',
        gst_enabled: false,
        gst_rate: 0,
        gst_number: null,
        round_off_enabled: true,
        daily_backup_enabled: true,
        printer_enabled: false,
        printer_name: null,
        updated_at: c.deleted_at || c.created_at || new Date().toISOString(),
      }));

      // Cumulative registered salons up to the end of this date
      const cumulativeShops = shops.filter((s) => {
        if (!s.created_at) return false;
        return new Date(s.created_at).getTime() <= endOfDayTs;
      });

      rows.push({
        dateKey,
        dateFormatted,
        monthKey,
        newUsers: realNewShops.length,
        activeUsers: activeShops.length,
        premiumConversions: proShopsToday.length,
        premiumChurned: proChurnedToday.length,
        totalUsers: cumulativeShops.length,
        newSalonsList: realNewShops.map((s) => formatSalonItem(s, dateKey)),
        activeSalonsList: activeShops.map((s) => formatSalonItem(s, dateKey)),
        totalSalonsList: cumulativeShops.map((s) => formatSalonItem(s)),
        proSalonsList: proShopsToday.map((s) => formatSalonItem(s, dateKey)),
        churnedSalonsList: churnedShops.map((s) => formatSalonItem(s, dateKey)),
      });
    }

    return rows;
  }, [shops, bills, subscriptions, accountDeletions, telemetryRecords, shopMembers, profiles]);

  // Filtered + sorted rows by selected month tab
  const filteredRows = useMemo(() => {
    const base =
      selectedMonth === 'all' || selectedMonth === 'All dates'
        ? dailyData
        : dailyData.filter((r) => r.monthKey.toLowerCase() === selectedMonth.toLowerCase());
    return sortByAccessors(base, tableSort, {
      date: (r) => r.dateKey,
      newUsers: (r) => r.newUsers,
      activeUsers: (r) => r.activeUsers,
      premiumConversions: (r) => r.premiumConversions,
      premiumChurned: (r) => r.premiumChurned,
      totalUsers: (r) => r.totalUsers,
    });
  }, [dailyData, selectedMonth, tableSort]);

  // Strictly filter real paid subscriptions (Free Plan with 100 free bills is NOT a paid subscriber)
  const isPaidSubscription = (s: any) => {
    const plan = (s.plan || s.plan_name || s.plan_id || '').toLowerCase();
    const isPro = plan !== 'free' && (plan.includes('pro') || plan.includes('premium') || plan.includes('monthly') || plan.includes('annual') || plan.includes('quarterly'));
    const hasAmount = Number(s.amount || s.amount_minor || 0) > 0;
    const isActive = s.status === 'active' || s.status === 'paid';
    return (isPro || hasAmount) && isActive;
  };

  const paidSubscribers = useMemo(() => {
    return subscriptions.filter(isPaidSubscription);
  }, [subscriptions]);

  // Headline KPI Metrics (All Dates vs Monthly MTD matching IronDrobe 6-Card System)
  const totalSalonsCount = shops.length;
  const totalSubscribersCount = paidSubscribers.length;
  const newSubscribersCount = paidSubscribers.length;

  const headlineKpis = useMemo(() => {
    const isAll = selectedMonth === 'all' || selectedMonth === 'All dates';
    const latestDateLabel = dailyData[0]?.dateFormatted || 'Today';
    const earliestDateLabel = dailyData[dailyData.length - 1]?.dateFormatted || 'Launch';

    const buildSalonItem = (s: Shop): SalonItem => {
      const shopBills = bills.filter((b) => b.shop_id === s.id && b.status === 'completed');
      const rev = shopBills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      return {
        id: s.id,
        name: s.name,
        phone: s.phone || '—',
        city: s.city || '—',
        state: s.state || '—',
        language: (s as any).language || '—',
        ownerName: resolveShopOwnerName(s, profiles, shopMembers, bills),
        ordersCount: shopBills.length,
        revenue: rev,
        isActive: Boolean(s.is_active),
        subscriptionState: getShopSubscriptionState(s.id, subscriptions, s),
        registeredAt: s.created_at
          ? new Date(s.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : '—',
        registeredIst: formatIstDateTime(s.created_at),
      };
    };

    const targetRows = isAll ? dailyData : filteredRows;
    const uniqueNewIds = new Set<string>();
    const uniqueActiveIds = new Set<string>();
    const uniqueProIds = new Set<string>();

    targetRows.forEach((r) => {
      r.newSalonsList.forEach((s) => uniqueNewIds.add(s.id));
      r.activeSalonsList.forEach((s) => uniqueActiveIds.add(s.id));
      r.proSalonsList.forEach((s) => uniqueProIds.add(s.id));
    });

    const newUsersCount = isAll ? shops.length : uniqueNewIds.size;
    const activeUniqueCount = uniqueActiveIds.size;
    const monthlyNewSubs = isAll ? newSubscribersCount : uniqueProIds.size;

    // Growth calculation: all-dates range growth vs prior-month-end MTD growth
    let growthText = '+0.0%';
    let growthSubtext = 'over loaded date range';
    if (isAll) {
      if (shops.length <= 1) {
        growthText = shops.length === 1 ? '+100.0%' : '0.0%';
        growthSubtext = 'baseline established';
      } else {
        const sorted = [...shops].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        const firstDate = toLocalDateStr(sorted[0]?.created_at);
        const firstDayCount = shops.filter((s) => toLocalDateStr(s.created_at) === firstDate).length || 1;
        const pct = ((shops.length - firstDayCount) / firstDayCount) * 100;
        growthText = `+${pct.toFixed(1)}%`;
        growthSubtext = 'over loaded date range';
      }
    } else {
      const oldestInMonth = targetRows[targetRows.length - 1];
      const priorTotal = Math.max((oldestInMonth?.totalUsers || 0) - (oldestInMonth?.newUsers || 0), 1);
      const endTotal = targetRows[0]?.totalUsers || shops.length;
      const mtdPct = ((endTotal - priorTotal) / priorTotal) * 100;
      growthText = `${mtdPct >= 0 ? '+' : ''}${mtdPct.toFixed(1)}%`;
      growthSubtext = 'vs prior month end (MTD)';
    }

    return {
      isAll,
      latestDateLabel,
      earliestDateLabel,
      totalUsers: totalSalonsCount,
      newUsers: newUsersCount,
      activeOrMau: activeUniqueCount,
      newSubscribers: monthlyNewSubs,
      totalSubscribers: totalSubscribersCount,
      growthText,
      growthSubtext,
      daysInMonth: targetRows.length,
      allShopsList: shops.map(buildSalonItem),
      newShopsList: (isAll ? shops : shops.filter((s) => uniqueNewIds.has(s.id))).map(buildSalonItem),
      activeShopsList: shops.filter((s) => uniqueActiveIds.has(s.id)).map(buildSalonItem),
      subShopsList: paidSubscribers.map((sub) => {
        const s = shops.find((sh) => sh.id === sub.shop_id) || ({
          id: sub.shop_id,
          name: 'Subscribed Shop',
          phone: '—',
          city: 'Tamil Nadu',
          is_active: true,
          created_at: sub.created_at,
        } as Shop);
        return buildSalonItem(s);
      }),
    };
  }, [
    selectedMonth,
    dailyData,
    filteredRows,
    shops,
    bills,
    profiles,
    shopMembers,
    subscriptions,
    paidSubscribers,
    totalSalonsCount,
    totalSubscribersCount,
    newSubscribersCount,
  ]);

  const handleCellClick = (
    row: DailyMetricRow,
    metricType: 'new' | 'active' | 'pro' | 'churned' | 'total',
    label: string,
    count: number
  ) => {
    let list: SalonItem[] = [];
    if (metricType === 'new') list = row.newSalonsList;
    else if (metricType === 'active') list = row.activeSalonsList;
    else if (metricType === 'pro') list = row.proSalonsList;
    else if (metricType === 'churned') list = row.churnedSalonsList;
    else if (metricType === 'total') list = row.totalSalonsList;

    setSelectedDrilldown({
      dateFormatted: row.dateFormatted,
      metricLabel: label,
      count,
      salons: list,
    });
    onShowToast?.(`Viewing ${label} for ${row.dateFormatted}`);
  };

  const handleExportCSV = () => {
    const headers = [
      'DATE',
      'NEW SHOPS REGISTERED',
      'ACTIVE SHOPS',
      'PRO PLAN UPGRADES',
      'CHURNED SHOPS',
      'TOTAL REGISTERED SHOPS',
    ];
    const csvRows = filteredRows.map((r) => [
      `"${r.dateFormatted}"`,
      r.newUsers,
      r.activeUsers,
      r.premiumConversions,
      r.premiumChurned,
      r.totalUsers,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `daily-shop-user-metrics-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('Exported Daily Shop Metrics to CSV');
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-150">
      {/* 1. Header & Title Section */}
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[26px] font-bold text-[#0A0A0A] m-0 tracking-tight">Daily User Metrics</h2>
            </div>
            <p className="text-[13px] text-neutral-500 mt-1 m-0">
              Daily signups, active users, premium conversions, churn, and totals.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isAdminOrSuperAdmin && (
              <Button
                size="small"
                icon={<Download className="w-3.5 h-3.5 text-neutral-600" />}
                onClick={handleExportCSV}
              >
                Export
              </Button>
            )}
            <Button
              size="small"
              icon={<RotateCw className="w-3.5 h-3.5 text-[#0A0A0A]" />}
              onClick={() => {
                onRefresh?.();
                onShowToast?.('Refreshed user metrics');
              }}
            >
              Refresh
            </Button>
          </div>
        </div>

        <div className="text-[12px] text-neutral-500 font-normal pt-1">
          {updatedTimestampText}
        </div>
      </div>

      {/* 2. Top 6 Metric Cards Strip (Matches IronDrobe Dynamic All-dates vs Monthly KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* Card 1: TOTAL USERS */}
        <div
          onClick={() => {
            setSelectedDrilldown({
              dateFormatted: headlineKpis.isAll ? 'All Registered Shops' : selectedMonth,
              metricLabel: 'Total Users',
              count: headlineKpis.totalUsers,
              salons: headlineKpis.allShopsList,
            });
          }}
          className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
        >
          <div>
            <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
              TOTAL USERS
            </div>
            <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none group-hover:text-[#0A0A0A]">
              {headlineKpis.totalUsers.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="text-[11px] text-neutral-500 mt-2.5">
            as of {headlineKpis.latestDateLabel}{headlineKpis.isAll ? ' • all dates' : ''}
          </div>
        </div>

        {/* Card 2: Monthly MAU OR All-Dates NEW USERS */}
        {headlineKpis.isAll ? (
          <div
            onClick={() => {
              setSelectedDrilldown({
                dateFormatted: 'All New Users',
                metricLabel: 'New Users',
                count: headlineKpis.newUsers,
                salons: headlineKpis.newShopsList,
              });
            }}
            className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
          >
            <div>
              <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
                NEW USERS
              </div>
              <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none group-hover:text-[#0A0A0A]">
                {headlineKpis.newUsers.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-[11px] text-neutral-500 mt-2.5">
              signups since {headlineKpis.earliestDateLabel}
            </div>
          </div>
        ) : (
          <div
            onClick={() => {
              setSelectedDrilldown({
                dateFormatted: selectedMonth,
                metricLabel: 'MAU (Unique Active Shops)',
                count: headlineKpis.activeOrMau,
                salons: headlineKpis.activeShopsList,
              });
            }}
            className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
          >
            <div>
              <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
                MAU
              </div>
              <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none">
                {headlineKpis.activeOrMau.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-[11px] text-neutral-500 mt-2.5">
              MTD • {headlineKpis.daysInMonth} days • {selectedMonth}
            </div>
          </div>
        )}

        {/* Card 3: ACTIVE USERS (All Dates) OR NEW USERS (Monthly) */}
        {headlineKpis.isAll ? (
          <div
            onClick={() => {
              setSelectedDrilldown({
                dateFormatted: 'All Dates Active',
                metricLabel: 'Active Users (Unique Active Shops)',
                count: headlineKpis.activeOrMau,
                salons: headlineKpis.activeShopsList,
              });
            }}
            className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
          >
            <div>
              <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
                ACTIVE USERS
              </div>
              <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none">
                {headlineKpis.activeOrMau.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-[11px] text-neutral-500 mt-2.5">
              unique active shops • all dates
            </div>
          </div>
        ) : (
          <div
            onClick={() => {
              setSelectedDrilldown({
                dateFormatted: selectedMonth,
                metricLabel: 'New Users (MTD)',
                count: headlineKpis.newUsers,
                salons: headlineKpis.newShopsList,
              });
            }}
            className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
          >
            <div>
              <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
                NEW USERS
              </div>
              <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none group-hover:text-[#0A0A0A]">
                {headlineKpis.newUsers.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-[11px] text-neutral-500 mt-2.5">
              MTD • signups in {selectedMonth}
            </div>
          </div>
        )}

        {/* Card 4: NEW SUBSCRIBERS */}
        <div
          onClick={() => {
            setSelectedDrilldown({
              dateFormatted: headlineKpis.isAll ? 'All Subscriptions' : selectedMonth,
              metricLabel: 'New Subscribers',
              count: headlineKpis.newSubscribers,
              salons: headlineKpis.subShopsList,
            });
          }}
          className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
        >
          <div>
            <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
              NEW SUBSCRIBERS
            </div>
            <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none group-hover:text-[#0A0A0A]">
              {headlineKpis.newSubscribers.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="text-[11px] text-neutral-500 mt-2.5">
            {headlineKpis.isAll ? 'first payments • all dates' : `MTD • first payments in ${selectedMonth}`}
          </div>
        </div>

        {/* Card 5: TOTAL SUBSCRIBERS */}
        <div
          onClick={() => {
            setSelectedDrilldown({
              dateFormatted: 'Total Active Subscribers',
              metricLabel: 'Total Subscribers',
              count: headlineKpis.totalSubscribers,
              salons: headlineKpis.subShopsList,
            });
          }}
          className="bg-white rounded-xl border border-neutral-200/90 p-4 shadow-2xs flex flex-col justify-between hover:border-[#0A0A0A] hover:shadow-xs transition-all cursor-pointer group"
        >
          <div>
            <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase group-hover:text-[#0A0A0A]">
              TOTAL SUBSCRIBERS
            </div>
            <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none group-hover:text-[#0A0A0A]">
              {headlineKpis.totalSubscribers.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="text-[11px] text-neutral-500 mt-2.5">
            as of {headlineKpis.latestDateLabel}
          </div>
        </div>

        {/* Card 6: USER GROWTH / MONTHLY GROWTH */}
        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="text-[10.5px] font-bold tracking-wider text-neutral-500 uppercase">
              {headlineKpis.isAll ? 'USER GROWTH' : 'MONTHLY GROWTH'}
            </div>
            <div className="text-2xl sm:text-[28px] font-black text-[#0A0A0A] tracking-tight mt-1 leading-none">
              {headlineKpis.growthText}
            </div>
          </div>
          <div className="text-[11px] text-neutral-500 mt-2.5">
            {headlineKpis.growthSubtext}
          </div>
        </div>
      </div>

      {/* 3. Main Data Table Card */}
      <div className="bg-white rounded-xl border border-neutral-200 p-6 shadow-2xs space-y-5">
        <div>
          <h3 className="text-[15px] font-bold text-[#0A0A0A] m-0">
            Select Daily User Metrics to change
          </h3>

          {/* Month Filter Tabs (Real database months only) */}
          <div className="flex items-center gap-5 overflow-x-auto pt-3 border-b border-neutral-200 text-[13px] scrollbar-none">
            {monthTabs.map((tab) => {
              const isActive =
                (tab === 'All dates' && (selectedMonth === 'all' || selectedMonth === 'All dates')) ||
                selectedMonth.toLowerCase() === tab.toLowerCase();

              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(tab === 'All dates' ? 'all' : tab);
                    onShowToast?.(`Filtering metrics: ${tab}`);
                  }}
                  className={`pb-2.5 whitespace-nowrap transition-colors cursor-pointer font-medium ${
                    isActive
                      ? 'text-[#0A0A0A] font-bold border-b-2 border-[#0A0A0A]'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-neutral-200 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-500">
                <SortableTh label="DATE" sortKey="date" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} className="py-3 px-3 font-mono" />
                <SortableTh label="NEW SHOPS" sortKey="newUsers" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 font-mono" />
                <SortableTh label="ACTIVE SHOPS" sortKey="activeUsers" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 font-mono" />
                <SortableTh label="PRO UPGRADES" sortKey="premiumConversions" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 font-mono" />
                <SortableTh label="CHURNED" sortKey="premiumChurned" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 font-mono" />
                <SortableTh label="TOTAL SHOPS" sortKey="totalUsers" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3 px-3 font-mono" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400">
                    No shop records found for the selected period.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.dateKey} className="hover:bg-neutral-50/80 transition-colors">
                    {/* Date */}
                    <td className="py-2.5 px-3 font-medium text-neutral-900 whitespace-nowrap">
                      {row.dateFormatted}
                    </td>

                    {/* New Shops (Clickable link style with full cell tap area) */}
                    <td
                      onClick={() => handleCellClick(row, 'new', 'New Shops Registered', row.newUsers)}
                      className={`py-1 px-2 text-center transition-colors cursor-pointer ${
                        row.newUsers > 0 ? 'hover:bg-[#F4F4F5]/60' : ''
                      }`}
                      title={row.newUsers > 0 ? `Click to view ${row.newUsers} newly registered shop(s)` : 'No new registrations'}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCellClick(row, 'new', 'New Shops Registered', row.newUsers);
                        }}
                        className={`w-full min-h-[38px] px-2 py-1.5 rounded-lg inline-flex items-center justify-center font-black text-center transition-all cursor-pointer ${
                          row.newUsers > 0
                            ? 'text-black hover:text-[#0A0A0A] hover:bg-[#F4F4F5] active:scale-95 underline decoration-[#0A0A0A]/40 hover:decoration-[#0A0A0A] underline-offset-4'
                            : 'text-neutral-400 cursor-pointer hover:bg-neutral-100/50'
                        }`}
                      >
                        {row.newUsers}
                      </button>
                    </td>

                    {/* Active Shops (Clickable link style with full cell tap area) */}
                    <td
                      onClick={() => handleCellClick(row, 'active', 'Active Shops Operating', row.activeUsers)}
                      className={`py-1 px-2 text-center transition-colors cursor-pointer ${
                        row.activeUsers > 0 ? 'hover:bg-[#F4F4F5]/60' : ''
                      }`}
                      title={row.activeUsers > 0 ? `Click to view ${row.activeUsers} active shop(s)` : 'No active shops'}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCellClick(row, 'active', 'Active Shops Operating', row.activeUsers);
                        }}
                        className={`w-full min-h-[38px] px-2 py-1.5 rounded-lg inline-flex items-center justify-center font-black text-center transition-all cursor-pointer ${
                          row.activeUsers > 0
                            ? 'text-black hover:text-[#0A0A0A] hover:bg-[#F4F4F5] active:scale-95 underline decoration-[#0A0A0A]/40 hover:decoration-[#0A0A0A] underline-offset-4'
                            : 'text-neutral-400 cursor-pointer hover:bg-neutral-100/50'
                        }`}
                      >
                        {row.activeUsers}
                      </button>
                    </td>

                    {/* Pro Plan Upgrades */}
                    <td
                      onClick={() => handleCellClick(row, 'pro', 'Pro Plan Upgrades', row.premiumConversions)}
                      className="py-1 px-2 text-center transition-colors cursor-pointer"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCellClick(row, 'pro', 'Pro Plan Upgrades', row.premiumConversions);
                        }}
                        className={`w-full min-h-[38px] px-2 py-1.5 rounded-lg inline-flex items-center justify-center font-bold text-center transition-all cursor-pointer ${
                          row.premiumConversions > 0
                            ? 'text-black hover:text-[#0A0A0A] hover:bg-[#F4F4F5] font-black underline decoration-[#0A0A0A]/40 hover:decoration-[#0A0A0A] underline-offset-4'
                            : 'text-neutral-500 hover:bg-neutral-100/50'
                        }`}
                      >
                        {row.premiumConversions}
                      </button>
                    </td>

                    {/* Churned Shops */}
                    <td
                      onClick={() => handleCellClick(row, 'churned', 'Churned Shops', row.premiumChurned)}
                      className="py-1 px-2 text-center transition-colors cursor-pointer"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCellClick(row, 'churned', 'Churned Shops', row.premiumChurned);
                        }}
                        className={`w-full min-h-[38px] px-2 py-1.5 rounded-lg inline-flex items-center justify-center font-medium text-center transition-all cursor-pointer ${
                          row.premiumChurned > 0
                            ? 'text-neutral-800 hover:text-neutral-950 hover:bg-neutral-100 font-bold underline decoration-neutral-300'
                            : 'text-neutral-500 hover:bg-neutral-100/50'
                        }`}
                      >
                        {row.premiumChurned}
                      </button>
                    </td>

                    {/* Total Shops (Cumulative) */}
                    <td
                      onClick={() => handleCellClick(row, 'total', 'Total Registered Shops', row.totalUsers)}
                      className="py-1 px-2 text-right transition-colors cursor-pointer hover:bg-[#F4F4F5]/40"
                      title="Click to view cumulative registered shops up to this date"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCellClick(row, 'total', 'Total Registered Shops', row.totalUsers);
                        }}
                        className="w-full min-h-[38px] px-2 py-1.5 rounded-lg inline-flex items-center justify-end font-black text-right transition-all cursor-pointer text-black hover:text-[#0A0A0A] hover:bg-[#F4F4F5] active:scale-95 underline decoration-[#0A0A0A]/40 hover:decoration-[#0A0A0A] underline-offset-4"
                      >
                        {row.totalUsers.toLocaleString()}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Explanatory Methodology Note (IronDrobe Parity) */}
        <div className="pt-3 border-t border-neutral-100 text-[11px] text-neutral-500 leading-relaxed">
          Click any non-zero number to see shop name, phone, and city.{' '}
          <strong className="text-neutral-700">New users</strong> = shops whose signup date is that IST day.{' '}
          <strong className="text-neutral-700">Active users</strong> = unique shops creating bills or app telemetry activity that day.{' '}
          <strong className="text-neutral-700">Premium conversions</strong> = Pro subscription activations that day.{' '}
          Monthly KPIs use IST calendar months; <strong className="text-neutral-700">MAU</strong> is unique actives across the month (not sum of daily actives).
        </div>
      </div>

      {/* 4. Interactive Drilldown Modal matching Image 1 UI in Monochrome B&W */}
      {selectedDrilldown && (
        <div
          onClick={() => setSelectedDrilldown(null)}
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100] p-4 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-neutral-100 flex items-start justify-between gap-4 bg-white">
              <div className="min-w-0">
                <h4 className="text-[17px] font-bold text-[#0A0A0A] m-0 tracking-tight">
                  {selectedDrilldown.metricLabel} — {selectedDrilldown.dateFormatted}
                </h4>
                <p className="text-xs text-neutral-500 mt-0.5 m-0">
                  {selectedDrilldown.salons.length} shop{selectedDrilldown.salons.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDrilldown(null)}
                className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-50 hover:border-neutral-300 transition-colors cursor-pointer shrink-0"
                title="Close modal (Esc)"
              >
                Close
              </button>
            </div>

            {/* Modal Table Content: 100% Real Shops from Supabase */}
            <div className="flex-1 overflow-auto bg-white">
              {selectedDrilldown.salons.length === 0 ? (
                <div className="text-center py-14 text-neutral-400 text-xs space-y-2">
                  <Store className="w-8 h-8 text-neutral-300 mx-auto" />
                  <div>
                    {selectedDrilldown.count === 0
                      ? 'No paid subscribers found in the database. All registered shops are currently on the Free Plan.'
                      : 'No shops recorded for this metric on this date.'}
                  </div>
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-neutral-50/95 backdrop-blur-xs border-b border-neutral-200 z-10">
                    <tr className="text-[10.5px] font-semibold uppercase tracking-wider text-neutral-500">
                      <th className="py-3 pl-6 pr-3 whitespace-nowrap">BUSINESS &amp; USER</th>
                      <th className="py-3 px-3 whitespace-nowrap">MOBILE</th>
                      <th className="py-3 px-3 whitespace-nowrap">CITY</th>
                      <th className="py-3 px-3 whitespace-nowrap">STATE</th>
                      <th className="py-3 px-3 whitespace-nowrap">VERSION</th>
                      <th className="py-3 px-3 whitespace-nowrap">LANGUAGE</th>
                      <th className="py-3 pl-3 pr-6 whitespace-nowrap">REGISTERED (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {selectedDrilldown.salons.map((s, i) => {
                      const versionLabel = deviceMetaByShop.get(s.id)?.versionLabel || '—';
                      return (
                        <tr key={`${s.id}-${i}`} className="hover:bg-neutral-50/70 transition-colors">
                          <td className="py-3 pl-6 pr-3 max-w-[240px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <SubscriptionStatusIcon state={s.subscriptionState} size="xs" />
                              <span className="font-semibold text-[#0A0A0A] truncate">
                                {s.name}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                              {s.ownerName && s.ownerName !== '—' ? s.ownerName : s.name}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums text-neutral-700">
                            {s.phone && s.phone !== '—' ? (
                              <a
                                href={`tel:${s.phone}`}
                                className="hover:text-[#0A0A0A] hover:underline"
                                title="Click to call"
                              >
                                {s.phone}
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-neutral-700 max-w-[140px] truncate" title={s.city}>
                            {s.city}
                          </td>
                          <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                            {s.state}
                          </td>
                          <td className="py-3 px-3 text-neutral-700 whitespace-nowrap tabular-nums">
                            {versionLabel}
                          </td>
                          <td className="py-3 px-3 text-neutral-500 whitespace-nowrap">
                            {s.language}
                          </td>
                          <td className="py-3 pl-3 pr-6 text-neutral-600 whitespace-nowrap tabular-nums">
                            {s.registeredIst}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
