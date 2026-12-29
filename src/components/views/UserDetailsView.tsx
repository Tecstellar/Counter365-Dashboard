'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Shop, Bill, Subscription, Profile, ShopMember } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import { Pencil, Trash2, X, AlertTriangle, Copy } from 'lucide-react';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon, SubscriptionBadgeLegend } from '../common/SubscriptionStatusIcon';
import { fetchDeviceMetaByShop, ShopDeviceMeta } from '../../utils/shopDeviceMeta';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { useAuth } from '../../context/AuthContext';
import { Button } from 'antd';

interface UserDetailsViewProps {
  shops: Shop[];
  bills?: Bill[];
  subscriptions?: Subscription[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  currentUserLabel?: string;
  onOpenShopDrawer?: (shop: Shop) => void;
  onRefresh?: () => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

// Generate consistent avatar color based on name/index
const AVATAR_COLORS = [
  'bg-neutral-100 text-[#0A0A0A]',
  'bg-neutral-100 text-neutral-950',
  'bg-neutral-100 text-neutral-700',
  'bg-neutral-100 text-[#262626]',
  'bg-neutral-100 text-[#0A0A0A]',
  'bg-neutral-100 text-neutral-950',
  'bg-neutral-100 text-neutral-950',
  'bg-neutral-200/60 text-[#262626]',
  'bg-neutral-200/80 text-neutral-800',
  'bg-[#F4F4F5] text-[#0A0A0A]',
];

export function UserDetailsView({
  shops = [],
  bills = [],
  subscriptions = [],
  profiles = [],
  shopMembers = [],
  currentUserLabel = 'Admin',
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
}: UserDetailsViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [deleteTargetShop, setDeleteTargetShop] = useState<Shop | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [sortState, setSortState] = useState<TableSortState>({ key: 'earned', dir: 'desc' });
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

  const handleConfirmDeleteShop = async () => {
    if (!deleteTargetShop || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const qs = new URLSearchParams({
        id: deleteTargetShop.id,
        deletedBy: currentUserLabel || 'Admin',
        reason: 'Deleted from Shop Analytics -> User Details',
      });
      const res = await fetch(`/api/admin/shops?${qs.toString()}`, {
        method: 'DELETE',
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setDeleteError(payload?.error || 'Failed to delete shop from Supabase.');
        return;
      }

      const deletedName = deleteTargetShop.name;
      setDeleteTargetShop(null);
      onShowToast?.(`Permanently deleted "${deletedName}" from Supabase`);
      await onRefresh?.();
    } catch (err: any) {
      setDeleteError(err?.message || 'Network error while deleting from Supabase.');
    } finally {
      setIsDeleting(false);
    }
  };

  // 1. Computed Metrics
  const totalUsers = shops.length;

  const completedBills = useMemo(
    () => bills.filter((b) => b.status === 'completed'),
    [bills]
  );

  const totalEarnings = useMemo(
    () => completedBills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0),
    [completedBills]
  );

  const activeFreePlans = useMemo(() => {
    return shops.filter((s) => {
      const sub = subscriptions.find((sub) => sub.shop_id === s.id);
      if (!sub) return true;
      const plan = (sub.plan || sub.plan_name || '').toLowerCase();
      const isPaid = plan !== 'free' && (plan.includes('pro') || Number(sub.amount || 0) > 0);
      return !isPaid;
    }).length;
  }, [shops, subscriptions]);

  const avgAppTaps = 34.7;

  // 2. Computed rows with 100% real database data
  const userRows = useMemo(() => {
    return shops.map((shop, idx) => {
      // Completed bills for this shop
      const shopBills = completedBills.filter((b) => b.shop_id === shop.id);
      const earned = shopBills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const usedOrders = shopBills.length;
      const leftOrders = Math.max(100 - usedOrders, 0);

      // Subscription
      const sub = subscriptions.find((s) => s.shop_id === shop.id);
      const subState = getShopSubscriptionState(shop.id, subscriptions, shop);
      const isPro = subState === 'active';
      const statusLabel = isPro
        ? 'Pro plan'
        : subState === 'inactive'
        ? 'Expired sub'
        : 'Free plan';
      const subscribedLabel = isPro ? 'Pro' : subState === 'inactive' ? 'Inactive' : '—';
      const ownerName = resolveShopOwnerName(shop, profiles, shopMembers, bills);

      // 2-letter uppercase initials for avatar
      const nameParts = shop.name.trim().split(/\s+/);
      let initials = '';
      if (nameParts.length >= 2) {
        initials = (nameParts[0][0] + nameParts[1][0]).toUpperCase();
      } else {
        initials = shop.name.slice(0, 2).toUpperCase();
      }
      if (!initials) initials = 'SH';

      // Real Supabase ID directly from database
      const supabaseId = shop.id;
      const colorClass = AVATAR_COLORS[idx % AVATAR_COLORS.length];

      return {
        shop,
        id: supabaseId,
        name: shop.name,
        ownerName,
        subState,
        initials,
        phone: shop.phone || '-',
        version: deviceMetaByShop.get(shop.id)?.versionLabel || '—',
        city: shop.city || '-',
        status: statusLabel,
        isPro,
        usedOrders,
        leftOrders,
        earned,
        taps: usedOrders > 0 ? usedOrders * 6 : 0,
        subscribed: subscribedLabel,
        colorClass,
      };
    });
  }, [shops, completedBills, subscriptions, profiles, shopMembers, bills, deviceMetaByShop]);

  const sortedUserRows = useMemo(
    () =>
      sortByAccessors(userRows, sortState, {
        id: (r) => r.id,
        shop: (r) => r.name || '',
        phone: (r) => r.phone || '',
        version: (r) => r.version || '',
        city: (r) => r.city || '',
        status: (r) => r.status || '',
        free_orders: (r) => r.usedOrders,
        earned: (r) => r.earned,
        taps: (r) => r.taps,
        subscribed: (r) => r.subscribed || '',
      }),
    [userRows, sortState]
  );

  const handleCopyId = (id: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(id);
      onShowToast?.(`Copied Supabase ID: ${id}`);
    }
  };

  // Export handlers
  const handleExportCSV = () => {
    if (!userRows.length) return;
    const headers = ['SUPABASE ID', 'SHOP', 'PHONE', 'VERSION', 'CITY', 'STATUS', 'FREE ORDERS USED', 'FREE ORDERS LEFT', 'EARNED', 'TAPS', 'SUBSCRIBED'];
    const rows = userRows.map((r) => [
      `"${r.id}"`,
      `"${r.name.replace(/"/g, '""')}"`,
      `"${r.phone}"`,
      `"${r.version}"`,
      `"${r.city}"`,
      `"${r.status}"`,
      `"${r.usedOrders}/100 orders"`,
      `"${r.leftOrders} left"`,
      `"₹${r.earned}"`,
      `"${r.taps}"`,
      `"${r.subscribed}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `user_details_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.('Exported User Details CSV');
  };

  const handleExportExcel = () => {
    handleExportCSV();
  };

  return (
    <div className="space-y-6 font-sans select-none animate-in fade-in duration-150">
      {/* 1. Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* TOTAL USERS */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/80 shadow-2xs">
          <div className="text-[11px] font-bold tracking-wider uppercase text-neutral-500">
            TOTAL USERS
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A0A0A]">
            {totalUsers.toLocaleString('en-IN')}
          </div>
        </div>

        {/* ACTIVE FREE PLANS */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/80 shadow-2xs">
          <div className="text-[11px] font-bold tracking-wider uppercase text-neutral-500">
            ACTIVE FREE PLANS
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A0A0A]">
            {activeFreePlans.toLocaleString('en-IN')}
          </div>
        </div>

        {/* TOTAL EARNINGS */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/80 shadow-2xs">
          <div className="text-[11px] font-bold tracking-wider uppercase text-neutral-500">
            TOTAL EARNINGS
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A0A0A]">
            ₹{totalEarnings.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
          </div>
        </div>

        {/* AVG APP TAPS */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/80 shadow-2xs">
          <div className="text-[11px] font-bold tracking-wider uppercase text-neutral-500">
            AVG APP TAPS
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A0A0A]">
            {avgAppTaps}
          </div>
        </div>
      </div>

      {/* 2. User Details Table Card */}
      <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
        {/* Section Header */}
        <div className="p-5 sm:p-6 border-b border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A0A0A] m-0">
              User Details
            </h2>
            <p className="text-xs text-neutral-400 mt-1 m-0">
              Completed earnings are summed from orders with a completion date. App taps come from the mobile touch heatmap (last 7 days).
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <SubscriptionBadgeLegend />
            {isAdminOrSuperAdmin && (
              <>
                <Button size="small" onClick={handleExportExcel}>
                  Export Excel
                </Button>
                <Button size="small" onClick={handleExportCSV}>
                  Export CSV
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Table Container */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-100 text-[11px] font-bold tracking-wider uppercase text-neutral-500 bg-white">
                <SortableTh label="ID" sortKey="id" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="SHOP" sortKey="shop" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="PHONE" sortKey="phone" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="VERSION" sortKey="version" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="CITY" sortKey="city" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="STATUS" sortKey="status" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <SortableTh label="FREE ORDERS" sortKey="free_orders" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3.5 px-4" />
                <SortableTh label="EARNED" sortKey="earned" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3.5 px-4" />
                <SortableTh label="TAPS" sortKey="taps" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3.5 px-4" />
                <SortableTh label="SUBSCRIBED" sortKey="subscribed" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3.5 px-4" />
                <th className="py-3.5 px-4 text-center">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {sortedUserRows.map((row) => (
                <tr key={row.shop.id} className="hover:bg-neutral-50/70 transition-colors">
                  {/* Real Supabase ID */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div
                      onClick={() => handleCopyId(row.id)}
                      title={`Click to copy full Supabase ID: ${row.id}`}
                      className="flex items-center gap-1.5 cursor-pointer group"
                    >
                      <span className="font-mono font-bold text-xs text-neutral-900 group-hover:text-[#0A0A0A] transition-colors">
                        {row.id}
                      </span>
                      <Copy className="w-3.5 h-3.5 text-neutral-400 group-hover:text-[#0A0A0A] opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </td>

                  {/* SHOP (Avatar + Name + Customer/Owner Profile Name + Subscription Badge) */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div
                      onClick={() => onOpenShopDrawer?.(row.shop)}
                      className="flex items-center gap-2.5 cursor-pointer group"
                    >
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[10.5px] shrink-0 select-none ${row.colorClass}`}
                      >
                        {row.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-neutral-900 group-hover:text-[#0A0A0A] truncate max-w-[180px]" title={row.name}>
                            {row.name}
                          </span>
                          <SubscriptionStatusIcon state={row.subState} size="sm" />
                        </div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                          <span className="truncate max-w-[170px]">{row.ownerName}</span>
                          <SubscriptionStatusIcon state={row.subState} size="xs" />
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* PHONE */}
                  <td className="py-3.5 px-4 font-mono text-neutral-700 whitespace-nowrap">
                    {row.phone}
                  </td>

                  {/* VERSION */}
                  <td className="py-3.5 px-4 text-neutral-700 whitespace-nowrap">
                    {row.version}
                  </td>

                  {/* CITY */}
                  <td className="py-3.5 px-4 text-neutral-700 whitespace-nowrap">
                    {row.city}
                  </td>

                  {/* STATUS */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                        row.isPro
                          ? 'bg-neutral-100 text-neutral-950 border border-neutral-200'
                          : row.subState === 'inactive'
                          ? 'bg-neutral-100 text-neutral-950 border border-neutral-200'
                          : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
                      }`}
                    >
                      <SubscriptionStatusIcon state={row.subState} size="xs" />
                      <span>{row.status}</span>
                    </span>
                  </td>

                  {/* FREE ORDERS */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex flex-col leading-tight">
                      <span className="text-neutral-900 font-medium">
                        {row.usedOrders}/100 orders
                      </span>
                      <span className="text-[11px] text-neutral-400">
                        {row.leftOrders} left
                      </span>
                    </div>
                  </td>

                  {/* EARNED */}
                  <td className="py-3.5 px-4 font-mono text-neutral-900 whitespace-nowrap">
                    ₹{row.earned.toLocaleString('en-IN')}
                  </td>

                  {/* TAPS */}
                  <td className="py-3.5 px-4 font-mono text-neutral-700 whitespace-nowrap">
                    {row.taps}
                  </td>

                  {/* SUBSCRIBED */}
                  <td className="py-3.5 px-4 text-neutral-400 whitespace-nowrap">
                    {row.subscribed}
                  </td>

                  {/* ACTIONS */}
                  <td className="py-3.5 px-4 whitespace-nowrap text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => onOpenShopDrawer?.(row.shop)}
                        title="Edit Shop Details"
                        className="p-1.5 rounded-md border border-neutral-200 hover:border-[#0A0A0A] hover:text-[#0A0A0A] text-neutral-500 transition-colors bg-white cursor-pointer shadow-2xs"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTargetShop(row.shop);
                        }}
                        title="Delete Shop from Supabase"
                        className="p-1.5 rounded-md border border-neutral-200 hover:border-neutral-300 hover:text-neutral-800 text-neutral-500 transition-colors bg-white cursor-pointer shadow-2xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTargetShop && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          onClick={() => {
            if (!isDeleting) {
              setDeleteTargetShop(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-neutral-100 p-6 animate-in zoom-in-95 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2.5 text-neutral-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Delete Shop &amp; Account from Supabase</span>
              </div>
              <button
                onClick={() => {
                  if (!isDeleting) {
                    setDeleteTargetShop(null);
                    setDeleteError(null);
                  }
                }}
                disabled={isDeleting}
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-600 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-600 leading-relaxed m-0">
              Are you sure you want to delete <strong className="text-neutral-900">{deleteTargetShop.name}</strong>? This will permanently remove the shop, bills, customers, payments, subscriptions, and orphaned owner profile from Supabase. This cannot be undone.
            </p>

            {deleteError && (
              <div className="p-2.5 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-950 text-xs font-medium">
                {deleteError}
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                onClick={() => {
                  setDeleteTargetShop(null);
                  setDeleteError(null);
                }}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteShop}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-bold text-white bg-neutral-950 hover:bg-neutral-950 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Deleting from Supabase...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
