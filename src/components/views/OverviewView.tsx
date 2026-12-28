'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search, Tag } from 'lucide-react';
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
  AdminResponse,
  fetchAllResponses,
  resolveEffectiveCallResponse,
} from '../../services/responseService';
import {
  fetchDeviceMetaByShop,
  formatPlatformLabel,
  ShopDeviceMeta,
} from '../../utils/shopDeviceMeta';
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

export type MerchantFilterPill =
  | 'All'
  | 'Registered'
  | 'Positive Response'
  | 'Negative Response'
  | 'Follow-ups'
  | 'Active'
  | 'Inactive'
  | 'Free Plan Limit'
  | 'Pro Plan'
  | 'Shop vs Bills'
  | 'Shop vs Customers'
  | 'Zero Bills';

interface MerchantRow {
  shop: Shop;
  id: string;
  name: string;
  shopName: string;
  phone: string;
  city: string;
  state: string;
  registeredDate: string;
  platform: string;
  activityToday: 'Active' | 'Inactive';
  plan: 'Free Plan' | 'Pro Plan';
  subscriptionState: SubscriptionBadgeState;
  response: 'Positive' | 'Negative' | 'No Response' | 'Follow-up' | 'Yet to call';
  hasFollowUp: boolean;
  salesQuotaCompleted: number;
  totalRevenueNum: number;
  totalRevenueFormatted: string;
  totalCustomers: number;
  totalBills: number;
}

const FILTER_PILLS: MerchantFilterPill[] = [
  'All',
  'Registered',
  'Positive Response',
  'Negative Response',
  'Follow-ups',
  'Active',
  'Inactive',
  'Free Plan Limit',
  'Pro Plan',
  'Shop vs Bills',
  'Shop vs Customers',
  'Zero Bills',
];

