'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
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
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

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

// IronDrobe format: DD/MM/YYYY (e.g. 16/12/2026)
function formatSlashDate(dateKey: string): string {
  const parts = (dateKey || '').split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => parseInt(n, 10));
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatCprNumber(amountSpent: number, totalUsers: number): string {
  if (!amountSpent || amountSpent <= 0 || !totalUsers || totalUsers <= 0) {
    return '—';
  }
  const cpr = amountSpent / totalUsers;
  return cpr.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeHtml(value: string | number): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

  // IronDrobe filter state: pending From/To committed via "Apply", or immediate Month pill
  const todayKey = useMemo(() => getLocalDateKey(new Date()), []);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [pendingFromDate, setPendingFromDate] = useState<string>('');
  const [pendingToDate, setPendingToDate] = useState<string>('');
  const [appliedFromDate, setAppliedFromDate] = useState<string>('');
  const [appliedToDate, setAppliedToDate] = useState<string>('');
  const [tableSort, setTableSort] = useState<TableSortState<string>>({ key: 'date', dir: 'desc' });

  // Inline row editing drafts & active saving state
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

  const entryByDate = useMemo(() => {
    const map = new Map<string, AdSpendEntry>();
    entries.forEach((e) => map.set(e.spend_date, e));
    return map;
  }, [entries]);

  // Region breakdown of user registrations per local date YYYY-MM-DD
  const regionUsersByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        tamil_nadu: number;
        kerala: number;
        karnataka: number;
        andhra_telangana: number;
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
        andhra_telangana: 0,
        others: 0,
      };
      const region = resolveShopAdRegion(s);
      cur.total += 1;
      if (region === 'andhra' || region === 'telangana') {
        cur.andhra_telangana += 1;
      } else {
        cur[region] += 1;
      }
      map.set(dk, cur);
    });

    return map;
  }, [productionShops]);

  // Earliest operating month across real shops, saved ad spend, or applied From date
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
    if (appliedFromDate) considerDateKey(appliedFromDate);

    return earliest;
  }, [productionShops, entries, appliedFromDate]);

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
      if (appliedFromDate && dateKey < appliedFromDate) return false;
      if (appliedToDate && dateKey > appliedToDate) return false;
      return true;
    },
    [monthFilter, appliedFromDate, appliedToDate]
  );

  // Build daily rows for every calendar date from earliest operating month till today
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

    const mapped = filteredDates.map((dk) => {
      const counts = regionUsersByDate.get(dk) || {
        total: 0,
        tamil_nadu: 0,
        kerala: 0,
        karnataka: 0,
        andhra_telangana: 0,
        others: 0,
      };
      const saved = entryByDate.get(dk);
      const savedAmount = saved ? Number(saved.total_amount || 0) : 0;
      const draftStr = rowDrafts[dk];
      const effectiveAmount =
        draftStr !== undefined ? Math.max(0, Number(draftStr) || 0) : savedAmount;

      return {
        date: dk,
        totalUsers: counts.total,
        tamilNadu: counts.tamil_nadu,
        kerala: counts.kerala,
        karnataka: counts.karnataka,
        andhraTelangana: counts.andhra_telangana,
        others: counts.others,
        savedAmount,
        draftValue:
          draftStr !== undefined
            ? draftStr
            : savedAmount > 0
            ? String(savedAmount)
            : '',
        effectiveAmount,
        cprFormatted: formatCprNumber(effectiveAmount, counts.total),
        hasSavedRecord: savedAmount > 0,
      };
    });
    return sortByAccessors(mapped, tableSort, {
      date: (r) => r.date,
      totalUsers: (r) => r.totalUsers,
      effectiveAmount: (r) => r.effectiveAmount,
      cpr: (r) => (r.totalUsers > 0 && r.effectiveAmount > 0 ? r.effectiveAmount / r.totalUsers : -1),
      tamilNadu: (r) => r.tamilNadu,
      kerala: (r) => r.kerala,
      karnataka: (r) => r.karnataka,
      andhraTelangana: (r) => r.andhraTelangana,
      others: (r) => r.others,
    });
  }, [
    todayKey,
    earliestMonthStart,
    regionUsersByDate,
    entries,
    matchesActiveDateFilter,
    entryByDate,
    rowDrafts,
    tableSort,
  ]);

  // Footer totals computed strictly over active filtered rows (IronDrobe Parity)
  const totals = useMemo(() => {
    const agg = dailyRows.reduce(
      (acc, r) => ({
        totalUsers: acc.totalUsers + r.totalUsers,
        totalSpend: acc.totalSpend + r.effectiveAmount,
        tamilNadu: acc.tamilNadu + r.tamilNadu,
        kerala: acc.kerala + r.kerala,
        karnataka: acc.karnataka + r.karnataka,
        andhraTelangana: acc.andhraTelangana + r.andhraTelangana,
        others: acc.others + r.others,
      }),
      {
        totalUsers: 0,
        totalSpend: 0,
        tamilNadu: 0,
        kerala: 0,
        karnataka: 0,
        andhraTelangana: 0,
        others: 0,
      }
    );

    return {
      ...agg,
      spendFormatted: agg.totalSpend.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      cprFormatted: formatCprNumber(agg.totalSpend, agg.totalUsers),
    };
  }, [dailyRows]);

  // Month pill click: highlights pill, syncs From/To, and filters immediately
  const handleSelectMonthPill = (mk: string) => {
    setMonthFilter(mk);
    if (mk === 'all') {
      setPendingFromDate('');
      setPendingToDate('');
      setAppliedFromDate('');
      setAppliedToDate('');
      return;
    }

    const [y, m] = mk.split('-').map((n) => parseInt(n, 10));
    if (y && m) {
      const startKey = `${y}-${String(m).padStart(2, '0')}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const rawEndKey = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const cappedEndKey = rawEndKey > todayKey ? todayKey : rawEndKey;
      setPendingFromDate(startKey);
      setPendingToDate(cappedEndKey);
      setAppliedFromDate(startKey);
      setAppliedToDate(cappedEndKey);
    }
  };

  // Explicit Apply button for From / To range
  const handleApplyDateRange = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pendingFromDate && pendingToDate && pendingFromDate > pendingToDate) {
      onShowToast?.('From date cannot be later than To date');
      return;
    }
    setMonthFilter('all');
    setAppliedFromDate(pendingFromDate);
    setAppliedToDate(pendingToDate);
  };

  // Commit inline row spend change on Enter or blur
  const commitRowSpend = async (dateKey: string) => {
    if (!(dateKey in rowDrafts)) return;
    if (savingDateKey === dateKey) return;

    const rawDraft = (rowDrafts[dateKey] ?? '').trim();
    const saved = entryByDate.get(dateKey);
    const prevAmount = saved ? Number(saved.total_amount || 0) : 0;
    const nextAmount = rawDraft === '' ? 0 : Math.max(0, Number(rawDraft) || 0);

    // No net change -> just clean draft if equal
    if (Math.abs(nextAmount - prevAmount) < 0.001) {
      setRowDrafts((prev) => {
        const copy = { ...prev };
        delete copy[dateKey];
        return copy;
      });
      return;
    }

    setSavingDateKey(dateKey);
    try {
      if (nextAmount <= 0) {
        if (prevAmount > 0) {
          await deleteAdSpendEntry(dateKey);
          onShowToast?.(`Cleared spend for ${formatSlashDate(dateKey)}`);
        }
      } else {
        const res = await saveAdSpendEntry({
          spend_date: dateKey,
          total_amount: nextAmount,
          tamil_nadu_amount: 0,
          kerala_amount: 0,
          karnataka_amount: 0,
          andhra_amount: 0,
          telangana_amount: 0,
          notes: saved?.notes || '',
          updated_by: currentUserLabel,
        });
        if (res.success) {
          onShowToast?.(
            `Saved ₹${nextAmount.toLocaleString('en-IN')} spend for ${formatSlashDate(dateKey)}`
          );
        }
      }

      setRowDrafts((prev) => {
        const copy = { ...prev };
        delete copy[dateKey];
        return copy;
      });
      await loadSpendEntries();
    } finally {
      setSavingDateKey(null);
    }
  };

  // Export CSV or Excel (.xls HTML table) matching IronDrobe's 9 columns + Total row
  const handleExportTable = (kind: 'csv' | 'excel') => {
    const headers = [
      'Date',
      'Total Users',
      'Amount Spent (INR)',
      'CPR (INR)',
      'Tamil Nadu',
      'Kerala',
      'Karnataka',
      'Andhra & Telangana',
      'Others',
    ];

    if (kind === 'csv') {
      const rows = dailyRows.map((r) => [
        `"${formatSlashDate(r.date)}"`,
        r.totalUsers,
        r.effectiveAmount > 0 ? r.effectiveAmount.toFixed(2) : '',
        `"${r.cprFormatted}"`,
        r.tamilNadu,
        r.kerala,
        r.karnataka,
        r.andhraTelangana,
        r.others,
      ]);
      const footerRow = [
        '"Total"',
        totals.totalUsers,
        totals.totalSpend.toFixed(2),
        `"${totals.cprFormatted}"`,
        totals.tamilNadu,
        totals.kerala,
        totals.karnataka,
        totals.andhraTelangana,
        totals.others,
      ];
      const csv =
        '\uFEFF' +
        [headers.join(','), ...rows.map((r) => r.join(',')), footerRow.join(',')].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `counter365_spent_on_ads_${monthFilter}_${todayKey}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onShowToast?.('Downloaded Spent on Ads CSV');
      return;
    }

    // Excel (.xls) HTML Spreadsheet
    const bodyHtml = dailyRows
      .map(
        (r) =>
          `<tr>` +
          `<td>${escapeHtml(formatSlashDate(r.date))}</td>` +
          `<td>${r.totalUsers}</td>` +
          `<td>${r.effectiveAmount > 0 ? r.effectiveAmount.toFixed(2) : ''}</td>` +
          `<td>${escapeHtml(r.cprFormatted)}</td>` +
          `<td>${r.tamilNadu}</td>` +
          `<td>${r.kerala}</td>` +
          `<td>${r.karnataka}</td>` +
          `<td>${r.andhraTelangana}</td>` +
          `<td>${r.others}</td>` +
          `</tr>`
      )
      .join('');

    const html =
      `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">` +
      `<head><meta charset="utf-8" /></head><body>` +
      `<table border="1">` +
      `<thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>` +
      `<tbody>${bodyHtml}</tbody>` +
      `<tfoot><tr>` +
      `<td><strong>Total</strong></td>` +
      `<td><strong>${totals.totalUsers}</strong></td>` +
      `<td><strong>${totals.totalSpend.toFixed(2)}</strong></td>` +
      `<td><strong>${escapeHtml(totals.cprFormatted)}</strong></td>` +
      `<td><strong>${totals.tamilNadu}</strong></td>` +
      `<td><strong>${totals.kerala}</strong></td>` +
      `<td><strong>${totals.karnataka}</strong></td>` +
      `<td><strong>${totals.andhraTelangana}</strong></td>` +
      `<td><strong>${totals.others}</strong></td>` +
      `</tr></tfoot></table></body></html>`;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365_spent_on_ads_${monthFilter}_${todayKey}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.('Downloaded Spent on Ads Excel');
  };

  // Dedicated clean printable PDF report (no sidebar/topbar clutter)
  const handleDownloadPdf = () => {
    const win = window.open('', '_blank', 'width=1100,height=780');
    if (!win) {
      window.print();
      return;
    }

    const filterLabel =
      monthFilter !== 'all'
        ? formatMonthLabel(monthFilter)
        : appliedFromDate || appliedToDate
        ? `${appliedFromDate ? formatSlashDate(appliedFromDate) : 'Start'} to ${appliedToDate ? formatSlashDate(appliedToDate) : 'Today'}`
        : 'All Months';

    const rowsHtml = dailyRows
      .map(
        (r) =>
          `<tr>` +
          `<td>${escapeHtml(formatSlashDate(r.date))}</td>` +
          `<td class="num">${r.totalUsers}</td>` +
          `<td class="num">${r.effectiveAmount > 0 ? r.effectiveAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</td>` +
          `<td class="num">${escapeHtml(r.cprFormatted)}</td>` +
          `<td class="num">${r.tamilNadu}</td>` +
          `<td class="num">${r.kerala}</td>` +
          `<td class="num">${r.karnataka}</td>` +
          `<td class="num">${r.andhraTelangana}</td>` +
          `<td class="num">${r.others}</td>` +
          `</tr>`
      )
      .join('');

    win.document.write(`<!doctype html>
<html>
<head>
  <title>Counter365 — Spent on Ads (${escapeHtml(filterLabel)})</title>
  <style>
    body { font-family: 'Google Sans', Arial, sans-serif; color: #111827; padding: 24px; margin: 0; font-size: 12px; }
    h1 { margin: 0 0 4px; font-size: 18px; }
    p { margin: 0 0 16px; color: #6b7280; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 7px 8px; text-align: left; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #6b7280; background: #f9fafb; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    tfoot td { font-weight: 700; border-top: 2px solid #d1d5db; background: #f9fafb; }
  </style>
</head>
<body>
  <h1>Counter365 — Spent on Ads (${escapeHtml(filterLabel)})</h1>
  <p>Daily signups next to ad spend. Cost per result (CPR = amount &divide; users) and regional signup split.</p>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th class="num">Total Users</th>
        <th class="num">Amount Spent (&#8377;)</th>
        <th class="num">CPR (&#8377;)</th>
        <th class="num">Tamil Nadu</th>
        <th class="num">Kerala</th>
        <th class="num">Karnataka</th>
        <th class="num">Andhra &amp; Telangana</th>
        <th class="num">Others</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
    <tfoot>
      <tr>
        <td>Total</td>
        <td class="num">${totals.totalUsers.toLocaleString('en-IN')}</td>
        <td class="num">${escapeHtml(totals.spendFormatted)}</td>
        <td class="num">${escapeHtml(totals.cprFormatted)}</td>
        <td class="num">${totals.tamilNadu.toLocaleString('en-IN')}</td>
        <td class="num">${totals.kerala.toLocaleString('en-IN')}</td>
        <td class="num">${totals.karnataka.toLocaleString('en-IN')}</td>
        <td class="num">${totals.andhraTelangana.toLocaleString('en-IN')}</td>
        <td class="num">${totals.others.toLocaleString('en-IN')}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  return (
    <div className="space-y-4 font-sans text-slate-900 pb-10">
      {/* 1. IronDrobe-style Header + Inline Subtitle */}
      <div className="flex flex-col lg:flex-row lg:items-baseline gap-2 lg:gap-4">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight m-0 shrink-0">
          Spent on Ads
        </h1>
        <p className="text-xs text-slate-500 leading-relaxed m-0">
          Daily signups next to ad spend. Enter the amount spent per day; cost per result (CPR = amount &divide; users) and the region split are calculated automatically.
        </p>
      </div>

      {/* 2. Two-Row Toolbar Outside Table Card (IronDrobe Parity) */}
      <div className="space-y-3">
        {/* Toolbar Row 1: From / To / Apply + Exports / Refresh */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
          <form onSubmit={handleApplyDateRange} className="flex items-end gap-2.5 flex-wrap">
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                From
              </label>
              <input
                type="date"
                value={pendingFromDate}
                onChange={(e) => setPendingFromDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] shadow-2xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">
                To
              </label>
              <input
                type="date"
                value={pendingToDate}
                onChange={(e) => setPendingToDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] shadow-2xs"
              />
            </div>

            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            >
              Apply
            </button>
          </form>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleExportTable('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              onClick={() => handleExportTable('excel')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Download Excel</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={loadSpendEntries}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#EA580C] ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Toolbar Row 2: Month Filter Pills */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleSelectMonthPill('all')}
            className={`px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer ${
              monthFilter === 'all' && !appliedFromDate && !appliedToDate
                ? 'bg-white border-2 border-[#EA580C] text-[#EA580C] font-bold shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/50 font-medium'
            }`}
          >
            All
          </button>

          {availableMonths.map((mk) => (
            <button
              key={mk}
              type="button"
              onClick={() => handleSelectMonthPill(mk)}
              className={`px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer ${
                monthFilter === mk
                  ? 'bg-[#EA580C] border border-[#EA580C] text-white font-bold shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/50 font-medium'
              }`}
            >
              {formatMonthLabel(mk)}
            </button>
          ))}
        </div>
      </div>

      {/* 3. White Table Card (9 Columns Matching IronDrobe) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                <SortableTh label="DATE" sortKey="date" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} className="py-3.5 px-5" />
                <SortableTh label="TOTAL USERS" sortKey="totalUsers" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="AMOUNT SPENT (₹)" sortKey="effectiveAmount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} className="py-3.5 px-4" />
                <SortableTh label="CPR (₹)" sortKey="cpr" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="TAMIL NADU" sortKey="tamilNadu" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="KERALA" sortKey="kerala" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="KARNATAKA" sortKey="karnataka" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="ANDHRA & TELANGANA" sortKey="andhraTelangana" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-4" />
                <SortableTh label="OTHERS" sortKey="others" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3.5 px-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dailyRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No dates found matching the selected month or date range.
                  </td>
                </tr>
              ) : (
                dailyRows.map((row) => {
                  const isSaving = savingDateKey === row.date;
                  return (
                    <tr key={row.date} className="hover:bg-slate-50/70 transition-colors">
                      {/* 1. DATE (DD/MM/YYYY) */}
                      <td className="py-3 px-5 whitespace-nowrap font-medium text-slate-800 tabular-nums">
                        {formatSlashDate(row.date)}
                      </td>

                      {/* 2. TOTAL USERS */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800 tabular-nums">
                        {row.totalUsers}
                      </td>

                      {/* 3. AMOUNT SPENT (₹) inline input with Enter / Blur save */}
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-busy={isSaving}
                          placeholder="Enter amount"
                          value={row.draftValue}
                          onChange={(e) =>
                            setRowDrafts((prev) => ({
                              ...prev,
                              [row.date]: e.target.value,
                            }))
                          }
                          onBlur={() => commitRowSpend(row.date)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className={`w-36 px-3 py-1.5 text-xs rounded-lg border tabular-nums transition-colors focus:outline-none ${
                            isSaving
                              ? 'border-[#EA580C] bg-[#FFEDD5]/40 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#EA580C]'
                          }`}
                        />
                      </td>

                      {/* 4. CPR (₹) */}
                      <td className="py-3 px-4 text-right font-medium text-slate-700 tabular-nums">
                        {row.cprFormatted}
                      </td>

                      {/* 5. TAMIL NADU */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800 tabular-nums">
                        {row.tamilNadu}
                      </td>

                      {/* 6. KERALA */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800 tabular-nums">
                        {row.kerala}
                      </td>

                      {/* 7. KARNATAKA */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800 tabular-nums">
                        {row.karnataka}
                      </td>

                      {/* 8. ANDHRA & TELANGANA */}
                      <td className="py-3 px-4 text-right font-medium text-slate-800 tabular-nums">
                        {row.andhraTelangana}
                      </td>

                      {/* 9. OTHERS */}
                      <td className="py-3 px-5 text-right font-medium text-slate-800 tabular-nums">
                        {row.others}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Footer Total Row */}
            {dailyRows.length > 0 && (
              <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 font-bold text-slate-900 text-xs">
                <tr>
                  <td className="py-3.5 px-5">Total</td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {totals.totalUsers.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-[#EA580C] tabular-nums">
                    {totals.spendFormatted}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {totals.cprFormatted}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#EA580C] tabular-nums">
                    {totals.tamilNadu.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {totals.kerala.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {totals.karnataka.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {totals.andhraTelangana.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-5 text-right tabular-nums">
                    {totals.others.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
