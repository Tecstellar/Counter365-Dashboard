'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Shop, AccountDeletion, Profile, ShopMember, Staff, Bill, Payment, Customer } from '../../types/database';
import { ShopDetailDrawer } from '../modals/ShopDetailDrawer';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { useAuth } from '../../context/AuthContext';
import { Button, Tag } from 'antd';

interface IncompleteSignupsViewProps {
  shops?: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  staff?: Staff[];
  customers?: Customer[];
  bills?: Bill[];
  payments?: Payment[];
  subscriptions?: any[];
  accountDeletions?: AccountDeletion[];
  onOpenShopDrawer?: (shop: Shop) => void;
  onRefresh?: () => void;
  onShowToast?: (msg: string) => void;
}

interface IncompleteProfileRow {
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
  webOrApp: string;
  shopObj?: Shop;
  profileObj?: Profile;
}

interface OtpDropoffRow {
  id: string;
  phone: string;
  rawPhone: string;
  status: 'Pending OTP' | 'OTP expired' | 'Wrong OTP' | 'Too many attempts';
  statusBucket: 'pending' | 'expired' | 'wrong' | 'blocked';
  otpSent: string | null;
  expires: string | null;
  attempts: number;
  otpSendsCount: number;
  sessionId: string;
}

function formatDateTime(dateString?: string | null): string {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d
    .toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${datePart}, ${timePart}`;
}

export function IncompleteSignupsView({
  shops = [],
  profiles = [],
  shopMembers = [],
  staff = [],
  customers = [],
  bills = [],
  payments = [],
  subscriptions = [],
  accountDeletions = [],
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
}: IncompleteSignupsViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [period, setPeriod] = useState<'7days' | '30days' | '90days' | 'all'>(() => {
    if (typeof window === 'undefined') return '30days';
    return (sessionStorage.getItem('counter365_inc_period') as '7days' | '30days' | '90days' | 'all') || '30days';
  });
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'expired' | 'wrong' | 'blocked'>(() => {
    if (typeof window === 'undefined') return 'all';
    return (sessionStorage.getItem('counter365_inc_status') as 'all' | 'pending' | 'expired' | 'wrong' | 'blocked') || 'all';
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem('counter365_inc_period', period);
    sessionStorage.setItem('counter365_inc_status', statusFilter);
  }, [period, statusFilter]);
  const [isLoading, setIsLoading] = useState(true);
  const [serverSummary, setServerSummary] = useState<{
    incomplete: number;
    pending: number;
    expired: number;
    wrongOtp: number;
    blocked: number;
    incompleteProfiles: number;
    totalScanned: number;
  } | null>(null);
  const [incompleteProfiles, setIncompleteProfiles] = useState<IncompleteProfileRow[]>([]);
  const [otpDropoffs, setOtpDropoffs] = useState<OtpDropoffRow[]>([]);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [profileSort, setProfileSort] = useState<TableSortState<string>>({ key: 'createdAt', dir: 'desc' });
  const [otpSort, setOtpSort] = useState<TableSortState<string>>({ key: 'otpSent', dir: 'desc' });

  // In-page Shop Detail Drawer (preserves scroll & filter state matching IronDrobe)
  const [drawerShop, setDrawerShop] = useState<Shop | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/admin/incomplete-signups?period=${encodeURIComponent(period)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success) {
          setServerSummary(json.summary);
          setIncompleteProfiles(json.incompleteProfiles || []);
          setOtpDropoffs(json.otpDropoffs || []);
          return;
        }
      }
    } catch (e) {
      console.warn('Failed to load incomplete signups API:', e);
    } finally {
      setIsLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadData();
  }, [loadData, shops.length, profiles.length, accountDeletions.length, shopMembers.length]);

  const summary = serverSummary || {
    incomplete: otpDropoffs.length,
    pending: otpDropoffs.filter((s) => s.statusBucket === 'pending').length,
    expired: otpDropoffs.filter((s) => s.statusBucket === 'expired').length,
    wrongOtp: otpDropoffs.filter((s) => s.statusBucket === 'wrong').length,
    blocked: otpDropoffs.filter((s) => s.statusBucket === 'blocked').length,
    incompleteProfiles: incompleteProfiles.length,
    totalScanned: 0,
  };

  const sortedProfiles = useMemo(
    () =>
      sortByAccessors(incompleteProfiles, profileSort, {
        uid: (r) => r.uid,
        ownerName: (r) => r.ownerName || '',
        phone: (r) => r.phone,
        email: (r) => r.email,
        shopCode: (r) => r.shopCode,
        status: (r) => r.status,
        createdAt: (r) => new Date(r.createdAt || 0).getTime(),
        lastSignInAt: (r) => new Date(r.lastSignInAt || 0).getTime(),
        platform: (r) => r.platform,
        webOrApp: (r) => r.webOrApp,
      }),
    [incompleteProfiles, profileSort]
  );

  const filteredOtpRows = useMemo(() => {
    const base =
      statusFilter === 'all'
        ? otpDropoffs
        : otpDropoffs.filter((row) => row.statusBucket === statusFilter);
    return sortByAccessors(base, otpSort, {
      phone: (r) => r.phone,
      status: (r) => r.status,
      otpSent: (r) => new Date(r.otpSent || 0).getTime(),
      expires: (r) => new Date(r.expires || 0).getTime(),
      attempts: (r) => r.attempts,
      otpSendsCount: (r) => r.otpSendsCount,
      sessionId: (r) => r.sessionId,
    });
  }, [otpDropoffs, statusFilter, otpSort]);

  // Native window.confirm matching IronDrobe's exact safe OTP-only deletion flow
  const handleDeleteOtpSession = async (row: OtpDropoffRow) => {
    const confirmed = window.confirm(
      `Delete signup data for ${row.phone}?\n\nThis removes all OTP sessions and rate-limit records for this phone. It does not affect registered user accounts.`
    );
    if (!confirmed) return;

    setDeletingKey(row.id);
    try {
      const qs = `id=${encodeURIComponent(row.id)}&phone=${encodeURIComponent(row.rawPhone || row.phone)}`;
      const res = await fetch(`/api/admin/incomplete-signups?${qs}`, { method: 'DELETE' });
      if (res.ok) {
        onShowToast?.(`Cleared OTP signup sessions for ${row.phone}`);
        await loadData();
        onRefresh?.();
      } else {
        onShowToast?.('Failed to delete OTP session');
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleOpenProfile = (row: IncompleteProfileRow) => {
    if (row.shopObj) {
      setDrawerShop(row.shopObj);
      return;
    }
    // Synthesize a drawer-safe Shop view for unlinked Supabase profile accounts so staff can inspect or add response
    const synthShop: Shop = {
      id: row.uid,
      name: row.shopCode,
      phone: row.phone !== '—' ? row.phone : '',
      email: row.email !== '—' ? row.email : null,
      city: '',
      state: '',
      is_active: false,
      owner_profile_id: row.uid,
      created_at: row.createdAt || new Date().toISOString(),
      updated_at: row.lastSignInAt || row.createdAt || new Date().toISOString(),
    };
    if (onOpenShopDrawer && row.shopObj) {
      onOpenShopDrawer(row.shopObj);
    } else {
      setDrawerShop(synthShop);
    }
  };

  const handleExportCSV = () => {
    if (filteredOtpRows.length === 0) return;
    const headers = ['PHONE', 'STATUS', 'OTP SENT', 'EXPIRES', 'ATTEMPTS', 'OTP SENDS', 'SESSION'];
    const rows = filteredOtpRows.map((s) => [
      `"${s.phone}"`,
      `"${s.status}"`,
      `"${formatDateTime(s.otpSent)}"`,
      `"${formatDateTime(s.expires)}"`,
      s.attempts,
      s.otpSendsCount,
      `"${s.sessionId}"`,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `incomplete_signups_${period}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.('Exported OTP Drop-offs CSV');
  };

  return (
    <div className="space-y-6 font-sans text-neutral-900 pb-16">
      {/* 1. Page Header Matching IronDrobe */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 m-0">
          Incomplete signups
        </h1>
        <p className="text-xs text-neutral-500 mt-1 m-0">
          OTP phones that never finished verification, plus logged-in accounts that never filled shop profile details.
        </p>
      </div>

      {/* 2. DROP-OFF SUMMARY (All 6 Cards Always Visible on Top) */}
      <div className="crm-panel p-5 space-y-3.5">
        <div className="text-[10.5px] font-bold tracking-wider uppercase text-neutral-400">
          DROP-OFF SUMMARY
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Card 1: INCOMPLETE */}
          <div className="rounded-xl p-3.5 bg-neutral-100/70 border border-neutral-200/80">
            <div className="text-[10px] font-bold tracking-wider uppercase text-[#0A0A0A]">
              INCOMPLETE
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.incomplete}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Unique phones, no account</div>
          </div>

          {/* Card 2: PENDING OTP */}
          <div className="rounded-xl p-3.5 bg-neutral-100/70 border border-neutral-200/80">
            <div className="text-[10px] font-bold tracking-wider uppercase text-neutral-950">
              PENDING OTP
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.pending}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Sent, not expired yet</div>
          </div>

          {/* Card 3: EXPIRED */}
          <div className="rounded-xl p-3.5 bg-neutral-100/80 border border-neutral-200/80">
            <div className="text-[10px] font-bold tracking-wider uppercase text-neutral-950">
              EXPIRED
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.expired}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">OTP timed out</div>
          </div>

          {/* Card 4: WRONG OTP */}
          <div className="rounded-xl p-3.5 bg-neutral-100/70 border border-neutral-200/80">
            <div className="text-[10px] font-bold tracking-wider uppercase text-neutral-950">
              WRONG OTP
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.wrongOtp}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Failed verify attempts</div>
          </div>

          {/* Card 5: BLOCKED */}
          <div className="rounded-xl p-3.5 bg-neutral-100 border border-neutral-300/80">
            <div className="text-[10px] font-bold tracking-wider uppercase text-neutral-950">
              BLOCKED
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.blocked}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Too many attempts</div>
          </div>

          {/* Card 6: INCOMPLETE PROFILES */}
          <div className="rounded-xl p-3.5 bg-[#F4F4F5]/60 border border-[#0A0A0A]/30">
            <div className="text-[10px] font-bold tracking-wider uppercase text-[#262626]">
              INCOMPLETE PROFILES
            </div>
            <div className="text-2xl font-black text-neutral-900 mt-1 tabular-nums">
              {summary.incompleteProfiles}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Logged in, no shop details</div>
          </div>
        </div>
      </div>

      {/* 3. SECTION 1: INCOMPLETE PROFILES (10 Columns Matching IronDrobe) */}
      <div className="crm-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white">
          <h2 className="text-sm font-bold text-neutral-900 m-0">Incomplete profiles</h2>
          <span className="text-xs text-neutral-500">
            {incompleteProfiles.length} user{incompleteProfiles.length === 1 ? '' : 's'} with a Supabase account or stub missing full shop/owner/phone/location
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                <SortableTh label="UID" sortKey="uid" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-4" />
                <SortableTh label="NAME / OWNER" sortKey="ownerName" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="PHONE" sortKey="phone" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="EMAIL" sortKey="email" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="SHOP ID" sortKey="shopCode" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="STATUS" sortKey="status" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="CREATED" sortKey="createdAt" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} className="py-3 px-3" />
                <SortableTh label="LAST SIGN-IN" sortKey="lastSignInAt" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} className="py-3 px-3" />
                <SortableTh label="PLATFORM" sortKey="platform" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" align="center" className="py-3 px-3" />
                <SortableTh label="WEB / APP" sortKey="webOrApp" sort={profileSort} onSort={(k, d) => setProfileSort((s) => nextSortState(s, k, d))} defaultDir="asc" align="center" className="py-3 px-3" />
                <th className="py-3 px-4 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {sortedProfiles.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-neutral-400">
                    {isLoading ? 'Loading incomplete profiles...' : 'No incomplete user profiles found.'}
                  </td>
                </tr>
              ) : (
                sortedProfiles.map((row) => (
                  <tr key={row.uid} className="hover:bg-[#FAFAFA]/40 transition-colors">
                    <td className="py-3 px-4 max-w-[150px]">
                      <div className="truncate font-semibold text-neutral-800" title={row.uid}>
                        {row.uid}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(row)}
                        title="View incomplete signup details"
                        className="text-left font-bold text-[#0A0A0A] hover:text-[#262626] hover:underline cursor-pointer"
                      >
                        {row.ownerName && row.ownerName.trim() ? row.ownerName : '-'}
                      </button>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-700">{row.phone}</td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-600">{row.email}</td>
                    <td className="py-3 px-3 whitespace-nowrap font-semibold text-neutral-800">
                      {row.shopCode}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-neutral-100 text-neutral-950 border border-neutral-200">
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-500 text-[11.5px]">
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-500 text-[11.5px]">
                      {formatDateTime(row.lastSignInAt)}
                    </td>
                    <td className="py-3 px-3 text-center text-neutral-700">{row.platform}</td>
                    <td className="py-3 px-3 text-center text-neutral-700 font-medium">{row.webOrApp}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(row)}
                        className="text-[#0A0A0A] hover:text-[#262626] font-bold hover:underline cursor-pointer"
                      >
                        Open profile
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. SECTION 2: OTP DROP-OFFS (8 Columns Matching IronDrobe) */}
      <div className="crm-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-sm font-bold text-neutral-900 m-0">OTP drop-offs</h2>
            <span className="text-xs text-neutral-500">
              <strong className="text-neutral-800">{filteredOtpRows.length}</strong> phone{filteredOtpRows.length === 1 ? '' : 's'} &bull; scanned{' '}
              <strong className="text-neutral-800">{summary.totalScanned.toLocaleString('en-IN')}</strong> OTP sessions
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Period Segmented Control */}
            <div
              role="group"
              aria-label="Period"
              className="inline-flex p-0.5 bg-neutral-100 rounded-lg border border-neutral-200/70"
            >
              {(
                [
                  { key: '7days', label: '7 days' },
                  { key: '30days', label: '30 days' },
                  { key: '90days', label: '90 days' },
                  { key: 'all', label: 'All loaded' },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  className={`px-3 py-1 rounded-md text-xs transition-all cursor-pointer ${
                    period === p.key
                      ? 'bg-[#0A0A0A] text-white font-bold shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900 font-medium'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Filter by Status */}
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-700 focus:outline-none focus:border-[#0A0A0A] cursor-pointer"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending OTP</option>
              <option value="expired">Expired</option>
              <option value="wrong">Wrong OTP</option>
              <option value="blocked">Blocked</option>
            </select>

            {/* Export CSV (Admin & Super Admin only) */}
            {isAdminOrSuperAdmin && (
              <button
                type="button"
                disabled={filteredOtpRows.length === 0}
                onClick={handleExportCSV}
                className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Export CSV
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                <SortableTh label="PHONE" sortKey="phone" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-4" />
                <SortableTh label="STATUS" sortKey="status" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <SortableTh label="OTP SENT" sortKey="otpSent" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} className="py-3 px-3" />
                <SortableTh label="EXPIRES" sortKey="expires" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} className="py-3 px-3" />
                <SortableTh label="ATTEMPTS" sortKey="attempts" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                <SortableTh label="OTP SENDS" sortKey="otpSendsCount" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                <SortableTh label="SESSION" sortKey="sessionId" sort={otpSort} onSort={(k, d) => setOtpSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                <th className="py-3 px-4 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredOtpRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-neutral-400">
                    {isLoading ? 'Scanning OTP sessions...' : 'No incomplete signups in this period.'}
                  </td>
                </tr>
              ) : (
                filteredOtpRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAFAFA]/40 transition-colors">
                    <td className="py-3 px-4 font-semibold text-neutral-900 whitespace-nowrap">
                      {row.phone}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          row.statusBucket === 'pending'
                            ? 'bg-neutral-100 text-neutral-950 border-neutral-200'
                            : row.statusBucket === 'expired'
                            ? 'bg-neutral-100 text-neutral-950 border-neutral-200'
                            : 'bg-neutral-100 text-neutral-950 border-neutral-200'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-600 text-[11.5px]">
                      {formatDateTime(row.otpSent)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-600 text-[11.5px]">
                      {formatDateTime(row.expires)}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums text-neutral-800 font-medium">
                      {row.attempts}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums text-neutral-800 font-semibold">
                      {row.otpSendsCount}
                    </td>
                    <td className="py-3 px-3 text-neutral-500 whitespace-nowrap">{row.sessionId}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={deletingKey === row.id}
                        onClick={() => handleDeleteOtpSession(row)}
                        className="px-3 py-1 rounded-md bg-neutral-950 hover:bg-neutral-950 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        {deletingKey === row.id ? '...' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Footer Methodology Copy (IronDrobe Parity) */}
      <div className="text-[11.5px] text-neutral-500 px-1 leading-relaxed">
        Incomplete profiles are hidden from Overview All shops and listed above. OTP drop-offs come from{' '}
        <code className="px-1.5 py-0.5 rounded bg-neutral-200/70 text-neutral-800">otp_sessions</code>{' '}
        (latest session per phone). Delete removes OTP sessions and rate-limit data only — it does not delete registered users accounts.
      </div>

      {/* IN-PAGE SHOP DETAIL DRAWER */}
      <ShopDetailDrawer
        shop={drawerShop}
        profiles={profiles}
        staff={staff}
        customers={customers}
        bills={bills}
        payments={payments}
        subscriptions={subscriptions}
        onClose={() => setDrawerShop(null)}
        onRefresh={() => {
          loadData();
          onRefresh?.();
        }}
      />
    </div>
  );
}
