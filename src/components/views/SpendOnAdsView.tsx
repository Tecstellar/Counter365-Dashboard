'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Megaphone,
  Calendar,
  Users,
  IndianRupee,
  Save,
  RotateCcw,
  Trash2,
  MapPin,
  CheckCircle2,
  TrendingDown,
} from 'lucide-react';
import { Shop, Profile, ShopMember, Bill } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import {
  AdSpendEntry,
  AdRegionKey,
  SOUTH_INDIA_REGIONS,
  calculateCpr,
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

function formatCurrencyExact(amount: number | null): string {
  if (amount === null || !isFinite(amount)) return '—';
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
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

  // Top Form State (Date + Amount Spent + Regional Split)
  const [formDate, setFormDate] = useState<string>(() => getLocalDateKey(new Date()));
  const [formAmount, setFormAmount] = useState<string>('');
  const [formRegions, setFormRegions] = useState<Record<AdRegionKey, string>>({
    tamil_nadu: '',
    kerala: '',
    karnataka: '',
    andhra: '',
    telangana: '',
  });
  const [formNotes, setFormNotes] = useState<string>('');
  const [savingTopForm, setSavingTopForm] = useState(false);

  // Inline Row Draft Edits by Date (YYYY-MM-DD -> string amount)
  const [rowDrafts, setRowDrafts] = useState<Record<string, string>>({});
  const [savingDateKey, setSavingDateKey] = useState<string | null>(null);
  const [savingRegionKey, setSavingRegionKey] = useState<AdRegionKey | null>(null);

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

  // Exclude test accounts so Total Users reflects genuine customer acquisitions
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

  const entryByDate = useMemo(() => {
    const map = new Map<string, AdSpendEntry>();
    entries.forEach((e) => map.set(e.spend_date, e));
    return map;
  }, [entries]);

  // Sync top form fields when picking a date that already has saved spend
  useEffect(() => {
    const existing = entryByDate.get(formDate);
    if (existing) {
      setFormAmount(existing.total_amount > 0 ? String(existing.total_amount) : '');
      setFormRegions({
        tamil_nadu: existing.tamil_nadu_amount > 0 ? String(existing.tamil_nadu_amount) : '',
        kerala: existing.kerala_amount > 0 ? String(existing.kerala_amount) : '',
        karnataka: existing.karnataka_amount > 0 ? String(existing.karnataka_amount) : '',
        andhra: existing.andhra_amount > 0 ? String(existing.andhra_amount) : '',
        telangana: existing.telangana_amount > 0 ? String(existing.telangana_amount) : '',
      });
      setFormNotes(existing.notes || '');
    } else {
      setFormAmount('');
      setFormRegions({
        tamil_nadu: '',
        kerala: '',
        karnataka: '',
        andhra: '',
        telangana: '',
      });
      setFormNotes('');
    }
  }, [formDate, entryByDate]);

  // Count real registered users grouped by local date YYYY-MM-DD
  const usersByDate = useMemo(() => {
    const map = new Map<string, number>();
    productionShops.forEach((s) => {
      const dk = getLocalDateKey(s.created_at);
      if (dk) {
        map.set(dk, (map.get(dk) || 0) + 1);
      }
    });
    return map;
  }, [productionShops]);

  // Available months dropdown options from both shops & ad spend entries
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    productionShops.forEach((s) => {
      const dk = getLocalDateKey(s.created_at);
      if (dk) set.add(dk.slice(0, 7));
    });
    entries.forEach((e) => {
      if (e.spend_date) set.add(e.spend_date.slice(0, 7));
    });
    set.add(getLocalDateKey(new Date()).slice(0, 7));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [productionShops, entries]);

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

  // Build unified daily rows: every date with saved spend OR registered users matching filter
  const dailyRows = useMemo(() => {
    const allDates = new Set<string>();
    usersByDate.forEach((_, dk) => allDates.add(dk));
    entries.forEach((e) => allDates.add(e.spend_date));

    const filteredDates = Array.from(allDates)
      .filter(matchesActiveDateFilter)
      .sort((a, b) => b.localeCompare(a));

    return filteredDates.map((dk) => {
      const saved = entryByDate.get(dk);
      const totalUsers = usersByDate.get(dk) || 0;
      const savedAmount = saved ? saved.total_amount : 0;
      const draftStr = rowDrafts[dk];
      const effectiveAmount =
        draftStr !== undefined ? Math.max(0, Number(draftStr) || 0) : savedAmount;

      return {
        date: dk,
        totalUsers,
        savedAmount,
        draftValue: draftStr !== undefined ? draftStr : savedAmount > 0 ? String(savedAmount) : '',
        effectiveAmount,
        cpr: calculateCpr(effectiveAmount, totalUsers),
        savedEntry: saved || null,
      };
    });
  }, [usersByDate, entries, matchesActiveDateFilter, entryByDate, rowDrafts]);

  // Compute filtered regional summary across Tamil Nadu, Kerala, Karnataka, Andhra, Telangana
  const regionSummaryRows = useMemo(() => {
    const filteredShops = productionShops.filter((s) =>
      matchesActiveDateFilter(getLocalDateKey(s.created_at))
    );
    const filteredEntries = entries.filter((e) => matchesActiveDateFilter(e.spend_date));
    const currentFormEntry = entryByDate.get(formDate);

    return SOUTH_INDIA_REGIONS.map((region) => {
      const regionUsers = filteredShops.filter(
        (s) => resolveShopAdRegion(s) === region.key
      ).length;

      const periodRegionSpend = filteredEntries.reduce(
        (acc, e) => acc + Number(e[region.field] || 0),
        0
      );

      const selectedDateValue =
        formRegions[region.key] !== ''
          ? Math.max(0, Number(formRegions[region.key]) || 0)
          : Number(currentFormEntry?.[region.field] || 0);

      return {
        ...region,
        totalUsers: regionUsers,
        amountSpent: periodRegionSpend,
        cpr: calculateCpr(periodRegionSpend, regionUsers),
        selectedDateInput: formRegions[region.key],
        selectedDateValue,
      };
    });
  }, [productionShops, entries, matchesActiveDateFilter, entryByDate, formDate, formRegions]);

  // Overall Filtered KPI Totals
  const totals = useMemo(() => {
    const totalSpend = entries
      .filter((e) => matchesActiveDateFilter(e.spend_date))
      .reduce((acc, e) => acc + Number(e.total_amount || 0), 0);
    const totalUsers = productionShops.filter((s) =>
      matchesActiveDateFilter(getLocalDateKey(s.created_at))
    ).length;
    const savedDays = entries.filter(
      (e) => e.total_amount > 0 && matchesActiveDateFilter(e.spend_date)
    ).length;
    const regionalTotal = regionSummaryRows.reduce((acc, r) => acc + r.amountSpent, 0);

    return {
      totalSpend,
      totalUsers,
      cpr: calculateCpr(totalSpend, totalUsers),
      savedDays,
      regionalTotal,
    };
  }, [entries, productionShops, matchesActiveDateFilter, regionSummaryRows]);

  const handleRegionInputChange = (regionKey: AdRegionKey, val: string) => {
    const next = { ...formRegions, [regionKey]: val };
    setFormRegions(next);
    const sum =
      (Number(next.tamil_nadu) || 0) +
      (Number(next.kerala) || 0) +
      (Number(next.karnataka) || 0) +
      (Number(next.andhra) || 0) +
      (Number(next.telangana) || 0);
    if (sum > 0) {
      setFormAmount(String(Math.round(sum * 100) / 100));
    }
  };

  // Live preview metrics for the selected date in Top Form
  const topFormUsersCount = usersByDate.get(formDate) || 0;
  const topFormNumericAmount = Math.max(0, Number(formAmount) || 0);
  const topFormEstimatedCpr = calculateCpr(topFormNumericAmount, topFormUsersCount);

  const handleSaveTopForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDate) {
      onShowToast?.('Please select a date.');
      return;
    }

    const tn = Math.max(0, Number(formRegions.tamil_nadu) || 0);
    const kl = Math.max(0, Number(formRegions.kerala) || 0);
    const ka = Math.max(0, Number(formRegions.karnataka) || 0);
    const ap = Math.max(0, Number(formRegions.andhra) || 0);
    const ts = Math.max(0, Number(formRegions.telangana) || 0);
    const regionSum = tn + kl + ka + ap + ts;
    const finalTotal = topFormNumericAmount > 0 ? topFormNumericAmount : regionSum;

    setSavingTopForm(true);
    try {
      const res = await saveAdSpendEntry({
        spend_date: formDate,
        total_amount: finalTotal,
        tamil_nadu_amount: tn,
        kerala_amount: kl,
        karnataka_amount: ka,
        andhra_amount: ap,
        telangana_amount: ts,
        notes: formNotes.trim(),
        updated_by: currentUserLabel,
      });

      if (res.success && res.entry) {
        setRowDrafts((prev) => {
          const copy = { ...prev };
          delete copy[formDate];
          return copy;
        });
        await loadSpendEntries();
        onShowToast?.(`Saved ₹${finalTotal.toLocaleString('en-IN')} ad spend for ${formatDisplayDate(formDate)}`);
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
        tamil_nadu_amount: existing?.tamil_nadu_amount || 0,
        kerala_amount: existing?.kerala_amount || 0,
        karnataka_amount: existing?.karnataka_amount || 0,
        andhra_amount: existing?.andhra_amount || 0,
        telangana_amount: existing?.telangana_amount || 0,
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
        onShowToast?.(`Saved ₹${amountVal.toLocaleString('en-IN')} spend for ${formatDisplayDate(dateKey)}`);
      }
    } finally {
      setSavingDateKey(null);
    }
  };

  const handleSaveSingleRegionForDate = async (regionKey: AdRegionKey) => {
    if (!formDate) return;
    const existing = entryByDate.get(formDate);
    const nextRegions = {
      tamil_nadu:
        formRegions.tamil_nadu !== ''
          ? Math.max(0, Number(formRegions.tamil_nadu) || 0)
          : existing?.tamil_nadu_amount || 0,
      kerala:
        formRegions.kerala !== ''
          ? Math.max(0, Number(formRegions.kerala) || 0)
          : existing?.kerala_amount || 0,
      karnataka:
        formRegions.karnataka !== ''
          ? Math.max(0, Number(formRegions.karnataka) || 0)
          : existing?.karnataka_amount || 0,
      andhra:
        formRegions.andhra !== ''
          ? Math.max(0, Number(formRegions.andhra) || 0)
          : existing?.andhra_amount || 0,
      telangana:
        formRegions.telangana !== ''
          ? Math.max(0, Number(formRegions.telangana) || 0)
          : existing?.telangana_amount || 0,
    };

    const regionSum =
      nextRegions.tamil_nadu +
      nextRegions.kerala +
      nextRegions.karnataka +
      nextRegions.andhra +
      nextRegions.telangana;

    setSavingRegionKey(regionKey);
    try {
      const res = await saveAdSpendEntry({
        spend_date: formDate,
        total_amount: regionSum > 0 ? regionSum : existing?.total_amount || 0,
        tamil_nadu_amount: nextRegions.tamil_nadu,
        kerala_amount: nextRegions.kerala,
        karnataka_amount: nextRegions.karnataka,
        andhra_amount: nextRegions.andhra,
        telangana_amount: nextRegions.telangana,
        notes: existing?.notes || formNotes.trim(),
        updated_by: currentUserLabel,
      });

      if (res.success) {
        await loadSpendEntries();
        const regionLabel = SOUTH_INDIA_REGIONS.find((r) => r.key === regionKey)?.label || regionKey;
        onShowToast?.(`Saved ${regionLabel} ad spend for ${formatDisplayDate(formDate)}`);
      }
    } finally {
      setSavingRegionKey(null);
    }
  };

  const handleDeleteSpend = async (dateKey: string) => {
    if (!window.confirm(`Remove ad spend record for ${formatDisplayDate(dateKey)}?`)) return;
    await deleteAdSpendEntry(dateKey);
    setRowDrafts((prev) => {
      const copy = { ...prev };
      delete copy[dateKey];
      return copy;
    });
    await loadSpendEntries();
    onShowToast?.(`Removed ad spend record for ${formatDisplayDate(dateKey)}`);
  };

  return (
    <div className="space-y-5 font-sans text-slate-900 pb-12">
      {/* 1. Top Form: Select Date & Enter Amount Spent */}
      <form
        onSubmit={handleSaveTopForm}
        className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFEDD5] text-[#EA580C] border border-[#FED7AA] flex items-center justify-center shrink-0">
              <Megaphone className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight m-0">
                Record Spend on Ads
              </h2>
              <p className="text-xs text-slate-500 m-0">
                Select any date and enter total or regional ad spend — CPR auto-calculates against registered users.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs bg-[#F8F3F0] px-3 py-1.5 rounded-lg border border-slate-200/80">
            <span className="text-slate-500">Users on {formatDisplayDate(formDate)}:</span>
            <strong className="font-mono text-slate-900">{topFormUsersCount}</strong>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500">Est. CPR:</span>
            <strong className="font-mono text-[#EA580C]">
              {formatCurrencyExact(topFormEstimatedCpr)}
            </strong>
          </div>
        </div>

        {/* Main Inputs Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              Select Date *
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#EA580C]"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              Total Amount Spent (₹) *
            </label>
            <div className="relative">
              <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="number"
                min="0"
                step="any"
                placeholder="e.g. 2500"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white font-mono font-semibold focus:outline-none focus:border-[#EA580C]"
              />
            </div>
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              Campaign Note (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Meta Lead Ads / Google Search South India"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#EA580C]"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingTopForm}
              className="w-full py-2 px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTopForm ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Optional Per-Region Spend Split Row */}
        <div className="pt-2 border-t border-slate-100">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center justify-between flex-wrap gap-1">
            <span>Regional Spend Breakdown for {formatDisplayDate(formDate)} (Auto-sums Total)</span>
            <span className="font-mono text-slate-400">Optional per-region split</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {SOUTH_INDIA_REGIONS.map((region) => (
              <div
                key={region.key}
                className="bg-[#F8F3F0]/70 rounded-lg border border-slate-200/80 p-2 space-y-1"
              >
                <label className="text-[10.5px] font-bold text-slate-700 flex items-center justify-between">
                  <span>{region.label}</span>
                  <span className="text-[9.5px] font-mono text-slate-400">{region.shortCode}</span>
                </label>
                <div className="relative">
                  <span className="text-[11px] font-mono text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={formRegions[region.key]}
                    onChange={(e) => handleRegionInputChange(region.key, e.target.value)}
                    className="w-full pl-6 pr-2 py-1 text-xs rounded-md border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* 2. Filter Bar: All Months + From Date -> To Date */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Month Filter */}
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Month:
            </label>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
            >
              <option value="all">All Months</option>
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          {/* From Date -> To Date */}
          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              From:
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#EA580C]"
            />
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              To:
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#EA580C]"
            />
          </div>

          {(monthFilter !== 'all' || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setMonthFilter('all');
                setFromDate('');
                setToDate('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFEDD5] text-[#C2410C] text-xs font-semibold hover:bg-[#FED7AA] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500 font-mono">
          Showing <strong className="text-slate-900">{dailyRows.length}</strong> date(s)
        </div>
      </div>

      {/* 3. KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Total Amount Spent
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-1">
            {formatINR(totals.totalSpend)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {monthFilter === 'all' ? 'All filtered dates' : formatMonthLabel(monthFilter)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Total Users Joined
          </div>
          <div className="text-2xl font-black font-mono text-emerald-700 mt-1">
            {totals.totalUsers.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Real registered shops</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            CPR (Cost Per Region)
          </div>
          <div className="text-2xl font-black font-mono text-[#EA580C] mt-1">
            {formatCurrencyExact(totals.cpr)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Total Spend / Total Users</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
            Ad Spend Entries
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 mt-1">
            {totals.savedDays}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Stored in Supabase</div>
        </div>
      </div>

      {/* 4. Main Daily Spend on Ads Table: Date, Total Users, Amount Spent, CPR, Save */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 m-0">
              Daily Spend on Ads &amp; CPR Ledger
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 m-0">
              Edit Amount Spent directly on any date row and click Save to update database &amp; CPR.
            </p>
          </div>
          {loading && <span className="text-xs font-mono text-slate-400">Syncing...</span>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-mono font-bold uppercase text-slate-500">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-center">Total Users</th>
                <th className="py-2.5 px-4">Amount Spent (₹)</th>
                <th className="py-2.5 px-4 text-right">CPR (Cost Per Region)</th>
                <th className="py-2.5 px-4">Region Split / Notes</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dailyRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No dates match the selected month or date range. Use the form above to record spend for any date.
                  </td>
                </tr>
              ) : (
                dailyRows.map((row) => {
                  const isDirty =
                    rowDrafts[row.date] !== undefined &&
                    Number(rowDrafts[row.date] || 0) !== row.savedAmount;
                  const regionBadges = row.savedEntry
                    ? SOUTH_INDIA_REGIONS.filter(
                        (reg) => Number(row.savedEntry?.[reg.field] || 0) > 0
                      )
                    : [];

                  return (
                    <tr key={row.date} className="hover:bg-slate-50/60 transition-colors">
                      {/* Date */}
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatDisplayDate(row.date)}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-400">{row.date}</div>
                      </td>

                      {/* Total Users */}
                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-xs font-bold ${
                            row.totalUsers > 0
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Users className="w-3 h-3" />
                          <span>{row.totalUsers}</span>
                        </span>
                      </td>

                      {/* Amount Spent Inline Input */}
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="relative w-36">
                          <span className="text-xs font-mono text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={row.draftValue}
                            onChange={(e) =>
                              setRowDrafts((prev) => ({
                                ...prev,
                                [row.date]: e.target.value,
                              }))
                            }
                            className={`w-full pl-6 pr-2.5 py-1.5 text-xs rounded-lg border font-mono font-semibold focus:outline-none ${
                              isDirty
                                ? 'border-[#EA580C] bg-amber-50/50 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-900 focus:border-[#EA580C]'
                            }`}
                          />
                        </div>
                      </td>

                      {/* CPR (Cost Per Region) */}
                      <td className="py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap">
                        {row.cpr !== null ? (
                          <span className="text-[#EA580C]">{formatCurrencyExact(row.cpr)}</span>
                        ) : (
                          <span className="text-slate-400 font-normal">—</span>
                        )}
                      </td>

                      {/* Region Split / Notes */}
                      <td className="py-2.5 px-4 text-[11px] text-slate-600">
                        {regionBadges.length > 0 ? (
                          <div className="flex items-center gap-1 flex-wrap">
                            {regionBadges.map((reg) => (
                              <span
                                key={reg.key}
                                className="px-1.5 py-0.5 rounded bg-[#F8F3F0] border border-slate-200 font-mono text-[10px] text-slate-700"
                              >
                                {reg.shortCode}: ₹
                                {Number(row.savedEntry?.[reg.field] || 0).toLocaleString('en-IN')}
                              </span>
                            ))}
                          </div>
                        ) : row.savedEntry?.notes ? (
                          <span className="text-slate-500">{row.savedEntry.notes}</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Save + Delete Actions */}
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingDateKey === row.date}
                            onClick={() => handleSaveDailyRow(row.date)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                              isDirty || row.savedAmount === 0
                                ? 'bg-[#EA580C] hover:bg-[#C2410C] text-white shadow-2xs'
                                : 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {row.savedAmount > 0 && !isDirty ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            <span>{savingDateKey === row.date ? 'Saving...' : 'Save'}</span>
                          </button>

                          {row.savedEntry && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSpend(row.date)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {dailyRows.length > 0 && (
              <tfoot className="bg-slate-50/90 border-t border-slate-200 text-xs font-bold text-slate-900">
                <tr>
                  <td className="py-3 px-4 font-mono uppercase">Total</td>
                  <td className="py-3 px-4 text-center font-mono">{totals.totalUsers}</td>
                  <td className="py-3 px-4 font-mono text-slate-900">
                    {formatINR(totals.totalSpend)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#EA580C]">
                    {formatCurrencyExact(totals.cpr)}
                  </td>
                  <td colSpan={2} className="py-3 px-4 text-[11px] text-slate-400 font-normal">
                    Calculated across filtered range
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* 5. Regional Performance & CPR Breakdown: Tamil Nadu, Kerala, Karnataka, Andhra, Telangana */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#EA580C]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 m-0">
                Regions &amp; Cost Per Region (CPR)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 m-0">
                South India regional breakdown: Tamil Nadu, Kerala, Karnataka, Andhra, and Telangana.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500 bg-[#F8F3F0] px-2.5 py-1 rounded-md border border-slate-200">
            Quick Edit Date: <strong className="text-slate-900">{formatDisplayDate(formDate)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-mono font-bold uppercase text-slate-500">
                <th className="py-2.5 px-4">Region</th>
                <th className="py-2.5 px-4 text-center">Total Users</th>
                <th className="py-2.5 px-4 text-right">Amount Spent (Period)</th>
                <th className="py-2.5 px-4 text-right">CPR (Cost Per Region)</th>
                <th className="py-2.5 px-4">Enter Spend ({formDate})</th>
                <th className="py-2.5 px-4 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {regionSummaryRows.map((reg) => (
                <tr key={reg.key} className="hover:bg-slate-50/60 transition-colors">
                  {/* Region Name */}
                  <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#FFEDD5] text-[#C2410C] font-mono text-[10px] font-bold">
                        {reg.shortCode}
                      </span>
                      <span>{reg.label}</span>
                    </div>
                  </td>

                  {/* Total Users in Region */}
                  <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                    {reg.totalUsers}
                  </td>

                  {/* Period Spend */}
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                    {formatINR(reg.amountSpent)}
                  </td>

                  {/* Regional CPR */}
                  <td className="py-3 px-4 text-right font-mono font-bold">
                    {reg.cpr !== null ? (
                      <span className="inline-flex items-center gap-1 text-[#EA580C]">
                        <TrendingDown className="w-3 h-3" />
                        <span>{formatCurrencyExact(reg.cpr)}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">—</span>
                    )}
                  </td>

                  {/* Quick Edit Regional Amount for Selected Form Date */}
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="relative w-32">
                      <span className="text-xs font-mono text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={reg.selectedDateInput}
                        onChange={(e) => handleRegionInputChange(reg.key, e.target.value)}
                        className="w-full pl-6 pr-2 py-1 text-xs rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </td>

                  {/* Save Regional Spend Button */}
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={savingRegionKey === reg.key}
                      onClick={() => handleSaveSingleRegionForDate(reg.key)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3 h-3" />
                      <span>{savingRegionKey === reg.key ? 'Saving...' : 'Save'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50/90 border-t border-slate-200 text-xs font-bold text-slate-900">
              <tr>
                <td className="py-3 px-4 font-mono uppercase">All 5 Regions Total</td>
                <td className="py-3 px-4 text-center font-mono">{totals.totalUsers}</td>
                <td className="py-3 px-4 text-right font-mono">{formatINR(totals.regionalTotal)}</td>
                <td className="py-3 px-4 text-right font-mono text-[#EA580C]">
                  {formatCurrencyExact(calculateCpr(totals.regionalTotal, totals.totalUsers))}
                </td>
                <td colSpan={2} className="py-3 px-4 text-[11px] text-slate-400 font-normal">
                  Region spend divided by users per region
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