function getLocalDateKey(input?: string | Date | null): string {
  if (!input) return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatRegisteredDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getBillAmountRupees(b: Bill): number {
  const direct = Number(b.total_amount || 0);
  if (direct > 0) return direct;
  const minor = Number((b as any).total_minor || 0);
  if (minor > 0) return Math.round(minor / 100);
  return 0;
}

export function OverviewView({
  shops = [],
  bills = [],
  subscriptions = [],
  payments = [],
  customers = [],
  profiles = [],
  shopMembers = [],
  loading = false,
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
}: OverviewViewProps) {
  const [activePill, setActivePill] = useState<MerchantFilterPill>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [responses, setResponses] = useState<AdminResponse[]>([]);
  const [deviceMetaByShop, setDeviceMetaByShop] = useState<Map<string, ShopDeviceMeta>>(
    () => new Map()
  );
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    fetchDeviceMetaByShop()
      .then((map) => {
        if (active) setDeviceMetaByShop(map);
      })
      .catch(() => {
        // leave map empty -> display '—'
      });
    return () => {
      active = false;
    };
  }, [shops.length]);

  useEffect(() => {
    let active = true;
    const loadResponses = () => {
      fetchAllResponses()
        .then((list) => {
          if (active && Array.isArray(list)) setResponses(list);
        })
        .catch(() => {
          // keep empty responses array on error
        });
    };
    loadResponses();
    const onUpdated = () => loadResponses();
    window.addEventListener('counterpro_responses_updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('counterpro_responses_updated', onUpdated);
    };
  }, []);

  const merchants = useMemo<MerchantRow[]>(() => {
    const todayKey = getLocalDateKey(new Date());

    const billsByShop = new Map<string, Bill[]>();
    bills.forEach((b) => {
      if (!b?.shop_id) return;
      if (b.is_cancelled || b.is_deleted || b.status === 'cancelled' || b.status === 'deleted') {
        return;
      }
      if (!billsByShop.has(b.shop_id)) billsByShop.set(b.shop_id, []);
      billsByShop.get(b.shop_id)!.push(b);
    });

    const customersByShop = new Map<string, number>();
    customers.forEach((c) => {
      if (!c?.shop_id) return;
      customersByShop.set(c.shop_id, (customersByShop.get(c.shop_id) || 0) + 1);
    });

    const responsesByShop = new Map<string, AdminResponse[]>();
    responses.forEach((r) => {
      if (!r?.shop_id) return;
      if (!responsesByShop.has(r.shop_id)) responsesByShop.set(r.shop_id, []);
      responsesByShop.get(r.shop_id)!.push(r);
    });

    return shops
      .map((s): MerchantRow => {
        const shopBills = billsByShop.get(s.id) || [];
        const totalRevenueNum = shopBills.reduce((acc, b) => acc + getBillAmountRupees(b), 0);
        const totalCustomers = customersByShop.get(s.id) || 0;
        const totalBills = shopBills.length;

        const hasBillToday = shopBills.some((b) => {
          const dk = getLocalDateKey((b as any).issued_at || b.completed_at || b.created_at);
          return dk === todayKey;
        });
        const activityToday: 'Active' | 'Inactive' = hasBillToday ? 'Active' : 'Inactive';

        const subState = getShopSubscriptionState(s.id, subscriptions, s, payments);
        const plan: 'Free Plan' | 'Pro Plan' = subState === 'active' ? 'Pro Plan' : 'Free Plan';

        const shopResponses = responsesByShop.get(s.id) || [];
        const resolution = resolveEffectiveCallResponse(shopResponses);
        const hasFollowUp = shopResponses.some(
          (r) => Boolean(r.follow_up_date) || Boolean(r.whatsapp_demo_date)
        );
        let response: MerchantRow['response'] = 'Yet to call';
        if (resolution.category === 'Positive') response = 'Positive';
        else if (resolution.category === 'Negative') response = 'Negative';
        else if (resolution.category === 'No Response') response = 'No Response';
        else if (hasFollowUp) response = 'Follow-up';

        const devMeta = deviceMetaByShop.get(s.id);
        const rawPlatform = devMeta?.platform || '';
        const platform = rawPlatform ? formatPlatformLabel(rawPlatform) : '—';

        const ownerName = resolveShopOwnerName(s, profiles, shopMembers, shopBills);
        const cleanOwner =
          ownerName && ownerName.toLowerCase() !== 'shop owner' && ownerName.trim()
            ? ownerName.trim()
            : '—';

        return {
          shop: s,
          id: s.id,
          name: cleanOwner,
          shopName: s.name?.trim() || '—',
          phone: s.phone?.trim() || '—',
          city: s.city?.trim() || '',
          state: s.state?.trim() || '',
          registeredDate: formatRegisteredDate(s.created_at),
          platform,
          activityToday,
          plan,
          subscriptionState: subState,
          response,
          hasFollowUp,
          salesQuotaCompleted: Math.min(totalBills, 100),
          totalRevenueNum,
          totalRevenueFormatted: `₹${Math.round(totalRevenueNum).toLocaleString('en-IN')}`,
          totalCustomers,
          totalBills,
        };
      })
      .sort((a, b) => {
        const at = new Date(a.shop.created_at || 0).getTime();
        const bt = new Date(b.shop.created_at || 0).getTime();
        return bt - at;
      });
  }, [shops, bills, customers, subscriptions, payments, profiles, shopMembers, responses, deviceMetaByShop]);

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchants.filter((m) => {
      if (q) {
        const hay = `${m.name} ${m.shopName} ${m.phone} ${m.city} ${m.state}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      switch (activePill) {
        case 'Registered':
          return true;
        case 'Positive Response':
          return m.response === 'Positive';
        case 'Negative Response':
          return m.response === 'Negative';
        case 'Follow-ups':
          return m.hasFollowUp || m.response === 'Follow-up';
        case 'Active':
          return m.activityToday === 'Active';
        case 'Inactive':
          return m.activityToday === 'Inactive';
        case 'Free Plan Limit':
          return m.plan !== 'Pro Plan';
        case 'Pro Plan':
          return m.plan === 'Pro Plan';
        case 'Shop vs Bills':
          return m.totalBills > 0;
        case 'Shop vs Customers':
          return m.totalCustomers > 0;
        case 'Zero Bills':
          return m.totalBills === 0;
        default:
          return true;
      }
    });
  }, [merchants, activePill, searchQuery]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.resolve(onRefresh?.());
      const [latestResponses, latestDeviceMeta] = await Promise.all([
        fetchAllResponses().catch(() => responses),
        fetchDeviceMetaByShop().catch(() => deviceMetaByShop),
      ]);
      setResponses(latestResponses);
      setDeviceMetaByShop(latestDeviceMeta);
      onShowToast?.('Overview refreshed');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4 font-sans text-[#0A0A0A]">
      {/* Page Header & Search (Shilpi Overview Layout, Monochrome B&W) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0A0A0A] tracking-tight m-0">
            Overview
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Registered shops, activity, plans, responses, and 100-bill quota progress.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search shop, name, phone, city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded-xl text-[#0A0A0A] placeholder:text-neutral-400 focus:outline-none focus:border-[#0A0A0A] transition-all"
            />
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white text-xs font-semibold text-[#0A0A0A] hover:bg-neutral-50 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            title="Refresh overview"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* 1. Merchant Filters Pills Card (Matching Shilpi Overview UI) */}
      <div className="bg-white rounded-2xl p-4 border border-neutral-200 shadow-2xs">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Tag className="w-4 h-4 text-[#0A0A0A]" />
          <h2 className="text-xs font-black text-[#0A0A0A] uppercase tracking-wider m-0">
            Merchant Filters
          </h2>
          <span className="text-[11px] text-neutral-500 font-normal">
            (Select pill to isolate matching shop cohorts)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_PILLS.map((pill) => {
            const isSelected = activePill === pill;
            return (
              <button
                key={pill}
                type="button"
                onClick={() => setActivePill(pill)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-[#0A0A0A] text-white border border-[#0A0A0A] shadow-2xs'
                    : 'bg-neutral-50 text-neutral-600 border border-neutral-200 hover:text-[#0A0A0A] hover:border-neutral-400 hover:bg-neutral-100'
                }`}
              >
                <span>{pill}</span>
                {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Merchant Account Registry Table Card (Matching Shilpi Overview Columns & Layout) */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-black text-[#0A0A0A] m-0">
              Merchant Account Registry ({filteredMerchants.length} Records)
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5 m-0">
              Tip: Click or touch any <span className="text-[#0A0A0A] font-bold">Shop Name</span> below to open their full details, manual upgrade, and invoice table.
            </p>
          </div>
          <div className="text-xs font-semibold text-neutral-600 bg-neutral-50 px-3 py-1 rounded-lg border border-neutral-200 self-start sm:self-auto">
            Filter: <strong className="text-[#0A0A0A]">{activePill}</strong>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[1080px]">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 font-bold text-[11px] uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-5 whitespace-nowrap">Name</th>
                <th className="py-3.5 px-5 whitespace-nowrap">Shop</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Phone</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Location</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Registered Date</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">Platform</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">Activity Today</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">Plan</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">Response</th>
                <th className="py-3.5 px-5 w-44 text-center whitespace-nowrap">100 Sales Quota</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Total Sales</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap">Total Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredMerchants.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-xs text-neutral-400">
                    {loading
                      ? 'Loading shops from Supabase...'
                      : `No merchants match the selected filter "${activePill}".`}
                  </td>
                </tr>
              ) : (
                filteredMerchants.map((m) => {
                  const quotaPct = Math.min(100, Math.round((m.salesQuotaCompleted / 100) * 100));
                  const locationText = [m.city, m.state].filter(Boolean).join(', ') || '—';

                  return (
                    <tr key={m.id} className="hover:bg-neutral-50/80 transition-colors group">
                      {/* Name */}
                      <td className="py-3.5 px-5 font-bold text-[#0A0A0A] whitespace-nowrap">
                        {m.name}
                      </td>

                      {/* Shop Name */}
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenShopDrawer(m.shop)}
                          className="font-black text-[#0A0A0A] hover:underline cursor-pointer transition-colors text-left inline-flex items-center gap-1.5 group/shop"
                          title="Click to view shop details, plan upgrade, and invoices"
                        >
                          <SubscriptionStatusIcon state={m.subscriptionState} size="xs" />
                          <span className="underline decoration-neutral-400 underline-offset-2 group-hover/shop:decoration-[#0A0A0A]">
                            {m.shopName}
                          </span>
                          <ExternalLink className="w-3 h-3 text-neutral-500 opacity-0 group-hover/shop:opacity-100 transition-opacity shrink-0" />
                        </button>
                      </td>

                      {/* Phone */}
                      <td className="py-3.5 px-4 font-mono text-neutral-600 whitespace-nowrap tabular-nums">
                        {m.phone}
                      </td>

                      {/* Location */}
                      <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap">
                        {locationText}
                      </td>

                      {/* Registered Date */}
                      <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap tabular-nums">
                        {m.registeredDate}
                      </td>

                      {/* Platform */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {m.platform === '—' ? (
                          <span className="text-neutral-400">—</span>
                        ) : (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              m.platform === 'iOS'
                                ? 'bg-[#0A0A0A] text-white'
                                : 'bg-neutral-100 text-[#0A0A0A] border border-neutral-300'
                            }`}
                          >
                            {m.platform}
                          </span>
                        )}
                      </td>

                      {/* Activity Today */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            m.activityToday === 'Active'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'bg-neutral-100 text-neutral-500 border border-neutral-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              m.activityToday === 'Active' ? 'bg-white' : 'bg-neutral-400'
                            }`}
                          />
                          {m.activityToday}
                        </span>
                      </td>

                      {/* Plan */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            m.plan === 'Pro Plan'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'bg-neutral-50 text-neutral-600 border border-neutral-200'
                          }`}
                        >
                          {m.plan}
                        </span>
                      </td>

                      {/* Response */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {m.response === 'Yet to call' ? (
                          <span className="text-[10px] font-medium text-neutral-400">—</span>
                        ) : (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              m.response === 'Positive'
                                ? 'bg-[#0A0A0A] text-white'
                                : m.response === 'Negative'
                                ? 'bg-white text-[#0A0A0A] border border-[#0A0A0A]'
                                : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
                            }`}
                          >
                            {m.response}
                          </span>
                        )}
                      </td>

                      {/* 100 Sales Quota */}
                      <td className="py-3.5 px-5">
                        <div className="w-full">
                          <div className="flex justify-between text-[10px] font-bold mb-1 tabular-nums">
                            <span className="text-[#0A0A0A]">{m.salesQuotaCompleted} / 100</span>
                            <span className="text-neutral-600">{quotaPct}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-neutral-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0A0A0A] rounded-full transition-all"
                              style={{ width: `${quotaPct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Total Sales */}
                      <td className="py-3.5 px-4 text-right font-black text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {m.totalRevenueFormatted}
                      </td>

                      {/* Total Bills */}
                      <td className="py-3.5 px-5 text-right font-mono font-bold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {m.totalBills} bills
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="p-4 bg-neutral-50 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-neutral-500 gap-2">
          <span>
            Displaying <strong className="text-[#0A0A0A]">{filteredMerchants.length}</strong> active shop profiles.
          </span>
          <span className="text-[11px] font-semibold text-[#0A0A0A]">
            Touch any shop name to open its overview card
          </span>
        </div>
      </div>
    </div>
  );
}
