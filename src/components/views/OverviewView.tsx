'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Shop,
  Profile,
  Staff,
  ShopMember,
  Customer,
  Bill,
  BillItem,
  Subscription,
  Payment,
} from '../../types/database';
import {
  CounterAuxiliaryData,
  CounterCapabilityId,
  CounterRangePreset,
  EMPTY_COUNTER_AUX_DATA,
  ShopOverviewProfile,
  buildCounterOverviewSummary,
  fetchCounterAuxiliaryData,
} from '../../services/counterAppIntelligenceService';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';

interface OverviewViewProps {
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

type SortOption = 'latest' | 'most_activity' | 'most_bills' | 'quietest';
type PrototypeStatusFilter = 'all' | 'active' | 'moderate' | 'rarely_active' | 'nearing_limit';

const STATUS_FILTER_PILLS: Array<{ id: PrototypeStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'rarely_active', label: 'Rarely' },
  { id: 'nearing_limit', label: 'Nearing 100 orders' },
];

const FEATURE_FILTER_PILLS: Array<{ id: 'all' | CounterCapabilityId; label: string }> = [
  { id: 'all', label: 'All Shops' },
  { id: 'sales_invoices', label: 'POS Billing' },
  { id: 'menu_catalog', label: 'Menu Items' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'vendors', label: 'Vendors' },
  { id: 'cash_sessions', label: 'Cash Register' },
  { id: 'thermal_printer', label: 'Thermal Printer' },
  { id: 'gst_billing', label: 'GST Setup' },
  { id: 'table_management', label: 'Tables' },
  { id: 'customers_crm', label: 'Customers' },
  { id: 'team_staff', label: 'Team & Staff' },
  { id: 'shop_profile', label: 'Shop Profile' },
];

