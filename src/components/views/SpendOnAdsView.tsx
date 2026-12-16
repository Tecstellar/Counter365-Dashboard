'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Download,
  FileSpreadsheet,
  Filter,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { Shop, Profile, ShopMember, Bill } from '../../types/database';
import {
  AdSpendEntry,
  deleteAdSpendEntry,
  fetchAdSpendEntries,
  resolveShopAdRegion,
  saveAdSpendEntry,
} from '../../services/adSpendService';
import { isShopTestAccount } from '../../services/testAccountsService';
import { resolveShopOwnerName } from '../../utils/subscriptionStatus';

interface SpendOnAdsViewProps {
  shops: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  bills?: Bill[];
  testAccountIds?: Set<string>;
  currentUserLabel?: string;
  onShowToast?: (msg: string) => void;
}

function getLocalDateKey(input?: string | Date | null): string {
  const d = input instanceof Date ? input : input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
}

function formatDisplayDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => parseInt(n, 10));
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatCprValue(amountSpent: number, totalUsers: number): string {
  if (!amountSpent || amountSpent <= 0 || !totalUsers || totalUsers <= 0) {
    return '—';
  }
  const cpr = amountSpent / totalUsers;
  return `₹${cpr.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SpendOnAdsView({
  shops = [],
  profiles = [],
  shopMembers = [],
  bills = [],
  testAccountIds = new Set<string>(),
  currentUserLabel = 'Super Admin',
  onShowToast,
}: SpendOnAdsViewProps) {
  const [entries, setEntries] = useState<AdSpendEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters: All Months + From Date -> To Date
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Top Form State (Select Date + Amount Spent)
  const todayKey = useMemo(() => getLocalDateKey(new Date()), []);
  const [formDate, setFormDate] = useState<string>(() => getLocalDateKey(new Date()));
  const [formAmount, setFormAmount] = useState<string>('');
  const [savingTopForm, setSavingTopForm] = useState(false);

  // Inline Row Edits by Date
  const [rowDrafts, setRowDrafts] = useState<Record<string, string>>({});
  const [savingDateKey, setSavingDateKey] = useState<string | null>(null);

  const loadSpendEntries = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdSpendEntries();
      setEntries(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSpendEntries();
    const onUpdate = () => loadSpendEntries();
    window.addEventListener('counterpro_ad_spend_updated', onUpdate);
    return () => window.removeEventListener('counterpro_ad_spend_updated', onUpdate);
  }, [loadSpendEntries]);

  // Exclude test accounts so acquisition metrics reflect genuine merchants
  const productionShops = useMemo(() => {
    return shops.filter(
      (s) =>
        !isShopTestAccount(
          s,
          testAccountIds,
          resolveShopOwnerName(s, profiles, shopMembers, bills)
        )
    );
  }, [shops, testAccountIds, profiles, shopMembers, bills]);

  const productionShopIds = useMemo(
    () => new Set(productionShops.map((s) => s.id)),
    [productionShops]
  );

  const entryByDate = useMemo(() => {
    const map = new Map<string, AdSpendEntry>();
    entries.forEach((e) => map.set(e.spend_date, e));
    return map;
  }, [entries]);

  // Pre-fill top form amount when changing date to one with saved spend
  useEffect(() => {
    const existing = entryByDate.get(formDate);
    setFormAmount(existing && existing.total_amount > 0 ? String(existing.total_amount) : '');
  }, [formDate, entryByDate]);

  // Region breakdown of user registrations per local date YYYY-MM-DD (including Others)
  const regionUsersByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        tamil_nadu: number;
        kerala: number;
        karnataka: number;
        andhra: number;
        telangana: number;
        others: number;
      }
    >();

    productionShops.forEach((s) => {
      const dk = getLocalDateKey(s.created_at);
      if (!dk) return;
      const cur = map.get(dk) || {
        total: 0,
        tamil_nadu: 0,
        kerala: 0,
        karnataka: 0,
        andhra: 0,
        telangana: 0,
        others: 0,
      };
      const region = resolveShopAdRegion(s);
      cur.total += 1;
      cur[region] += 1;
      map.set(dk, cur);
    });

    return map;
  }, [productionShops]);

  // Earliest operating month across real shops, saved ad spend, or explicit From-date filter
  const earliestMonthStart = useMemo(() => {
    const now = new Date();
    let earliest = new Date(now.getFullYear(), now.getMonth(), 1);
    const floorDate = new Date(2025, 0, 1);

    const considerDateKey = (dk: string) => {
      const dt = parseDateKeyLocal(dk);
      if (!dt || dt < floorDate) return;
      const mStart = new Date(dt.getFullYear(), dt.getMonth(), 1);
      if (mStart < earliest) earliest = mStart;
    };

    productionShops.forEach((s) => considerDateKey(getLocalDateKey(s.created_at)));
    entries.forEach((e) => considerDateKey(e.spend_date));
    if (fromDate) considerDateKey(fromDate);

    return earliest;
  }, [productionShops, entries, fromDate]);

  // Continuous list of YYYY-MM months from earliest month up to current month (descending)
  const availableMonths = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const startYear = earliestMonthStart.getFullYear();
    const startMonth = earliestMonthStart.getMonth();

    const months: string[] = [];
    let y = currentYear;
    let m = currentMonth;
    while (y > startYear || (y === startYear && m >= startMonth)) {
      months.push(`${y}-${String(m + 1).padStart(2, '0')}`);
      m--;
      if (m < 0) {
        m = 11;
        y--;
      }
    }
    return months;
  }, [earliestMonthStart]);

  const matchesActiveDateFilter = useCallback(
    (dateKey: string): boolean => {
      if (!dateKey) return false;
      if (monthFilter !== 'all' && !dateKey.startsWith(monthFilter)) return false;
      if (fromDate && dateKey < fromDate) return false;
      if (toDate && dateKey > toDate) return false;
      return true;
    },
    [monthFilter, fromDate, toDate]
  );

  // Build daily ledger rows for every calendar date from earliest operating month till today
  const dailyRows = useMemo(() => {
    const allDates = new Set<string>();

    const todayLocal = parseDateKeyLocal(todayKey) || new Date();
    const cursor = new Date(
      todayLocal.getFullYear(),
      todayLocal.getMonth(),
      todayLocal.getDate()
    );
    const rangeStart = new Date(
      earliestMonthStart.getFullYear(),
      earliestMonthStart.getMonth(),
      1
    );

    while (cursor >= rangeStart) {
      allDates.add(getLocalDateKey(cursor));
      cursor.setDate(cursor.getDate() - 1);
    }

    regionUsersByDate.forEach((_, dk) => allDates.add(dk));
    entries.forEach((e) => allDates.add(e.spend_date));

    const filteredDates = Array.from(allDates)
      .filter(matchesActiveDateFilter)
      .sort((a, b) => b.localeCompare(a));

    return filteredDates.map((dk) => {
      const counts = regionUsersByDate.get(dk) || {
        total: 0,
        tamil_nadu: 0,
        kerala: 0,
        karnataka: 0,
        andhra: 0,
        telangana: 0,
        others: 0,
      };
      const saved = entryByDate.get(dk);
      const savedAmount = saved ? saved.total_amount : 0;
      const draftStr = rowDrafts[dk];
      const effectiveAmount =
        draftStr !== undefined ? Math.max(0, Number(draftStr) || 0) : savedAmount;

      return {
        date: dk,
        totalUsers: counts.total,
        tamilNadu: counts.tamil_nadu,
        kerala: counts.kerala,
        karnataka: counts.karnataka,
        andhra: counts.andhra,
        telangana: counts.telangana,
        others: counts.others,
        savedAmount,
        draftValue: draftStr !== undefined ? draftStr : String(savedAmount),
        effectiveAmount,
        cprFormatted: formatCprValue(effectiveAmount, counts.total),
        hasSavedRecord: Boolean(saved && saved.total_amount > 0),
      };
    });
  }, [
    todayKey,
    earliestMonthStart,
    regionUsersByDate,
    entries,
    matchesActiveDateFilter,
    entryByDate,
    rowDrafts,
  ]);

  // Top 5 KPI card computations matching screenshot strip
  const summaryStats = useMemo(() => {
    const totalSpend = entries
      .filter((e) => matchesActiveDateFilter(e.spend_date))
      .reduce((acc, e) => acc + Number(e.total_amount || 0), 0);

    const totalUsers = productionShops.filter((s) =>
      matchesActiveDateFilter(getLocalDateKey(s.created_at))
    ).length;

    const todayUsers = regionUsersByDate.get(todayKey)?.total || 0;
    const todaySpend = entryByDate.get(todayKey)?.total_amount || 0;

    const shopGmv = bills
      .filter(
        (b) =>
          productionShopIds.has(b.shop_id) &&
          !b.is_cancelled &&
          !b.is_deleted &&
          b.status !== 'cancelled' &&
          b.status !== 'deleted' &&
          matchesActiveDateFilter(getLocalDateKey(b.issued_at || b.created_at))
      )
      .reduce(
        (acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        0
      );

    const savedDays = entries.filter(
      (e) => e.total_amount > 0 && matchesActiveDateFilter(e.spend_date)
    ).length;

    const latestSpendDate =
      entries.find((e) => e.total_amount > 0 && matchesActiveDateFilter(e.spend_date))
        ?.spend_date || todayKey;

    const cprText = formatCprValue(totalSpend, totalUsers);
    const todaySharePct =
      totalUsers > 0 ? ((todayUsers / totalUsers) * 100).toFixed(2) : '0.00';

    const regionTotals = dailyRows.reduce(
      (acc, r) => ({
        tamilNadu: acc.tamilNadu + r.tamilNadu,
        kerala: acc.kerala + r.kerala,
        karnataka: acc.karnataka + r.karnataka,
        andhra: acc.andhra + r.andhra,
        telangana: acc.telangana + r.telangana,
        others: acc.others + r.others,
      }),
      { tamilNadu: 0, kerala: 0, karnataka: 0, andhra: 0, telangana: 0, others: 0 }
    );

    return {
      datesTracked: dailyRows.length,
      savedDays,
      totalUsers,
      todayUsers,
      todaySpend,
      totalSpend,
      latestSpendDate,
      cprText,
      todaySharePct,
      shopGmv,
      regionTotals,
    };
  }, [
    entries,
    productionShops,
    productionShopIds,
    bills,
    matchesActiveDateFilter,
    regionUsersByDate,
    entryByDate,
    todayKey,
    dailyRows,
  ]);

  const handleSelectMonthPill = (mk: string) => {
    setMonthFilter(mk);
    if (mk === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const [y, m] = mk.split('-').map((n) => parseInt(n, 10));
    if (y && m) {
      const startKey = `${y}-${String(m).padStart(2, '0')}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const rawEndKey = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      setFromDate(startKey);
      setToDate(rawEndKey > todayKey ? todayKey : rawEndKey);
    }
  };

  const handleExportTable = (kind: 'csv' | 'excel') => {
    const headers = [
      'Date',
      'Total users',
      'Amount spent (INR)',
      'CPR (INR)',
      'Tamil Nadu',
      'Kerala',
      'Karnataka',
      'Andhra',
      'Telangana',
      'Others',
    ];
    const rows = dailyRows.map((r) => [
      `"${formatDisplayDate(r.date)}"`,
      r.totalUsers,
      r.effectiveAmount,
      `"${r.cprFormatted}"`,
      r.tamilNadu,
      r.kerala,
      r.karnataka,
      r.andhra,
      r.telangana,
      r.others,
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365_spend_on_ads_${monthFilter}_${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.(`Downloaded Spend on Ads ${kind === 'excel' ? 'Excel (CSV)' : 'CSV'}`);
  };

  const handleSaveTopForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDate) {
      onShowToast?.('Please select a date.');
      return;
    }

    const amountVal = Math.max(0, Number(formAmount) || 0);
    setSavingTopForm(true);
    try {
      const res = await saveAdSpendEntry({
        spend_date: formDate,
        total_amount: amountVal,
        tamil_nadu_amount: 0,
        kerala_amount: 0,
        karnataka_amount: 0,
        andhra_amount: 0,
        telangana_amount: 0,
        notes: '',
        updated_by: currentUserLabel,
      });

      if (res.success) {
        setRowDrafts((prev) => {
          const copy = { ...prev };
          delete copy[formDate];
          return copy;
        });
        await loadSpendEntries();
        onShowToast?.(
          `Saved ₹${amountVal.toLocaleString('en-IN')} spend for ${formatDisplayDate(formDate)}`
        );
      }
    } finally {
      setSavingTopForm(false);
    }
  };

  const handleSaveDailyRow = async (dateKey: string) => {
    const existing = entryByDate.get(dateKey);
    const rawDraft = rowDrafts[dateKey];
    const amountVal =
      rawDraft !== undefined ? Math.max(0, Number(rawDraft) || 0) : existing?.total_amount || 0;

    setSavingDateKey(dateKey);
    try {
      const res = await saveAdSpendEntry({
        spend_date: dateKey,
        total_amount: amountVal,
        tamil_nadu_amount: 0,
        kerala_amount: 0,
        karnataka_amount: 0,
        andhra_amount: 0,
        telangana_amount: 0,
        notes: existing?.notes || '',
        updated_by: currentUserLabel,
      });

      if (res.success) {
        setRowDrafts((prev) => {
          const copy = { ...prev };
          delete copy[dateKey];
          return copy;
        });
        await loadSpendEntries();
        onShowToast?.(
          `Saved ₹${amountVal.toLocaleString('en-IN')} spend for ${formatDisplayDate(dateKey)}`
        );
      }
    } finally {
      setSavingDateKey(null);
    }
  };

  const handleDeleteSpend = async (dateKey: string) => {
    await deleteAdSpendEntry(dateKey);
    setRowDrafts((prev) => {
      const copy = { ...prev };
      delete copy[dateKey];
      return copy;
    });
    await loadSpendEntries();
    onShowToast?.(`Cleared saved spend for ${formatDisplayDate(dateKey)}`);
  };

  return (
    <div className="space-y-4 font-sans text-slate-900 pb-10">
      {/* 1. Top 5 Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 shadow-2xs flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Dates Tracked
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-2">
            <span className="text-sm font-bold text-slate-900 font-mono">
              {summaryStats.datesTracked} dates
            </span>
            <span className="text-[11px] font-semibold text-[#EA580C]">
              {loading ? 'Syncing' : 'Persisted'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 shadow-2xs flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Total Users
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-2">
            <span className="text-sm font-bold text-slate-900 font-mono">
              {summaryStats.totalUsers} shops
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {summaryStats.todayUsers} today • ₹{summaryStats.todaySpend.toLocaleString('en-IN')} spend
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 shadow-2xs flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Total Ad Spend
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-2">
            <span className="text-sm font-bold text-slate-900 font-mono">
              ₹{summaryStats.totalSpend.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {summaryStats.latestSpendDate}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 shadow-2xs flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Blended CPR
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-2">
            <span className="text-sm font-bold text-[#EA580C] font-mono">
              {summaryStats.cprText}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {summaryStats.todaySharePct}% daily share
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 shadow-2xs flex flex-col justify-between col-span-2 md:col-span-1">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Merchant GMV
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-2">
            <span className="text-sm font-bold text-slate-900 font-mono">
              ₹{Math.round(summaryStats.shopGmv).toLocaleString('en-IN')}
            </span>
            <span
              className={`text-[11px] font-semibold ${
                summaryStats.savedDays > 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {summaryStats.savedDays > 0 ? `${summaryStats.savedDays} Days Logged` : 'No Spend Logged'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Top Single-Row Entry Form: SELECT DATE + AMOUNT SPENT (₹) + + Save Date Spend */}
      <form
        onSubmit={handleSaveTopForm}
        className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3"
      >
        <div className="flex-1 space-y-1">
          <label className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
            SELECT DATE
          </label>
          <div className="relative">
            <input
              type="date"
              required
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 font-mono focus:outline-none focus:border-[#EA580C]"
            />
          </div>
        </div>

        <div className="flex-1 space-y-1">
          <label className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
            AMOUNT SPENT (₹)
          </label>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 2500"
            value={formAmount}
            onChange={(e) => setFormAmount(e.target.value)}
            className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 font-mono focus:outline-none focus:border-[#EA580C]"
          />
        </div>

        <button
          type="submit"
          disabled={savingTopForm}
          className="px-5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs shadow-xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 h-[34px]"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{savingTopForm ? 'Saving...' : 'Save Date Spend'}</span>
        </button>
      </form>

      {/* 3. Main Ledger Card: Daily Ad Spend Ledger (All Months) */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {/* Card Header with Integrated Month Pills, From/To & Export Controls */}
        <div className="p-4 sm:px-5 border-b border-slate-100 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#EA580C]" />
                <h2 className="text-sm font-bold text-slate-900 m-0 tracking-tight">
                  Daily Ad Spend Ledger ({monthFilter === 'all' ? 'All Months' : formatMonthLabel(monthFilter)})
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 m-0">
                Enter the amount spent per day and press Enter or Save; cost per result (<strong>CPR = amount &divide; users</strong>) and the regional signup split are calculated automatically.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* All Months Dropdown */}
              <div className="relative flex items-center">
                <Filter className="w-3.5 h-3.5 text-[#EA580C] absolute left-2.5 pointer-events-none" />
                <select
                  value={monthFilter}
                  onChange={(e) => handleSelectMonthPill(e.target.value)}
                  className="pl-7 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
                >
                  <option value="all">All Months</option>
                  {availableMonths.map((mk) => (
                    <option key={mk} value={mk}>
                      {formatMonthLabel(mk)}
                    </option>
                  ))}
                </select>
              </div>

              {/* FROM -> TO Date Range + Apply */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs">
                <span className="text-[10px] font-bold uppercase text-slate-400">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setMonthFilter('all');
                  }}
                  className="text-xs text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                />
                <span className="text-slate-300">-</span>
                <span className="text-[10px] font-bold uppercase text-slate-400">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setMonthFilter('all');
                  }}
                  className="text-xs text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                />
              </div>

              {/* Download CSV / Excel / PDF / Refresh (IronDrobe Parity) */}
              <button
                type="button"
                onClick={() => handleExportTable('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Download CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportTable('excel')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Download Excel</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={loadSpendEntries}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#EA580C] ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              {(monthFilter !== 'all' || fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setMonthFilter('all');
                    setFromDate('');
                    setToDate('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFEDD5] text-[#C2410C] text-xs font-semibold hover:bg-[#FED7AA] cursor-pointer"
                  title="Reset filters"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* Month Filter Pills Row (IronDrobe Parity) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleSelectMonthPill('all')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                monthFilter === 'all' && !fromDate && !toDate
                  ? 'bg-[#EA580C] text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
              }`}
            >
              All
            </button>
            {availableMonths.map((mk) => (
              <button
                key={mk}
                type="button"
                onClick={() => handleSelectMonthPill(mk)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  monthFilter === mk
                    ? 'bg-[#EA580C] text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
                }`}
              >
                {formatMonthLabel(mk)}
              </button>
            ))}
          </div>
        </div>

        {/* Daily Ad Spend & Regional Users Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">DATE</th>
                <th className="py-3 px-4 text-center">TOTAL USERS</th>
                <th className="py-3 px-4">AMOUNT SPENT (STORED)</th>
                <th className="py-3 px-4 text-center">CPR (₹)</th>
                <th className="py-3 px-4 text-center">TAMIL NADU</th>
                <th className="py-3 px-4 text-center">KERALA</th>
                <th className="py-3 px-4 text-center">KARNATAKA</th>
                <th className="py-3 px-4 text-center">ANDHRA</th>
                <th className="py-3 px-4 text-center">TELANGANA</th>
                <th className="py-3 px-4 text-center">OTHERS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dailyRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No dates found matching the selected month or date range.
                  </td>
                </tr>
              ) : (
                dailyRows.map((row) => {
                  const isToday = row.date === todayKey;
                  const isDirty =
                    rowDrafts[row.date] !== undefined &&
                    Number(rowDrafts[row.date] || 0) !== row.savedAmount;

                  return (
                    <tr key={row.date} className="hover:bg-slate-50/60 transition-colors">
                      {/* DATE */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-bold text-slate-900">
                            {formatDisplayDate(row.date)}
                          </span>
                          {isToday && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FFEDD5] text-[#EA580C] text-[10px] font-bold">
                              Today
                            </span>
                          )}
                        </div>
                      </td>

                      {/* TOTAL USERS */}
                      <td className="py-3 px-4 text-center font-mono font-bold text-slate-900">
                        {row.totalUsers}
                      </td>

                      {/* AMOUNT SPENT (STORED) + Save button */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <div className="relative w-28">
                            <span className="text-xs font-mono text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.draftValue}
                              onChange={(e) =>
                                setRowDrafts((prev) => ({
                                  ...prev,
                                  [row.date]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveDailyRow(row.date);
                                }
                              }}
                              className={`w-full pl-6 pr-2 py-1 text-xs rounded-lg border font-mono font-semibold focus:outline-none ${
                                isDirty
                                  ? 'border-[#EA580C] bg-amber-50/50 text-slate-900'
                                  : 'border-slate-200 bg-white text-slate-900 focus:border-[#EA580C]'
                              }`}
                            />
                          </div>

                          <button
                            type="button"
                            disabled={savingDateKey === row.date}
                            onClick={() => handleSaveDailyRow(row.date)}
                            className="px-3 py-1 rounded-md bg-[#181311] hover:bg-black text-white font-bold text-[11px] cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            {savingDateKey === row.date ? '...' : 'Save'}
                          </button>

                          {row.hasSavedRecord && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSpend(row.date)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Clear saved spend"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* CPR */}
                      <td className="py-3 px-4 text-center font-mono font-bold text-slate-900">
                        {row.cprFormatted}
                      </td>

                      {/* TAMIL NADU */}
                      <td className="py-3 px-4 text-center font-mono font-bold text-[#EA580C]">
                        {row.tamilNadu}
                      </td>

                      {/* KERALA */}
                      <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700">
                        {row.kerala}
                      </td>

                      {/* KARNATAKA */}
                      <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700">
                        {row.karnataka}
                      </td>

                      {/* ANDHRA */}
                      <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700">
                        {row.andhra}
                      </td>

                      {/* TELANGANA */}
                      <td className="py-3 px-4 text-center font-semibold text-slate-700">
                        {row.telangana}
                      </td>

                      {/* OTHERS */}
                      <td className="py-3 px-4 text-center font-semibold text-slate-600">
                        {row.others}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {dailyRows.length > 0 && (
              <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 font-bold text-slate-900 text-xs">
                <tr>
                  <td className="py-3 px-4">Total ({dailyRows.length} days)</td>
                  <td className="py-3 px-4 text-center tabular-nums">{summaryStats.totalUsers}</td>
                  <td className="py-3 px-4 text-[#EA580C] tabular-nums">
                    ₹{summaryStats.totalSpend.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">{summaryStats.cprText}</td>
                  <td className="py-3 px-4 text-center text-[#EA580C] tabular-nums">
                    {summaryStats.regionTotals.tamilNadu}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">
                    {summaryStats.regionTotals.kerala}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">
                    {summaryStats.regionTotals.karnataka}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">
                    {summaryStats.regionTotals.andhra}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">
                    {summaryStats.regionTotals.telangana}
                  </td>
                  <td className="py-3 px-4 text-center tabular-nums">
                    {summaryStats.regionTotals.others}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Footer Summary Bar matching screenshot */}
        <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div>
            Showing <strong className="text-slate-900">{dailyRows.length} dates</strong> • Acquired{' '}
            <strong className="text-slate-900">{summaryStats.totalUsers} Shops</strong> • Budget Spent:{' '}
            <strong className="text-[#EA580C] font-mono">
              ₹{summaryStats.totalSpend.toLocaleString('en-IN')}
            </strong>
          </div>
          <div className="font-mono text-xs">
            Blended CPR:{' '}
            <strong className="text-slate-900">{summaryStats.cprText} / shop</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
