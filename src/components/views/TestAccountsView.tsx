'use client';

import React, { useMemo, useState } from 'react';
import {
  FlaskConical,
  Search,
  Store,
  Phone,
  MapPin,
  Plus,
  RotateCcw,
  ExternalLink,
  ArrowUpRight,
  Receipt,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { Shop, Bill, Profile, ShopMember, Payment } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import {
  TestAccountEntry,
  isPermanentTestAccount,
  isShopTestAccount,
  markShopAsTestAccount,
  unmarkShopAsTestAccount,
} from '../../services/testAccountsService';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon, SubscriptionBadgeLegend } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface TestAccountsViewProps {
  shops: Shop[];
  bills: Bill[];
  profiles: Profile[];
  shopMembers: ShopMember[];
  payments?: Payment[];
  subscriptions?: any[];
  testAccounts: TestAccountEntry[];
  onRefreshTestAccounts: () => void;
  onOpenShopDrawer: (shop: Shop) => void;
  onShowToast?: (msg: string) => void;
  currentUserLabel?: string;
}

export function TestAccountsView({
  shops = [],
  bills = [],
  profiles = [],
  shopMembers = [],
  payments = [],
  subscriptions = [],
  testAccounts = [],
  onRefreshTestAccounts,
  onOpenShopDrawer,
  onShowToast,
  currentUserLabel = 'Super Admin',
}: TestAccountsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const [customReason, setCustomReason] = useState('Internal Counter365 QA / Test account');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flaggedSort, setFlaggedSort] = useState<TableSortState>({ key: 'orders', dir: 'desc' });
  const [pickerSort, setPickerSort] = useState<TableSortState>({ key: 'orders', dir: 'desc' });

  const testIdSet = useMemo(() => {
    const set = new Set<string>();
    testAccounts.forEach((t) => {
      if (t.shop_id) set.add(t.shop_id);
    });
    return set;
  }, [testAccounts]);

  const entryByShopId = useMemo(() => {
    const map = new Map<string, TestAccountEntry>();
    testAccounts.forEach((t) => map.set(t.shop_id, t));
    return map;
  }, [testAccounts]);

  const { flaggedShops, productionShops } = useMemo(() => {
    const flagged: Array<{
      shop: Shop;
      ownerName: string;
      ordersCount: number;
      revenue: number;
      subState: 'active' | 'inactive' | 'never';
      entry?: TestAccountEntry;
      isPermanent: boolean;
    }> = [];
    const prod: Array<{
      shop: Shop;
      ownerName: string;
      ordersCount: number;
      revenue: number;
      subState: 'active' | 'inactive' | 'never';
    }> = [];

    shops.forEach((shop) => {
      const shopBills = bills.filter(
        (b) =>
          b.shop_id === shop.id &&
          !b.is_cancelled &&
          !b.is_deleted &&
          b.status !== 'cancelled' &&
          b.status !== 'deleted'
      );
      const revenue = shopBills.reduce(
        (acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        0
      );
      const ownerName = resolveShopOwnerName(shop, profiles, shopMembers, bills);
      const subState = getShopSubscriptionState(shop.id, subscriptions, shop, payments);

      if (isShopTestAccount(shop, testIdSet, ownerName)) {
        flagged.push({
          shop,
          ownerName,
          ordersCount: shopBills.length,
          revenue,
          subState,
          entry: entryByShopId.get(shop.id),
          isPermanent: isPermanentTestAccount(shop, ownerName),
        });
      } else {
        prod.push({
          shop,
          ownerName,
          ordersCount: shopBills.length,
          revenue,
          subState,
        });
      }
    });

    return { flaggedShops: flagged, productionShops: prod };
  }, [shops, bills, profiles, shopMembers, subscriptions, payments, testIdSet, entryByShopId]);

  const filteredFlagged = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? flaggedShops
      : flaggedShops.filter(
          (item) =>
            item.shop.name.toLowerCase().includes(q) ||
            item.ownerName.toLowerCase().includes(q) ||
            (item.shop.phone || '').includes(q) ||
            (item.shop.city || '').toLowerCase().includes(q) ||
            item.shop.id.toLowerCase().includes(q)
        );
    return sortByAccessors(list, flaggedSort, {
      owner: (item) => item.ownerName || '',
      shop: (item) => item.shop.name || '',
      phone: (item) => item.shop.phone || item.shop.city || '',
      orders: (item) => item.ordersCount,
      volume: (item) => item.revenue,
      note: (item) => item.entry?.reason || (item.isPermanent ? 'Auto-Detected' : ''),
    });
  }, [flaggedShops, searchQuery, flaggedSort]);

  const filteredProduction = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = !q
      ? productionShops
      : productionShops.filter(
          (item) =>
            item.shop.name.toLowerCase().includes(q) ||
            item.ownerName.toLowerCase().includes(q) ||
            (item.shop.phone || '').includes(q) ||
            (item.shop.city || '').toLowerCase().includes(q) ||
            item.shop.id.toLowerCase().includes(q)
        );
    const sorted = sortByAccessors(list, pickerSort, {
      owner: (item) => item.ownerName || '',
      shop: (item) => item.shop.name || '',
      phone: (item) => item.shop.phone || item.shop.city || '',
      orders: (item) => item.ordersCount,
      volume: (item) => item.revenue,
    });
    return sorted.slice(0, q ? 20 : 12);
  }, [productionShops, pickerSearch, pickerSort]);

  const totalTestOrders = flaggedShops.reduce((acc, s) => acc + s.ordersCount, 0);
  const totalTestRevenue = flaggedShops.reduce((acc, s) => acc + s.revenue, 0);

  const handleMarkAsTest = async (shop: Shop) => {
    setBusyId(shop.id);
    await markShopAsTestAccount(shop, currentUserLabel, customReason.trim() || 'Test account');
    setBusyId(null);
    onRefreshTestAccounts();
    onShowToast?.(`Moved "${shop.name}" to Test Accounts (removed from Overview).`);
  };

  const handleRestoreToOverview = async (shop: Shop) => {
    setBusyId(shop.id);
    await unmarkShopAsTestAccount(shop.id);
    setBusyId(null);
    onRefreshTestAccounts();
    onShowToast?.(`Restored "${shop.name}" back to live Overview.`);
  };

  return (
    <div className="space-y-5 font-sans text-slate-900 pb-12">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-[#EA580C] flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight m-0">
              Test Accounts Sandbox
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 m-0">
              Internal QA and Counter365 test shops isolated from the live Merchant Overview metrics.
            </p>
          </div>
        </div>

        <SubscriptionBadgeLegend />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Test Accounts
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-1">
            {flaggedShops.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Excluded from Overview</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Live Overview Shops
          </div>
          <div className="text-2xl font-black font-mono text-emerald-700 mt-1">
            {productionShops.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Shown in Overview</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Test Orders
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-1">
            {totalTestOrders.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Generated by test accounts</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Test Volume
          </div>
          <div className="text-2xl font-black font-mono text-[#EA580C] mt-1">
            {formatINR(totalTestRevenue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Isolated GMV</div>
        </div>
      </div>

      {/* 1. Flagged Test Accounts Ledger */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 m-0">
              Flagged Test Accounts ({filteredFlagged.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 m-0">
              These accounts are hidden from the Overview table so real business metrics stay accurate.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search flagged test accounts..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#EA580C]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-mono font-bold uppercase text-slate-500">
                <SortableTh label="Owner" sortKey="owner" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Shop Name" sortKey="shop" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Phone & City" sortKey="phone" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Orders" sortKey="orders" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="center" className="py-2.5 px-4" />
                <SortableTh label="Volume" sortKey="volume" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="py-2.5 px-4" />
                <SortableTh label="Note / Marked By" sortKey="note" sort={flaggedSort} onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredFlagged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No test accounts flagged yet. Use the directory picker below or tell us which accounts are test accounts.
                  </td>
                </tr>
              ) : (
                filteredFlagged.map(({ shop, ownerName, ordersCount, revenue, subState, entry, isPermanent }) => (
                  <tr key={shop.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{ownerName}</span>
                        <SubscriptionStatusIcon state={subState} size="xs" />
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenShopDrawer(shop)}
                        className="inline-flex items-center gap-1.5 hover:text-[#EA580C] hover:underline cursor-pointer text-left"
                      >
                        <Store className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>{shop.name}</span>
                        <SubscriptionStatusIcon state={subState} size="sm" />
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      <div>{shop.phone || '—'}</div>
                      <div className="text-[10.5px] text-slate-400">{shop.city || 'Tamil Nadu'}</div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                      {ordersCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatINR(revenue)}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-500">
                      <div>
                        {entry?.reason ||
                          (isPermanent ? 'Permanent Test Account (Always isolated)' : 'Internal test account')}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {isPermanent ? 'System Default' : `by ${entry?.marked_by || 'Admin'}`}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenShopDrawer(shop)}
                          className="px-2.5 py-1 rounded-md border border-[#EA580C]/30 bg-orange-50/70 text-[#C2410C] hover:bg-orange-100 font-semibold cursor-pointer"
                          title="Open shop overview from Test Accounts"
                        >
                          Overview
                        </button>
                        {isPermanent ? (
                          <span
                            className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold inline-flex items-center gap-1"
                            title="Permanent Counter365 test account — always kept in Test Accounts"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Permanent</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === shop.id}
                            onClick={() => handleRestoreToOverview(shop)}
                            className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            title="Move back into Overview"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Move to Overview</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Quick Picker: Move any existing shop to Test Accounts */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 m-0">
              Mark an Account as Test Account ({productionShops.length} in Overview)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 m-0">
              Search any shop by name, owner, phone, or city and move it out of Overview in one click.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Reason tag..."
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-52 focus:outline-none focus:border-[#EA580C]"
            />
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search shop, owner, phone..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#EA580C]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-mono font-bold uppercase text-slate-500">
                <SortableTh label="Owner" sortKey="owner" sort={pickerSort} onSort={(k, d) => setPickerSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Shop Name" sortKey="shop" sort={pickerSort} onSort={(k, d) => setPickerSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Phone & City" sortKey="phone" sort={pickerSort} onSort={(k, d) => setPickerSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                <SortableTh label="Orders" sortKey="orders" sort={pickerSort} onSort={(k, d) => setPickerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="center" className="py-2.5 px-4" />
                <SortableTh label="Volume" sortKey="volume" sort={pickerSort} onSort={(k, d) => setPickerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="py-2.5 px-4" />
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProduction.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No matching shops found in Overview.
                  </td>
                </tr>
              ) : (
                filteredProduction.map(({ shop, ownerName, ordersCount, revenue, subState }) => (
                  <tr key={shop.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{ownerName}</span>
                        <SubscriptionStatusIcon state={subState} size="xs" />
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{shop.name}</span>
                        <SubscriptionStatusIcon state={subState} size="sm" />
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">
                      {shop.phone || '—'} • {shop.city || 'Tamil Nadu'}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono text-slate-800">{ordersCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900">
                      {formatINR(revenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === shop.id}
                        onClick={() => handleMarkAsTest(shop)}
                        className="px-3 py-1 rounded-md bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <FlaskConical className="w-3 h-3" />
                        <span>Mark as Test</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