function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function ChartTooltipBox({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-neutral-200 rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-black mb-1">{label}</p>
      <div className="space-y-0.5">
        {payload.map((entry: any) => (
          <div key={entry.dataKey || entry.name} className="flex items-center justify-between gap-4">
            <span className="text-neutral-600">{entry.name}</span>
            <span className="font-semibold text-black tabular-nums">
              {typeof entry.value === 'number' ? entry.value.toLocaleString('en-IN') : entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OverviewView({
  shops,
  bills,
  subscriptions = [],
  payments = [],
  customers = [],
  profiles = [],
  shopMembers = [],
  staff = [],
  testAccountIds = new Set<string>(),
  testPhoneNumbers = [],
  loading = false,
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
  onNavigate,
}: OverviewViewProps) {
  const [mounted, setMounted] = useState(false);
  const [rangePreset, setRangePreset] = useState<CounterRangePreset>('all_time');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const add = (iso?: string | null) => {
      if (!iso || iso.length < 7) return;
      const ym = iso.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    };
    bills.forEach((b) => add(b.issued_at || b.created_at));
    payments.forEach((p) => add(p.paid_at || p.created_at));
    shops.forEach((s) => add(s.created_at));
    return Array.from(set).sort().reverse().slice(0, 12);
  }, [bills, payments, shops]);

  const formatMonthShort = (ym: string) => {
    const [y, m] = ym.split('-').map((n) => parseInt(n, 10));
    if (!y || !m) return ym;
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };

  const handleSelectMonth = (ym: string) => {
    setSelectedMonth(ym);
    if (ym === 'all') {
      setRangePreset('all_time');
      return;
    }
    const [y, m] = ym.split('-').map((n) => parseInt(n, 10));
    if (!y || !m) return;
    const lastDay = new Date(y, m, 0).getDate();
    setCustomStart(`${y}-${String(m).padStart(2, '0')}-01`);
    setCustomEnd(`${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    setRangePreset('custom');
  };

  const [auxData, setAuxData] = useState<CounterAuxiliaryData>(EMPTY_COUNTER_AUX_DATA);
  const [auxLoading, setAuxLoading] = useState<boolean>(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  const [statusFilter, setStatusFilter] = useState<PrototypeStatusFilter>('all');
  const [featureFilter, setFeatureFilter] = useState<'all' | CounterCapabilityId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('latest');
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  const loadAuxData = useCallback(async () => {
    setAuxLoading(true);
    try {
      const data = await fetchCounterAuxiliaryData();
      setAuxData(data);
    } catch (err) {
      console.error('Failed loading Counter365 overview auxiliary data:', err);
    } finally {
      setAuxLoading(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    loadAuxData();
    const handleFocus = () => {
      void loadAuxData();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        window.removeEventListener('focus', handleFocus);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
    return undefined;
  }, [loadAuxData]);

  const summary = useMemo(
    () =>
      buildCounterOverviewSummary({
        shops,
        profiles,
        staff,
        shopMembers,
        customers,
        bills,
        payments,
        subscriptions,
        testAccountIds,
        testPhoneNumbers,
        auxiliary: auxData,
        rangePreset,
        customStart,
        customEnd,
      }),
    [
      shops,
      profiles,
      staff,
      shopMembers,
      customers,
      bills,
      payments,
      subscriptions,
      testAccountIds,
      testPhoneNumbers,
      auxData,
      rangePreset,
      customStart,
      customEnd,
    ]
  );

  const capabilityCounts = useMemo(() => {
    const counts: Record<string, number> = { all: summary.profiles.length };
    summary.profiles.forEach((p) => {
      p.featureTags.forEach((tag) => {
        counts[tag] = (counts[tag] || 0) + 1;
      });
    });
    return counts;
  }, [summary.profiles]);

  const statusCounts = useMemo(
    () => ({
      all: summary.profiles.length,
      active: summary.profiles.filter((p) => p.statusTier === 'active').length,
      moderate: summary.profiles.filter((p) => p.statusTier === 'moderate').length,
      rarely_active: summary.profiles.filter((p) => p.statusTier === 'rarely_active').length,
      nearing_limit: summary.profiles.filter((p) => p.statusTier === 'nearing_limit').length,
    }),
    [summary.profiles]
  );

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summary.profiles.filter((p) => {
      if (statusFilter !== 'all' && p.statusTier !== statusFilter) {
        return false;
      }
      if (featureFilter !== 'all' && featureFilter !== 'system_health' && !p.featureTags.includes(featureFilter)) {
        return false;
      }
      if (stateFilter !== 'all' && p.state !== stateFilter) {
        return false;
      }
      if (q) {
        const matches =
          p.shopName.toLowerCase().includes(q) ||
          p.ownerName.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.shopType.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'most_activity':
        sorted.sort(
          (a, b) => b.totalInteractions - a.totalInteractions || b.lastActiveAt.localeCompare(a.lastActiveAt)
        );
        break;
      case 'most_bills':
        sorted.sort((a, b) => b.billsCount - a.billsCount || b.totalInteractions - a.totalInteractions);
        break;
      case 'quietest':
        sorted.sort((a, b) => b.daysSinceActive - a.daysSinceActive || a.billsCount - b.billsCount);
        break;
      case 'latest':
      default:
        sorted.sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt) || b.totalInteractions - a.totalInteractions);
        break;
    }
    return sorted;
  }, [summary.profiles, statusFilter, featureFilter, stateFilter, searchQuery, sortBy]);

  const activeShopProfile: ShopOverviewProfile | null = useMemo(() => {
    if (filteredShops.length === 0) return null;
    if (selectedShopId) {
      const match = filteredShops.find((p) => p.shopId === selectedShopId);
      if (match) return match;
    }
    return filteredShops[0];
  }, [filteredShops, selectedShopId]);

  const handleRefreshOnly = async () => {
    if (onRefresh) await onRefresh();
    await loadAuxData();
    onShowToast?.('Overview refreshed from Supabase');
  };

  const handleDownloadCsv = () => {
    setDownloadMenuOpen(false);
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Shop Name',
      'Shop Type',
      'Owner',
      'Phone',
      'City',
      'State',
      'Status',
      'Last Active',
      'Total Clicks',
      'Bills',
      'Revenue (INR)',
      'Customers',
      'Menu Items',
      'Expenses',
      'Vendors',
      'Cash Sessions',
      'Staff',
      'Thermal Printer',
      'GST Enabled',
      'Areas Used',
      'Features Tried',
      'Subscription',
    ];
    const rows = filteredShops.map((p) =>
      [
        p.shopName,
        p.shopType,
        p.ownerName,
        p.phone,
        p.city,
        p.state,
        p.statusLabel,
        p.lastActiveLabel,
        p.totalInteractions,
        p.billsCount,
        p.totalRevenue,
        p.customersCount,
        p.menuItemsCount,
        p.expensesCount,
        p.vendorsCount,
        p.cashSessionsCount,
        p.staffCount,
        p.printerEnabled ? 'Yes' : 'No',
        p.gstEnabled ? 'Yes' : 'No',
        `${p.areasUsed}/${p.totalAreas}`,
        `${p.featuresTried}/${p.totalFeatures}`,
        p.isPro ? 'Pro' : 'Free',
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365-overview-${rangePreset}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.(`Exported ${filteredShops.length} shops to CSV`);
  };

  const activeUsersCount = summary.activeHealthyCount + summary.nearingLimitCount;
  const topStripCells = [
    {
      label: 'REGISTERED SHOPS',
      value: summary.totalShops.toLocaleString('en-IN'),
      sub: `${summary.profiles.filter((p) => p.isPro).length} Pro · ${summary.nearingLimitCount} nearing 100`,
    },
    {
      label: 'TOTAL CLICKS',
      value: summary.totalInteractionsAll.toLocaleString('en-IN'),
      sub: 'Bills, payments, menu, CRM & expenses',
    },
    {
      label: 'ACTIVE USERS',
      value: activeUsersCount.toLocaleString('en-IN'),
      sub: 'Regular usage, 10+ bills',
    },
    {
      label: 'RARELY ACTIVE',
      value: summary.rarelyActiveCount.toLocaleString('en-IN'),
      sub: 'Under 5 bills or quiet for 30+ days',
    },
  ];

  const handleDownloadPdf = async () => {
    setDownloadMenuOpen(false);
    setIsExportingPdf(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 36;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.setTextColor(0, 0, 0);
      doc.text('Counter365 — Overview Report', margin, 42);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 100, 100);
      doc.text(
        `Range: ${summary.rangeLabel}  |  Generated: ${new Date().toLocaleString('en-IN')}  |  Shops: ${filteredShops.length}`,
        margin,
        58
      );

      let y = 74;
      const boxW = (pageWidth - margin * 2) / 4;
      doc.setDrawColor(225, 225, 225);
      doc.rect(margin, y, pageWidth - margin * 2, 46);
      topStripCells.forEach((cell, idx) => {
        const x = margin + idx * boxW;
        if (idx > 0) doc.line(x, y, x, y + 46);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(cell.label, x + 10, y + 15);
        doc.setFontSize(14);
        doc.setTextColor(0, 0, 0);
        doc.text(String(cell.value), x + 10, y + 34);
      });

      y += 66;

      const cols = [
        { header: 'SHOP NAME', width: 150 },
        { header: 'OWNER', width: 110 },
        { header: 'PHONE', width: 82 },
        { header: 'CITY', width: 88 },
        { header: 'STATUS', width: 100 },
        { header: 'LAST ACTIVE', width: 76 },
        { header: 'CLICKS', width: 52 },
        { header: 'BILLS', width: 46 },
        { header: 'AREAS', width: 46 },
        { header: 'PLAN', width: 40 },
      ];

      const drawTableHeader = (topY: number) => {
        doc.setFillColor(0, 0, 0);
        doc.rect(margin, topY, pageWidth - margin * 2, 22, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(255, 255, 255);
        let cx = margin + 8;
        cols.forEach((col) => {
          doc.text(col.header, cx, topY + 14);
          cx += col.width;
        });
      };

      drawTableHeader(y);
      y += 22;

      filteredShops.forEach((p, idx) => {
        if (y > pageHeight - 40) {
          doc.addPage();
          y = 40;
          drawTableHeader(y);
          y += 22;
        }
        if (idx % 2 === 1) {
          doc.setFillColor(248, 248, 248);
          doc.rect(margin, y, pageWidth - margin * 2, 20, 'F');
        }
        doc.setDrawColor(235, 235, 235);
        doc.line(margin, y + 20, pageWidth - margin, y + 20);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(20, 20, 20);
        const vals = [
          p.shopName.slice(0, 24),
          p.ownerName.slice(0, 18),
          p.phone,
          p.city.slice(0, 14),
          p.statusLabel,
          p.lastActiveLabel,
          String(p.totalInteractions),
          String(p.billsCount),
          `${p.areasUsed}/${p.totalAreas}`,
          p.isPro ? 'PRO' : 'FREE',
        ];
        let cx = margin + 8;
        vals.forEach((val, cIdx) => {
          doc.text(val, cx, y + 13);
          cx += cols[cIdx].width;
        });
        y += 20;
      });

      doc.save(`counter365-overview-${rangePreset}-${new Date().toISOString().slice(0, 10)}.pdf`);
      onShowToast?.(`Exported PDF report for ${filteredShops.length} shops`);
    } catch (err) {
      console.error('Failed to generate Overview PDF:', err);
      onShowToast?.('Failed to generate PDF report');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const isRefreshing = loading || auxLoading;
  const maxSpendTime = activeShopProfile
    ? Math.max(1, ...activeShopProfile.whereTheySpendTime.map((x) => x.count))
    : 1;
  const maxTopAction = activeShopProfile
    ? Math.max(1, ...activeShopProfile.topActions.map((x) => x.count))
    : 1;

  return (
    <div className="bg-white text-black rounded-2xl border border-neutral-200 p-5 sm:p-6 space-y-5">
      {/* 1. Organized Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-black m-0">Overview</h1>
          <p className="text-xs text-neutral-500 mt-0.5 mb-0">
            Live shop activity, feature adoption, and usage metrics ({summary.rangeLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month / All Dropdown Filter */}
          <select
            value={selectedMonth === 'preset' ? 'custom_preset' : selectedMonth}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom_preset') return;
              handleSelectMonth(val);
            }}
            aria-label="Filter by month"
            className="h-8 px-3 rounded-lg border border-black/20 hover:border-black focus:border-black bg-white text-xs font-medium text-black focus:outline-none transition-colors cursor-pointer"
          >
            <option value="all">All months</option>
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatMonthShort(ym)}
              </option>
            ))}
            {selectedMonth === 'preset' && (
              <option value="custom_preset" disabled>
                Range: {rangePreset === 'today' ? 'Today' : rangePreset.toUpperCase()}
              </option>
            )}
          </select>

          <div className="inline-flex flex-wrap items-center bg-neutral-100 p-1 rounded-lg border border-neutral-200 gap-0.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSelectedMonth('preset');
                  setRangePreset(opt.id);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  rangePreset === opt.id && selectedMonth === 'preset'
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'border-transparent text-neutral-600 hover:text-black hover:border-black/30 hover:bg-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && selectedMonth === 'preset' && (
            <div className="flex items-center gap-1.5 border border-neutral-200 rounded-lg px-2.5 py-1 bg-white">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="text-xs bg-transparent focus:outline-none"
                aria-label="Custom start date"
              />
              <span className="text-neutral-400 text-xs">–</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="text-xs bg-transparent focus:outline-none"
                aria-label="Custom end date"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshOnly}
              disabled={isRefreshing}
              title="Refresh live data"
              aria-label="Refresh"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>

            <div className="relative" ref={downloadMenuRef}>
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((v) => !v)}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-black text-white px-3.5 py-1.5 text-xs font-medium hover:bg-neutral-800 transition-colors disabled:opacity-60 cursor-pointer"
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
          </div>
        </div>
      </header>

      {/* 2. 4-Card Prototype KPI Strip */}
      <section className="rounded-xl border border-black/15 hover:border-black transition-colors bg-white grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-black/10 overflow-hidden">
        {topStripCells.map((cell) => (
          <div key={cell.label} className="px-5 py-4 hover:bg-neutral-50/50 transition-colors">
            <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
              {cell.label}
            </div>
            <div className="text-2xl sm:text-3xl font-bold tracking-tight text-black mt-1.5 tabular-nums leading-none">
              {cell.value}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1.5 truncate">{cell.sub}</div>
          </div>
        ))}
      </section>

      {/* 3. Feature Filters & System Trends Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FEATURE_FILTER_PILLS.map((pill) => {
            const isActive = featureFilter === pill.id;
            const count = capabilityCounts[pill.id] ?? 0;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFeatureFilter(pill.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-neutral-100 text-black border-black font-semibold'
                    : 'bg-white text-neutral-600 border-black/15 hover:border-black hover:text-black'
                }`}
              >
                <span>{pill.label}</span>
                <span className={`text-[10px] tabular-nums ${isActive ? 'text-black font-bold' : 'text-neutral-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
          {(statusFilter !== 'all' || featureFilter !== 'all' || stateFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setFeatureFilter('all');
                setStateFilter('all');
                setSearchQuery('');
              }}
              className="ml-1 text-[11px] font-medium text-neutral-500 hover:text-black underline underline-offset-2 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFeatureFilter(featureFilter === 'system_health' ? 'all' : 'system_health')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
            featureFilter === 'system_health'
              ? 'bg-neutral-100 text-black border-black font-semibold'
              : 'bg-white text-neutral-700 border-black/15 hover:border-black hover:text-black'
          }`}
        >
          System &amp; Trends
        </button>
      </section>

      {/* 4. Master-Detail Workspace (Top-Aligned Cards) */}
      {featureFilter === 'system_health' ? (
        <section className="rounded-xl border border-neutral-200 bg-white p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-neutral-200">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-black m-0">
                Platform Activity &amp; Usage Trends
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5 mb-0">{summary.platformSummary.statusSummary}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-neutral-200 text-xs font-medium text-black">
                <span
                  className={`w-2 h-2 rounded-full ${
                    summary.platformSummary.overallStatus === 'verified_healthy'
                      ? 'bg-black'
                      : 'bg-neutral-400'
                  }`}
                />
                {summary.platformSummary.overallStatus === 'verified_healthy'
                  ? 'Live Supabase Data'
                  : 'Awaiting Transactions'}
              </span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('daily_bills')}
                  className="rounded-lg border border-neutral-300 px-3 py-1 text-xs font-medium text-black hover:bg-neutral-50 cursor-pointer"
                >
                  Daily Order Metrics &rarr;
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-neutral-200 border border-neutral-200 rounded-xl py-3">
            <div className="px-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">VALID BILLS</div>
              <div className="text-2xl font-bold text-black mt-1 tabular-nums">
                {summary.platformSummary.totalBills.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">BILLED VOLUME</div>
              <div className="text-2xl font-bold text-black mt-1 tabular-nums">
                ₹{Math.round(summary.platformSummary.totalRevenue).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">LINE ITEMS SOLD</div>
              <div className="text-2xl font-bold text-black mt-1 tabular-nums">
                {summary.platformSummary.totalBillItems.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">PUSH DEVICES</div>
              <div className="text-2xl font-bold text-black mt-1 tabular-nums">
                {summary.platformSummary.activePushDevices.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">
                DAILY SHOP ACTIVITY ({summary.rangeLabel.toUpperCase()})
              </div>
              <div className="h-56 w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={summary.usageTrend} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEF" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} minTickGap={22} />
                      <YAxis tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltipBox />} />
                      <Area type="monotone" dataKey="interactions" name="Actions" stroke="#000000" strokeWidth={2} fill="#000000" fillOpacity={0.07} />
                      <Area type="monotone" dataKey="dau" name="Active Shops" stroke="#6B7280" strokeWidth={1.5} fill="none" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">
                PAYMENT MODES ({summary.platformSummary.totalBills.toLocaleString('en-IN')} BILLS)
              </div>
              {summary.paymentModeBreakdown.length === 0 ? (
                <p className="text-xs text-neutral-400 py-6">No bills recorded in selected range.</p>
              ) : (
                <div className="space-y-3">
                  {summary.paymentModeBreakdown.map((mode) => (
                    <div key={mode.label} className="flex items-center gap-3 text-xs">
                      <span className="w-28 text-neutral-700 truncate">{mode.label}</span>
                      <div className="flex-1 h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                        <div className="h-full bg-black rounded-full" style={{ width: `${mode.count > 0 ? Math.max(4, mode.pct) : 0}%` }} />
                      </div>
                      <span className="w-12 text-right text-neutral-500 tabular-nums">{mode.count.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: Single Unified Container (Status Pills + Search/State/Sort + Divided Shop List) */}
          <div className="lg:col-span-5 rounded-xl border border-black/15 hover:border-black transition-colors bg-white overflow-hidden">
            {/* Top Header Inside Left Container */}
            <div className="p-3.5 border-b border-neutral-200 bg-white space-y-2.5">
              {/* Row 1: All, Active, Moderate, Rarely, Nearing 100 orders */}
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_FILTER_PILLS.map((pill) => {
                  const isActive = statusFilter === pill.id;
                  const count = statusCounts[pill.id] ?? 0;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setStatusFilter(pill.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-neutral-100 text-black border-black font-semibold'
                          : 'bg-white text-neutral-700 border-black/15 hover:border-black hover:text-black'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span className={`text-[10px] tabular-nums ${isActive ? 'text-black font-bold' : 'text-neutral-400'}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Search by shop..., All states, Latest click */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by shop..."
                  aria-label="Search by shop"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-black/15 hover:border-black/40 focus:border-black bg-white text-xs text-black placeholder:text-neutral-400 focus:outline-none transition-colors"
                />
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  aria-label="Filter by state"
                  className="shrink-0 px-2.5 py-1.5 rounded-lg border border-black/15 hover:border-black/40 focus:border-black bg-white text-xs font-medium text-black focus:outline-none transition-colors cursor-pointer"
                >
                  <option value="all">All states</option>
                  {summary.availableStates.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort shops"
                  className="shrink-0 px-2.5 py-1.5 rounded-lg border border-black/15 hover:border-black/40 focus:border-black bg-white text-xs font-medium text-black focus:outline-none transition-colors cursor-pointer"
                >
                  <option value="latest">Latest click</option>
                  <option value="most_activity">Most clicks</option>
                  <option value="most_bills">Most orders</option>
                  <option value="quietest">Quietest first</option>
                </select>
              </div>
            </div>

            {/* Clean Divider-Separated Shops List inside the Same Container */}
            <div>
              {filteredShops.length === 0 ? (
                <div className="py-14 px-4 text-center">
                  <p className="text-xs font-medium text-neutral-700">No shops match the selected filter</p>
                  <p className="text-[11px] text-neutral-400 mt-1">
                    Try clearing search or switching to All.
                  </p>
                </div>
              ) : (
                <div className="max-h-[640px] overflow-y-auto divide-y divide-neutral-200">
                  {filteredShops.map((p) => {
                    const isSelected = activeShopProfile?.shopId === p.shopId;
                    return (
                      <button
                        key={p.shopId}
                        type="button"
                        onClick={() => setSelectedShopId(p.shopId)}
                        className={`w-full text-left px-4 py-3.5 transition-colors border-l-[3px] cursor-pointer ${
                          isSelected
                            ? 'bg-neutral-50 border-l-black'
                            : 'bg-white hover:bg-neutral-50/70 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-full border border-neutral-300 bg-white flex items-center justify-center text-xs font-semibold text-neutral-800 shrink-0">
                              {p.initial}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs font-semibold truncate text-black">
                                  {p.shopName}
                                </span>
                                <SubscriptionStatusIcon state={p.subState} size="xs" />
                              </div>
                              <div className="text-[11px] truncate mt-0.5 text-neutral-500">
                                {p.city} · {p.lastActiveLabel}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-xs font-semibold tabular-nums text-black">
                              {p.totalInteractions.toLocaleString('en-IN')}{' '}
                              <span className="text-[10px] font-normal text-neutral-400">clicks</span>
                            </div>
                            <div className="text-[9px] font-semibold uppercase tracking-wider mt-0.5 text-neutral-400">
                              {p.statusLabel}
                            </div>
                          </div>
                        </div>

                        {/* 4-segment horizontal breadth bar */}
                        <div className="mt-3 grid grid-cols-4 gap-1.5">
                          {[0, 1, 2, 3].map((segIdx) => (
                            <span
                              key={segIdx}
                              className={`h-[2.5px] rounded-full transition-colors ${
                                segIdx < p.progressSegments ? 'bg-black' : 'bg-neutral-200'
                              }`}
                            />
                          ))}
                        </div>

                        {(featureFilter === 'thermal_printer' || featureFilter === 'gst_billing') && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {p.printerEnabled && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-black/15 bg-white text-[10px] font-medium text-neutral-800">
                                <Printer className="w-2.5 h-2.5" /> Printer Ready
                              </span>
                            )}
                            {p.gstEnabled && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-black/15 bg-white text-[10px] font-medium text-neutral-800">
                                GST Enabled
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Top-Aligned Shop Detail Card */}
          <div className="lg:col-span-7">
            {activeShopProfile ? (
              <div className="rounded-xl border border-black/15 hover:border-black transition-colors bg-white p-6 space-y-5">
                {/* 1. Shop Profile Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-neutral-100">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="w-11 h-11 rounded-full border border-neutral-300 bg-white flex items-center justify-center text-sm font-semibold text-neutral-800 shrink-0 mt-0.5">
                      {activeShopProfile.initial}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenShopDrawer(activeShopProfile.shop)}
                          className="text-xl font-bold tracking-tight text-black uppercase truncate underline decoration-black/40 underline-offset-4 hover:decoration-black transition-colors cursor-pointer text-left"
                        >
                          {activeShopProfile.shopName}
                        </button>
                        <SubscriptionStatusIcon state={activeShopProfile.subState} size="md" />
                      </div>
                      <p className="text-xs text-neutral-500 mt-0.5 mb-0">
                        {activeShopProfile.ownerName} · {activeShopProfile.phone} · {activeShopProfile.city}, {activeShopProfile.state}
                      </p>
                    </div>
                  </div>

                  <div className="sm:text-right shrink-0 space-y-1">
                    <div className="flex sm:justify-end items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-neutral-300 text-[10px] font-semibold uppercase tracking-wider text-black">
                        <span className="w-1.5 h-1.5 rounded-full bg-black" />
                        {activeShopProfile.statusLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Joined {formatDateShort(activeShopProfile.joinedAt)} · {activeShopProfile.lastActiveLabel}
                    </div>
                  </div>
                </div>

                {/* 2. Shop KPI Strip — All 6 in One Row */}
                <div className="rounded-xl border border-neutral-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 divide-x divide-neutral-200 overflow-hidden">
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums">
                      {activeShopProfile.totalInteractions.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">CLICKS</div>
                  </div>
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums">
                      {activeShopProfile.billsCount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">ORDERS</div>
                  </div>
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums">
                      {activeShopProfile.areasUsed}{' '}
                      <span className="text-xs font-medium text-neutral-400">/ {activeShopProfile.totalAreas}</span>
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">AREAS USED</div>
                  </div>
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums">
                      {activeShopProfile.featuresTried}{' '}
                      <span className="text-xs font-medium text-neutral-400">/ {activeShopProfile.totalFeatures}</span>
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">FEATURES</div>
                  </div>
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums">
                      {activeShopProfile.extraStaffCount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">STAFF</div>
                  </div>
                  <div className="px-3 py-3.5 border-neutral-200">
                    <div className="text-xl font-bold tracking-tight text-black tabular-nums truncate">
                      {activeShopProfile.printerEnabled ? 'Yes' : 'No'}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-400 mt-1">PRINTER</div>
                  </div>
                </div>

                {/* 3. Order Flow Stepper */}
                <div className="pt-1">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-400 mb-3.5">
                    ORDER FLOW
                  </div>
                  <div className="relative grid grid-cols-4 gap-2">
                    <div className="absolute top-3.5 left-[12%] right-[12%] h-px bg-neutral-200 z-0" />
                    {activeShopProfile.flowSteps.map((step) => (
                      <div key={step.label} className="relative z-10 flex flex-col items-center text-center">
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                            step.completed
                              ? 'bg-black border-black text-white'
                              : 'bg-white border-neutral-300 text-neutral-300'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </span>
                        <span className="text-xs font-medium text-black mt-2">{step.label}</span>
                        <span className="text-[11px] text-neutral-400 tabular-nums">
                          {step.count} {step.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4. Dual Monochrome Horizontal Bars: WHERE THEY SPEND TIME & TOP ACTIONS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-neutral-100">
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-400 mb-3">
                      <span>WHERE THEY SPEND TIME</span>
                      <span>CLICKS</span>
                    </div>
                    <div className="space-y-2.5">
                      {activeShopProfile.whereTheySpendTime.map((item) => {
                        const pct = item.count > 0 ? Math.max(6, Math.round((item.count / maxSpendTime) * 100)) : 0;
                        return (
                          <div key={item.label} className="flex items-center gap-3 text-xs">
                            <span className="w-28 text-neutral-700 truncate shrink-0">{item.label}</span>
                            <div className="flex-1 h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                              <div className="h-full bg-black rounded-full transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-9 text-right text-neutral-500 tabular-nums shrink-0">
                              {item.count.toLocaleString('en-IN')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-400 mb-3">
                      <span>TOP ACTIONS</span>
                      <span>CLICKS</span>
                    </div>
                    <div className="space-y-2.5">
                      {activeShopProfile.topActions.map((item) => {
                        const pct = item.count > 0 ? Math.max(6, Math.round((item.count / maxTopAction) * 100)) : 0;
                        return (
                          <div key={item.label} className="flex items-center gap-3 text-xs">
                            <span className="w-28 text-neutral-700 truncate shrink-0">{item.label}</span>
                            <div className="flex-1 h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                              <div className="h-full bg-black rounded-full transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-9 text-right text-neutral-500 tabular-nums shrink-0">
                              {item.count.toLocaleString('en-IN')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 5. Clean Section Usage Matrix (Used vs Not Used at a Glance) */}
                {(() => {
                  const s = activeShopProfile.sectionUsage;
                  const sections = [
                    { label: 'POS Bills', count: s.billsCount },
                    { label: 'Payments', count: s.paymentsCount },
                    { label: 'Menu Items', count: s.menuItemsCount },
                    { label: 'Categories', count: s.categoriesCount },
                    { label: 'Customers', count: s.customersCount },
                    { label: 'Vendors', count: s.vendorsCount },
                    { label: 'Expenses', count: s.expensesCount },
                    { label: 'Cash Register', count: s.cashSessionsCount },
                    { label: 'Pending Dues', count: s.pendingDuesCount },
                    { label: 'Thermal Printer', count: s.printerConfigured },
                    { label: 'GST Setup', count: s.gstConfigured },
                    { label: 'Tables', count: s.tableConfigured },
                  ];
                  const usedCount = sections.filter((sec) => sec.count > 0).length;
                  return (
                    <div className="pt-4 border-t border-neutral-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-400">
                          APP SECTION USAGE
                        </div>
                        <span className="text-[11px] font-medium tabular-nums text-neutral-500">
                          <span className="font-semibold text-black">{usedCount}</span> / {sections.length} used
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {sections.map((sec) => {
                          const used = sec.count > 0;
                          return (
                            <div
                              key={sec.label}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors ${
                                used
                                  ? 'bg-white border-black/25 hover:border-black'
                                  : 'bg-neutral-50/60 border-neutral-200/80'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                                    used
                                      ? 'bg-black border-black text-white'
                                      : 'bg-white border-neutral-300'
                                  }`}
                                >
                                  {used && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                                </span>
                                <div className="min-w-0">
                                  <div
                                    className={`text-xs truncate leading-tight ${
                                      used ? 'font-semibold text-black' : 'font-medium text-neutral-400'
                                    }`}
                                  >
                                    {sec.label}
                                  </div>
                                  <div className="text-[9.5px] leading-tight mt-0.5 text-neutral-400">
                                    {used ? 'Used' : 'Not used'}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`text-xs font-bold tabular-nums shrink-0 ${
                                  used ? 'text-black' : 'text-neutral-300'
                                }`}
                              >
                                {sec.count.toLocaleString('en-IN')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
                <p className="text-sm font-medium text-neutral-700">Select a shop from the left list</p>
                <p className="text-xs text-neutral-400 mt-1">
                  Detailed workflow adoption, bills, and module usage will appear here.
                </p>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
