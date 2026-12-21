'use client';

import React, { useMemo, useState } from 'react';
import {
  FlaskConical,
  Search,
  Store,
  Phone,
  RotateCcw,
  Lock,
  Trash2,
  UserPlus,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { Shop, Bill, Profile, ShopMember, Payment } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import {
  TestAccountEntry,
  TestPhoneEntry,
  isPermanentTestAccount,
  isShopTestAccount,
  markPhoneAsTestAccount,
  unmarkPhoneAsTestAccount,
  unmarkShopAsTestAccount,
} from '../../services/testAccountsService';
import { Alert, Button, Input, Tag } from 'antd';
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
  testPhones?: TestPhoneEntry[];
  onRefreshTestAccounts: () => Promise<void> | void;
  onOpenShopDrawer: (shop: Shop) => void;
  onShowToast?: (msg: string) => void;
  currentUserLabel?: string;
}

function normalizePhone10(raw?: string | null): string {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? digits : '';
}

function formatIndianPhoneDisplay(phone10: string): string {
  const digits = normalizePhone10(phone10);
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phone10 || '—';
}

export function TestAccountsView({
  shops = [],
  bills = [],
  profiles = [],
  shopMembers = [],
  payments = [],
  subscriptions = [],
  testAccounts = [],
  testPhones = [],
  onRefreshTestAccounts,
  onOpenShopDrawer,
  onShowToast,
  currentUserLabel = 'Super Admin',
}: TestAccountsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [customReason, setCustomReason] = useState('Internal Counter365 QA / Test account');
  const [isSubmittingPhone, setIsSubmittingPhone] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    title: string;
    description?: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flaggedSort, setFlaggedSort] = useState<TableSortState>({ key: 'orders', dir: 'desc' });

  const testIdSet = useMemo(() => {
    const set = new Set<string>();
    testAccounts.forEach((t) => {
      if (t.shop_id) set.add(t.shop_id);
    });
    return set;
  }, [testAccounts]);

  const testPhoneSet = useMemo(() => {
    const set = new Set<string>();
    testPhones.forEach((p) => {
      const p10 = normalizePhone10(p.phone);
      if (p10) set.add(p10);
    });
    return set;
  }, [testPhones]);

  const entryByShopId = useMemo(() => {
    const map = new Map<string, TestAccountEntry>();
    testAccounts.forEach((t) => map.set(t.shop_id, t));
    return map;
  }, [testAccounts]);

  // Map canonical 10-digit phones -> all associated shops (via shop.phone, owner profile, or shop_members)
  const shopsByPhone = useMemo(() => {
    const profilePhoneById = new Map<string, string>();
    profiles.forEach((p) => {
      const p10 = normalizePhone10(p.phone);
      if (p.id && p10) profilePhoneById.set(p.id, p10);
    });

    const map = new Map<string, Shop[]>();
    const addPhoneShop = (p10: string, shop: Shop) => {
      if (!p10) return;
      const existing = map.get(p10) || [];
      if (!existing.some((s) => s.id === shop.id)) {
        map.set(p10, [...existing, shop]);
      }
    };

    const shopMap = new Map<string, Shop>();
    shops.forEach((s) => {
      if (!s?.id) return;
      shopMap.set(s.id, s);
      const sp = normalizePhone10(s.phone);
      if (sp) addPhoneShop(sp, s);
      const oid = (s as any).owner_id || s.owner_profile_id;
      if (oid && profilePhoneById.has(oid)) {
        addPhoneShop(profilePhoneById.get(oid)!, s);
      }
    });

    shopMembers.forEach((m) => {
      const shop = m.shop_id ? shopMap.get(m.shop_id) : undefined;
      if (!shop) return;
      const uid = m.user_id || m.profile_id;
      if (uid && profilePhoneById.has(uid)) {
        addPhoneShop(profilePhoneById.get(uid)!, shop);
      }
    });

    return map;
  }, [shops, profiles, shopMembers]);

  const flaggedShops = useMemo(() => {
    const flagged: Array<{
      shop: Shop;
      ownerName: string;
      ordersCount: number;
      revenue: number;
      subState: 'active' | 'inactive' | 'never';
      entry?: TestAccountEntry;
      isPermanent: boolean;
      matchedByPhone: boolean;
    }> = [];

    shops.forEach((shop) => {
      const ownerName = resolveShopOwnerName(shop, profiles, shopMembers, bills);
      const shopPhone10 = normalizePhone10(shop.phone);
      const isPhoneMatch = Boolean(shopPhone10 && testPhoneSet.has(shopPhone10));

      // Also check if owner/member phone is in testPhoneSet
      let linkedPhoneMatch = isPhoneMatch;
      if (!linkedPhoneMatch) {
        shopsByPhone.forEach((linkedShops, p10) => {
          if (!linkedPhoneMatch && testPhoneSet.has(p10) && linkedShops.some((ls) => ls.id === shop.id)) {
            linkedPhoneMatch = true;
          }
        });
      }

      if (!linkedPhoneMatch && !isShopTestAccount(shop, testIdSet, ownerName, testPhoneSet)) {
        return;
      }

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
      const subState = getShopSubscriptionState(shop.id, subscriptions, shop, payments);

      flagged.push({
        shop,
        ownerName,
        ordersCount: shopBills.length,
        revenue,
        subState,
        entry: entryByShopId.get(shop.id),
        isPermanent: isPermanentTestAccount(shop, ownerName),
        matchedByPhone: linkedPhoneMatch,
      });
    });

    return flagged;
  }, [
    shops,
    bills,
    profiles,
    shopMembers,
    subscriptions,
    payments,
    testIdSet,
    testPhoneSet,
    entryByShopId,
    shopsByPhone,
  ]);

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

  const matchedPhonesCount = useMemo(
    () => testPhones.filter((p) => (shopsByPhone.get(normalizePhone10(p.phone)) || []).length > 0).length,
    [testPhones, shopsByPhone]
  );
  const pendingPhonesCount = Math.max(0, testPhones.length - matchedPhonesCount);
  const totalTestOrders = flaggedShops.reduce((acc, s) => acc + s.ordersCount, 0);
  const totalTestRevenue = flaggedShops.reduce((acc, s) => acc + s.revenue, 0);

  const handleMarkPhoneSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFeedback(null);

    const p10 = normalizePhone10(phoneInput);
    if (!p10) {
      setFeedback({
        type: 'error',
        title: 'Invalid mobile number',
        description: 'Enter a valid 10-digit Indian mobile number (e.g. 9876543210 or +91 9876543210).',
      });
      return;
    }

    if (testPhoneSet.has(p10)) {
      setFeedback({
        type: 'error',
        title: `${formatIndianPhoneDisplay(p10)} is already designated as a test account`,
        description: 'Duplicate mobile numbers are skipped automatically.',
      });
      return;
    }

    setIsSubmittingPhone(true);
    try {
      const result = await markPhoneAsTestAccount(
        p10,
        currentUserLabel,
        customReason.trim() || 'Designated test mobile number'
      );

      if (!result.success) {
        setFeedback({
          type: 'error',
          title: result.duplicate ? 'Mobile number already exists' : 'Unable to mark test account',
          description: result.error,
        });
        onShowToast?.(result.error || 'Failed to add test mobile number');
        return;
      }

      setPhoneInput('');
      setFeedback({
        type: 'success',
        title: `Marked ${formatIndianPhoneDisplay(p10)} as a test account`,
        description: result.message,
      });
      onShowToast?.(result.message || `Marked ${formatIndianPhoneDisplay(p10)} as test account`);
      await onRefreshTestAccounts();
    } finally {
      setIsSubmittingPhone(false);
    }
  };

  const handleRemoveTestPhone = async (phone: string) => {
    setBusyId(`phone:${phone}`);
    setFeedback(null);
    try {
      const ok = await unmarkPhoneAsTestAccount(phone);
      if (ok) {
        setFeedback({
          type: 'success',
          title: `Removed ${formatIndianPhoneDisplay(phone)} from designated test numbers`,
          description: 'Future logins with this number will be treated as normal accounts.',
        });
        onShowToast?.(`Removed ${formatIndianPhoneDisplay(phone)} from test numbers`);
        await onRefreshTestAccounts();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreToOverview = async (shop: Shop) => {
    setBusyId(shop.id);
    try {
      await unmarkShopAsTestAccount(shop.id);
      await onRefreshTestAccounts();
      onShowToast?.(`Restored "${shop.name}" back to live Overview.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 font-sans text-slate-900 pb-12">
      {/* Header */}
      <div className="crm-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 text-neutral-950 flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-neutral-950 tracking-tight m-0">
              Test Accounts Sandbox
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5 m-0">
              Centralized test-account classification enforced across backend APIs, analytics, and customer tracking.
            </p>
          </div>
        </div>

        <SubscriptionBadgeLegend />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
            Test Accounts
          </div>
          <div className="text-2xl font-black font-mono text-neutral-950 mt-1">
            {flaggedShops.length}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Isolated from normal views</div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
            Designated Numbers
          </div>
          <div className="text-2xl font-black font-mono text-neutral-950 mt-1">
            {testPhones.length}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">
            {matchedPhonesCount} active · {pendingPhonesCount} pending signup
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
            Test Orders
          </div>
          <div className="text-2xl font-black font-mono text-neutral-950 mt-1">
            {totalTestOrders.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Generated by test accounts</div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
            Test Volume
          </div>
          <div className="text-2xl font-black font-mono text-neutral-950 mt-1">
            {formatINR(totalTestRevenue)}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Isolated GMV</div>
        </div>
      </div>

      {/* 1. Add Test Account by Mobile Number */}
      <div className="crm-panel p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-950 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 m-0">Add Test Account</h2>
              <p className="text-xs text-slate-500 mt-0.5 m-0">
                Enter any mobile number. Existing registered accounts are isolated immediately; unregistered numbers are automatically classified on first signup or login.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleMarkPhoneSubmit}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Mobile Number
            </label>
            <Input
              size="middle"
              prefix={<Phone className="w-3.5 h-3.5 text-slate-400 mr-1" />}
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="e.g. 9876543210 or +91 98765 43210"
              maxLength={18}
              disabled={isSubmittingPhone}
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Classification Note (Optional)
            </label>
            <Input
              size="middle"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="e.g. Internal QA device / Founder test mobile"
              disabled={isSubmittingPhone}
            />
          </div>

          <div className="md:col-span-3">
            <Button
              type="primary"
              htmlType="submit"
              loading={isSubmittingPhone}
              className="w-full"
              style={{ backgroundColor: '#0A0A0A', borderColor: '#0A0A0A', fontWeight: 600 }}
            >
              Mark as Test Account
            </Button>
          </div>
        </form>

        {feedback && (
          <Alert
            type={feedback.type}
            showIcon
            closable
            onClose={() => setFeedback(null)}
            message={feedback.title}
            description={feedback.description}
          />
        )}

        {/* Designated Mobile Numbers Registry */}
        <div className="border border-slate-200/80 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              Designated Test Mobile Numbers ({testPhones.length})
            </span>
            <span className="text-[11px] text-slate-400">
              Persistent backend rule across existing & future signups
            </span>
          </div>

          {testPhones.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">
              No mobile numbers designated yet. Add a number above to automatically isolate existing or future accounts using that phone.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-white text-[10.5px] font-mono font-bold uppercase text-slate-500">
                    <th className="py-2 px-4">Mobile Number</th>
                    <th className="py-2 px-4">Registration Status</th>
                    <th className="py-2 px-4">Note</th>
                    <th className="py-2 px-4">Added By</th>
                    <th className="py-2 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {testPhones.map((entry) => {
                    const p10 = normalizePhone10(entry.phone);
                    const matched = shopsByPhone.get(p10) || [];
                    return (
                      <tr key={entry.phone} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formatIndianPhoneDisplay(entry.phone)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {matched.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Tag
                                className="m-0 inline-flex items-center gap-1 font-semibold !bg-neutral-950 !text-white !border-neutral-950"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Registered ({matched.length})</span>
                              </Tag>
                              {matched.slice(0, 2).map((ms) => (
                                <button
                                  key={ms.id}
                                  type="button"
                                  onClick={() => onOpenShopDrawer(ms)}
                                  className="text-[11px] font-semibold text-neutral-950 hover:underline cursor-pointer"
                                >
                                  {ms.name || 'Unnamed Shop'}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <Tag
                              className="m-0 inline-flex items-center gap-1 font-semibold !bg-neutral-100 !text-neutral-700 !border-neutral-300"
                            >
                              <Clock className="w-3 h-3" />
                              <span>Pending Registration</span>
                            </Tag>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {entry.reason || 'Designated test mobile number'}
                        </td>
                        <td className="py-2.5 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                          <div>{entry.marked_by || 'Admin'}</div>
                          {entry.created_at && (
                            <div className="text-[10px] text-slate-400">
                              {new Date(entry.created_at).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyId === `phone:${entry.phone}`}
                            onClick={() => handleRemoveTestPhone(entry.phone)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-950 hover:text-white hover:border-neutral-950 font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                            title="Remove mobile number designation"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 2. Flagged Test Accounts Ledger */}
      <div className="crm-panel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 m-0">
              Flagged Test Accounts ({filteredFlagged.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 m-0">
              All registered shops classified as test accounts (isolated from Overview, Customer Tracking, and Analytics).
            </p>
          </div>

          <Input
            size="small"
            allowClear
            prefix={<Search className="w-3.5 h-3.5 text-slate-400" />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search flagged test accounts..."
            style={{ width: 260 }}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-mono font-bold uppercase text-slate-500">
                <SortableTh
                  label="Owner"
                  sortKey="owner"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  className="py-2.5 px-4"
                />
                <SortableTh
                  label="Shop Name"
                  sortKey="shop"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  className="py-2.5 px-4"
                />
                <SortableTh
                  label="Phone & City"
                  sortKey="phone"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  className="py-2.5 px-4"
                />
                <SortableTh
                  label="Orders"
                  sortKey="orders"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  defaultDir="desc"
                  align="center"
                  className="py-2.5 px-4"
                />
                <SortableTh
                  label="Volume"
                  sortKey="volume"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  defaultDir="desc"
                  align="right"
                  className="py-2.5 px-4"
                />
                <SortableTh
                  label="Note / Marked By"
                  sortKey="note"
                  sort={flaggedSort}
                  onSort={(k, d) => setFlaggedSort((prev) => nextSortState(prev, k, d))}
                  className="py-2.5 px-4"
                />
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredFlagged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No test accounts flagged yet. Enter a mobile number in Add Test Account above to classify an account.
                  </td>
                </tr>
              ) : (
                filteredFlagged.map(
                  ({ shop, ownerName, ordersCount, revenue, subState, entry, isPermanent, matchedByPhone }) => (
                    <tr key={shop.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{ownerName}</span>
                          <SubscriptionStatusIcon state={subState} size="xs" />
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-neutral-950 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenShopDrawer(shop)}
                          className="inline-flex items-center gap-1.5 hover:text-neutral-700 hover:underline cursor-pointer text-left"
                        >
                          <Store className="w-3.5 h-3.5 text-neutral-900" />
                          <span>{shop.name || 'Unnamed Shop'}</span>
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
                            (matchedByPhone
                              ? 'Matched designated test mobile number'
                              : isPermanent
                              ? 'Permanent Test Account (Always isolated)'
                              : 'Internal test account')}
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
                            className="px-2.5 py-1 rounded-md border border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-100 font-semibold cursor-pointer"
                            title="Open shop overview from Test Accounts"
                          >
                            Overview
                          </button>
                          {isPermanent ? (
                            <span
                              className="px-2.5 py-1 rounded-md bg-neutral-100 border border-neutral-300 text-neutral-800 font-semibold inline-flex items-center gap-1"
                              title="Permanent Counter365 test account — always kept in Test Accounts"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Permanent</span>
                            </span>
                          ) : matchedByPhone ? (
                            <span
                              className="px-2.5 py-1 rounded-md bg-neutral-950 border border-neutral-950 text-white font-semibold inline-flex items-center gap-1"
                              title="Matched via Designated Test Mobile Number — remove the mobile number above to unmark"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Phone Rule</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === shop.id}
                              onClick={() => handleRestoreToOverview(shop)}
                              className="px-2.5 py-1 rounded-md bg-white border border-neutral-300 text-neutral-900 hover:bg-neutral-950 hover:text-white hover:border-neutral-950 font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 transition-colors"
                              title="Restore back into normal listings"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Move to Overview</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
