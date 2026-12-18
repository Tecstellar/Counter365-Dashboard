'use client';

import React, { useMemo, useState } from 'react';
import {
  RotateCcw,
  Download,
  Search,
  X,
  ChevronRight,
  Phone,
  MapPin,
  Building2,
  Calendar,
} from 'lucide-react';
import { Bill, Shop, Payment, Customer } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import { getShopSubscriptionState } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface DailyBillsViewProps {
  bills: Bill[];
  shops: Shop[];
  payments?: Payment[];
  customers?: Customer[];
  subscriptions?: any[];
  loading?: boolean;
  onRefresh?: () => void;
  onOpenShopDrawer?: (shop: Shop) => void;
  onSelectSalon?: (shop: Shop) => void;
  onShowToast?: (msg: string) => void;
}

interface ShopDailyMetrics {
  shopId: string;
  shopName: string;
  city: string;
  phone: string;
  totalOrders: number;
  completedCount: number;
  cashCount: number;
  cashAmount: number;
  upiCount: number;
  upiAmount: number;
  partialCount: number;
  dueAmount: number;
  contactsCount: number;
  revenue: number;
  servicesCount: number;
  servicesList: { name: string; count: number }[];
  billsList: Bill[];
  shopObj?: Shop;
}

interface DayMetricsRow {
  rawDate: string; // YYYY-MM-DD
  friendlyDate: string; // e.g. 14 October 2026
  monthKey: string; // e.g. October 2026
  totalOrders: number;
  completedCount: number;
  cashCount: number;
  cashAmount: number;
  upiCount: number;
  upiAmount: number;
  partialCount: number;
  dueAmount: number;
  contactsCount: number;
  revenue: number;
  servicesCount: number;
  billsList: Bill[];
  shops: ShopDailyMetrics[];
}

export function DailyBillsView({
  bills = [],
  shops = [],
  payments = [],
  customers = [],
  subscriptions = [],
  loading = false,
  onRefresh,
  onOpenShopDrawer,
  onSelectSalon,
  onShowToast,
}: DailyBillsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [tableSort, setTableSort] = useState<TableSortState<string>>({ key: 'rawDate', dir: 'desc' });
  const [popupShopSort, setPopupShopSort] = useState<TableSortState<string>>({ key: 'totalOrders', dir: 'desc' });
  const [ordersPopupSort, setOrdersPopupSort] = useState<TableSortState<string>>({ key: 'ts', dir: 'desc' });
  const [selectedPopupDate, setSelectedPopupDate] = useState<DayMetricsRow | null>(null);
  const [selectedOrdersPopup, setSelectedOrdersPopup] = useState<{
    title: string;
    subtitle: string;
    bills: Bill[];
  } | null>(null);
  const [ordersPopupSearch, setOrdersPopupSearch] = useState('');

  const handleSelectShop = (shop: Shop) => {
    if (onSelectSalon) {
      onSelectSalon(shop);
    } else if (onOpenShopDrawer) {
      onOpenShopDrawer(shop);
    }
  };

  // Shop map for fast lookup
  const shopMap = useMemo(() => {
    const map = new Map<string, Shop>();
    shops.forEach((s) => map.set(s.id, s));
    return map;
  }, [shops]);

  // Payment mapping by bill id
  const paymentByBillId = useMemo(() => {
    const map = new Map<string, Payment>();
    payments.forEach((p) => {
      if (p.bill_id) map.set(p.bill_id, p);
    });
    return map;
  }, [payments]);

  // Build daily breakdown matrix strictly from real bills, customers & payments
  const allDailyRows = useMemo<DayMetricsRow[]>(() => {
    const map = new Map<
      string,
      {
        totalOrders: number;
        completedCount: number;
        cashCount: number;
        cashAmount: number;
        upiCount: number;
        upiAmount: number;
        partialCount: number;
        dueAmount: number;
        contactsCount: number;
        revenue: number;
        dayServicesSet: Set<string>;
        dayBills: Bill[];
        shopData: Map<
          string,
          {
            totalOrders: number;
            completedCount: number;
            cashCount: number;
            cashAmount: number;
            upiCount: number;
            upiAmount: number;
            partialCount: number;
            dueAmount: number;
            contactsCount: number;
            revenue: number;
            servicesMap: Map<string, number>;
            bills: Bill[];
          }
        >;
      }
    >();

    const ensureDay = (rawD: string) => {
      if (!map.has(rawD)) {
        map.set(rawD, {
          totalOrders: 0,
          completedCount: 0,
          cashCount: 0,
          cashAmount: 0,
          upiCount: 0,
          upiAmount: 0,
          partialCount: 0,
          dueAmount: 0,
          contactsCount: 0,
          revenue: 0,
          dayServicesSet: new Set(),
          dayBills: [],
          shopData: new Map(),
        });
      }
      return map.get(rawD)!;
    };

    const ensureShopDay = (dayEntry: ReturnType<typeof ensureDay>, sId: string) => {
      if (!dayEntry.shopData.has(sId)) {
        dayEntry.shopData.set(sId, {
          totalOrders: 0,
          completedCount: 0,
          cashCount: 0,
          cashAmount: 0,
          upiCount: 0,
          upiAmount: 0,
          partialCount: 0,
          dueAmount: 0,
          contactsCount: 0,
          revenue: 0,
          servicesMap: new Map(),
          bills: [],
        });
      }
      return dayEntry.shopData.get(sId)!;
    };

    customers.forEach((c) => {
      const rawD = (c.created_at || '').slice(0, 10);
      if (!rawD || rawD.length < 10) return;
      const dayEntry = ensureDay(rawD);
      dayEntry.contactsCount += 1;
      if (c.shop_id) {
        const sEntry = ensureShopDay(dayEntry, c.shop_id);
        sEntry.contactsCount += 1;
      }
    });

    bills.forEach((b) => {
      if (b.status === 'deleted' || b.status === 'cancelled') return;

      const dateField = (b as any).issued_at || b.created_at || b.completed_at || '';
      const rawD = dateField.slice(0, 10);
      if (!rawD || rawD.length < 10) return;

      const dayEntry = ensureDay(rawD);
      dayEntry.totalOrders += 1;
      dayEntry.dayBills.push(b);

      // Shop drilldown
      const sId = b.shop_id || 'unknown';
      const sEntry = ensureShopDay(dayEntry, sId);
      sEntry.totalOrders += 1;
      sEntry.bills.push(b);

      // Extract unique items/services
      const items = (b as any).bill_items || (b as any).items || [];
      if (items && items.length > 0) {
        items.forEach((item: any) => {
          const sName = (item.service_name_snapshot || item.item_name || 'General Item').trim();
          dayEntry.dayServicesSet.add(sName);
          sEntry.servicesMap.set(sName, (sEntry.servicesMap.get(sName) || 0) + (item.quantity || 1));
        });
      } else {
        const sName = 'General Checkout';
        dayEntry.dayServicesSet.add(sName);
        sEntry.servicesMap.set(sName, (sEntry.servicesMap.get(sName) || 0) + 1);
      }

      // Amounts: normalize to whole rupees
      // In CounterPro, total_amount is in Rupees. If total_minor exists, divide by 100
      let billTotal = Number(b.total_amount || 0);
      if (!billTotal && (b as any).total_minor) {
        billTotal = Math.round((b as any).total_minor / 100);
      }

      let dueAmount = Number(b.pending_amount || 0);
      if (!dueAmount && (b as any).due_amount_minor) {
        dueAmount = Math.round((b as any).due_amount_minor / 100);
      }
      if (!dueAmount && (b as any).notes && (b as any).notes.includes('due:')) {
        const matches = Array.from((b as any).notes.matchAll(/due:(\d+)/g)) as RegExpMatchArray[];
        if (matches.length > 0) {
          dueAmount = Math.round(parseInt(matches[matches.length - 1][1], 10) / 100);
        }
      }

      const isPartial = dueAmount > 0 || b.status === 'pending' || b.status === 'open';
      const linkedPayment = paymentByBillId.get(b.id);
      const mode = (
        (linkedPayment && linkedPayment.payment_method) ||
        b.payment_mode ||
        ''
      ).toLowerCase();
      const isCash = mode.includes('cash');

      if (isPartial) {
        dayEntry.partialCount += 1;
        dayEntry.dueAmount += dueAmount;
        sEntry.partialCount += 1;
        sEntry.dueAmount += dueAmount;
      } else {
        dayEntry.completedCount += 1;
        sEntry.completedCount += 1;
      }

      if (isCash) {
        dayEntry.cashCount += 1;
        dayEntry.cashAmount += billTotal;
        sEntry.cashCount += 1;
        sEntry.cashAmount += billTotal;
      } else {
        dayEntry.upiCount += 1;
        dayEntry.upiAmount += billTotal;
        sEntry.upiCount += 1;
        sEntry.upiAmount += billTotal;
      }

      dayEntry.revenue += billTotal;
      sEntry.revenue += billTotal;
    });

    const rows: DayMetricsRow[] = [];
    const sortedDates = Array.from(map.keys()).sort().reverse();

    sortedDates.forEach((rawDate) => {
      const data = map.get(rawDate)!;
      const dateObj = new Date(`${rawDate}T00:00:00`);
      const friendlyDate = isNaN(dateObj.getTime())
        ? rawDate
        : dateObj.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
      const monthKey = isNaN(dateObj.getTime())
        ? 'Other'
        : dateObj.toLocaleDateString('en-GB', {
            month: 'long',
            year: 'numeric',
          });

      const shopsList: ShopDailyMetrics[] = [];
      data.shopData.forEach((sData, sId) => {
        const sh = shopMap.get(sId);
        const servicesList = Array.from(sData.servicesMap.entries()).map(([name, count]) => ({
          name,
          count,
        }));
        servicesList.sort((a, b) => b.count - a.count);

        shopsList.push({
          shopId: sId,
          shopName: sh?.name || 'Unnamed Shop',
          city: sh?.city || 'Tamil Nadu',
          phone: sh?.phone || '—',
          totalOrders: sData.totalOrders,
          completedCount: sData.completedCount,
          cashCount: sData.cashCount,
          cashAmount: sData.cashAmount,
          upiCount: sData.upiCount,
          upiAmount: sData.upiAmount,
          partialCount: sData.partialCount,
          dueAmount: sData.dueAmount,
          contactsCount: sData.contactsCount,
          revenue: sData.revenue,
          servicesCount: sData.servicesMap.size,
          servicesList,
          billsList: sData.bills,
          shopObj: sh,
        });
      });

      shopsList.sort((a, b) => b.totalOrders - a.totalOrders);

      rows.push({
        rawDate,
        friendlyDate,
        monthKey,
        totalOrders: data.totalOrders,
        completedCount: data.completedCount,
        cashCount: data.cashCount,
        cashAmount: data.cashAmount,
        upiCount: data.upiCount,
        upiAmount: data.upiAmount,
        partialCount: data.partialCount,
        dueAmount: data.dueAmount,
        contactsCount: data.contactsCount,
        revenue: data.revenue,
        servicesCount: data.dayServicesSet.size,
        billsList: data.dayBills,
        shops: shopsList,
      });
    });

    return rows;
  }, [bills, customers, paymentByBillId, shopMap]);

  // Unique months available for filtering
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    allDailyRows.forEach((r) => set.add(r.monthKey));
    return Array.from(set);
  }, [allDailyRows]);

  // Filtered + sorted rows by month & search
  const filteredRows = useMemo(() => {
    const base = allDailyRows.filter((r) => {
      if (selectedMonth !== 'all' && r.monthKey !== selectedMonth) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesDate = r.friendlyDate.toLowerCase().includes(q) || r.rawDate.includes(q);
        const matchesShop = r.shops.some(
          (s) =>
            s.shopName.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q) ||
            s.phone.includes(q)
        );
        return matchesDate || matchesShop;
      }
      return true;
    });
    return sortByAccessors(base, tableSort, {
      rawDate: (r) => r.rawDate,
      totalOrders: (r) => r.totalOrders,
      completedCount: (r) => r.completedCount,
      cashCount: (r) => r.cashCount,
      upiCount: (r) => r.upiCount,
      partialCount: (r) => r.partialCount,
      contactsCount: (r) => r.contactsCount,
      servicesCount: (r) => r.servicesCount,
      revenue: (r) => r.revenue,
    });
  }, [allDailyRows, selectedMonth, searchQuery, tableSort]);

  // Overall summary KPI calculations
  const summary = useMemo(() => {
    let totalOrders = 0;
    let completedCount = 0;
    let cashCount = 0;
    let cashAmount = 0;
    let upiCount = 0;
    let upiAmount = 0;
    let partialCount = 0;
    let dueAmount = 0;
    let contactsCount = 0;
    let revenue = 0;
    const uniqueServicesSet = new Set<string>();

    filteredRows.forEach((r) => {
      totalOrders += r.totalOrders;
      completedCount += r.completedCount;
      cashCount += r.cashCount;
      cashAmount += r.cashAmount;
      upiCount += r.upiCount;
      upiAmount += r.upiAmount;
      partialCount += r.partialCount;
      dueAmount += r.dueAmount;
      contactsCount += r.contactsCount;
      revenue += r.revenue;
      r.shops.forEach((s) => {
        s.servicesList.forEach((item) => uniqueServicesSet.add(item.name));
      });
    });

    const completedPct = totalOrders > 0 ? Math.round((completedCount / totalOrders) * 100) : 0;
    const partialPct = totalOrders > 0 ? Math.round((partialCount / totalOrders) * 100) : 0;

    return {
      totalOrders,
      completedCount,
      completedPct,
      cashCount,
      cashAmount,
      upiCount,
      upiAmount,
      partialCount,
      partialPct,
      dueAmount,
      contactsCount,
      uniqueServicesCount: uniqueServicesSet.size,
      revenue,
    };
  }, [filteredRows]);

  // Helper to open filtered Orders List Popup
  const getBillPaymentMode = (b: Bill) => {
    const linked = paymentByBillId.get(b.id);
    return ((linked && linked.payment_method) || b.payment_mode || 'CASH').toUpperCase();
  };

  const getBillDueRupees = (b: Bill) => {
    let due = Number(b.pending_amount || 0);
    if (!due && (b as any).due_amount_minor) {
      due = Math.round((b as any).due_amount_minor / 100);
    }
    return due;
  };

  const openOrdersPopup = (title: string, subtitle: string, targetBills: Bill[]) => {
    setOrdersPopupSearch('');
    setSelectedOrdersPopup({
      title,
      subtitle,
      bills: [...targetBills].sort(
        (a, b) =>
          new Date(b.issued_at || b.created_at || 0).getTime() -
          new Date(a.issued_at || a.created_at || 0).getTime()
      ),
    });
  };

  const filteredPopupBills = useMemo(() => {
    if (!selectedOrdersPopup) return [];
    const q = ordersPopupSearch.trim().toLowerCase();
    const base = !q
      ? selectedOrdersPopup.bills
      : selectedOrdersPopup.bills.filter((b) => {
          const sName = (b.shop?.name || shopMap.get(b.shop_id)?.name || '').toLowerCase();
          const inv = (b.invoice_number || b.bill_number || b.id).toLowerCase();
          const cust = (b.customer?.name || b.customer_name || '').toLowerCase();
          const phone = (b.customer?.phone || b.customer_phone || '').toLowerCase();
          const mode = getBillPaymentMode(b).toLowerCase();
          return sName.includes(q) || inv.includes(q) || cust.includes(q) || phone.includes(q) || mode.includes(q);
        });
    return sortByAccessors(base, ordersPopupSort, {
      invoice: (b) => b.invoice_number || b.bill_number || b.id,
      shop: (b) => b.shop?.name || shopMap.get(b.shop_id)?.name || '',
      customer: (b) => b.customer?.name || b.customer_name || '',
      ts: (b) => new Date(b.issued_at || b.completed_at || b.created_at || 0).getTime(),
      mode: (b) => getBillPaymentMode(b),
      amount: (b) => Number(b.total_amount ?? (b.total_minor ? Math.round(b.total_minor / 100) : 0)),
      status: (b) => (getBillDueRupees(b) > 0 ? 'Pending' : b.status || 'Completed'),
    });
  }, [selectedOrdersPopup, ordersPopupSearch, ordersPopupSort, shopMap, paymentByBillId]);

  // CSV Export
  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Total Orders',
      'Cash Orders',
      'Cash (INR)',
      'UPI Orders',
      'UPI (INR)',
      'Partial / Due Orders',
      'Due Amount (INR)',
      'Services / Items Used',
      'Revenue (INR)',
    ];
    const rows = filteredRows.map((r) => [
      `"${r.friendlyDate}"`,
      r.totalOrders,
      r.cashCount,
      r.cashAmount,
      r.upiCount,
      r.upiAmount,
      r.partialCount,
      r.dueAmount,
      r.servicesCount,
      r.revenue,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `counterpro_daily_orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('Exported Daily Orders to CSV');
  };

  return (
    <div className="space-y-6 font-sans select-none">
      {/* 1. TOP PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Daily Order Metrics
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real order metrics across shops: Pending/Due &rarr; Completed &amp; Settled (Cash / UPI) with Contacts Added &amp; Revenue.
          </p>
          <div className="flex items-center gap-2.5 flex-wrap mt-2">
            <span className="text-[11px] text-slate-500">
              Updated {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })},{' '}
              {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>
                Balanced &bull; {summary.partialCount.toLocaleString()} + {summary.completedCount.toLocaleString()} ={' '}
                {summary.totalOrders.toLocaleString()}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => (onRefresh ? onRefresh() : window.location.reload())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Refresh Data"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#D4621A]" />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-white" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* 2. SUMMARY KPI CARDS (6 CARDS MATCHING IRONDROBE + CASH/UPI BREAKDOWN) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* TOTAL ORDERS */}
        <button
          type="button"
          onClick={() =>
            openOrdersPopup(
              `All Orders (${summary.totalOrders})`,
              selectedMonth === 'all' ? 'All recorded dates' : selectedMonth,
              filteredRows.flatMap((r) => r.billsList)
            )
          }
          className="text-left bg-white border border-slate-200/90 hover:border-[#EA580C] rounded-2xl p-4 shadow-2xs transition-all cursor-pointer group"
          title="Click to list all orders"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 group-hover:text-[#EA580C] flex items-center justify-between">
            <span>TOTAL ORDERS</span>
            <span className="text-[10px] opacity-0 group-hover:opacity-100 font-bold">List &rarr;</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 group-hover:text-[#EA580C] mt-1 transition-colors">
            {summary.totalOrders.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">created in selected range</div>
        </button>

        {/* COMPLETED ORDERS */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            COMPLETED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-700 mt-1">
            {summary.completedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {summary.completedPct}% of total &bull; settled orders
          </div>
        </div>

        {/* PENDING / DUE */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
            PENDING / DUE
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-600 mt-1">
            {summary.partialCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-amber-700/80 mt-1">
            {summary.partialPct}% of total &bull; ₹{summary.dueAmount.toLocaleString()} due
          </div>
        </div>

        {/* CASH & UPI SPLIT */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            CASH &amp; UPI
          </div>
          <div className="text-lg font-black text-slate-900 mt-1 leading-tight">
            {summary.cashCount.toLocaleString()} <span className="text-xs font-semibold text-slate-400">Cash</span>
            {' · '}
            <span className="text-[#EA580C]">{summary.upiCount.toLocaleString()}</span>{' '}
            <span className="text-xs font-semibold text-[#EA580C]/80">UPI</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">
            ₹{summary.cashAmount.toLocaleString()} / ₹{summary.upiAmount.toLocaleString()}
          </div>
        </div>

        {/* CONTACTS ADDED */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            CONTACTS ADDED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {summary.contactsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            new customers in range
          </div>
        </div>

        {/* TOTAL REVENUE */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4621A]">
            REVENUE EARNED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#D4621A] mt-1">
            ₹{summary.revenue.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summary.uniqueServicesCount} unique items sold
          </div>
        </div>
      </div>

      {/* 3. DAILY BREAKDOWN CONTROLS & TABLE */}
      <div className="space-y-4">
        {/* Controls row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Daily breakdown
            </h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {filteredRows.length} days recorded
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search shop, phone, city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-teal-600 shadow-2xs"
              />
            </div>

            {/* Month Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSelectedMonth('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedMonth === 'all'
                    ? 'bg-[#D4621A] text-white'
                    : 'bg-white text-slate-600 border border-slate-300 hover:text-slate-900'
                }`}
              >
                All dates
              </button>
              {availableMonths.map((m) => (
                <button
                  key={m}
                  onClick={() => setSelectedMonth(m)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    selectedMonth === m
                      ? 'bg-[#D4621A] text-white'
                      : 'bg-white text-slate-600 border border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Export CSV Button */}
            <button
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EA580C]/40 bg-white hover:bg-[#FFEDD5] text-black text-xs font-bold shadow-2xs transition-colors cursor-pointer hover:border-[#EA580C]"
            >
              <Download className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* 4. DAILY BREAKDOWN TABLE */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/80">
                  <SortableTh label="DATE" sortKey="rawDate" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} className="py-3 px-4" />
                  <SortableTh label="TOTAL ORDERS" sortKey="totalOrders" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="COMPLETED" sortKey="completedCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="CASH" sortKey="cashCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="UPI / ONLINE" sortKey="upiCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="PENDING / DUE" sortKey="partialCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="CONTACTS" sortKey="contactsCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="ITEMS" sortKey="servicesCount" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                  <SortableTh label="REVENUE" sortKey="revenue" sort={tableSort} onSort={(k, d) => setTableSort((s) => nextSortState(s, k, d))} align="right" className="py-3 px-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                      Loading daily order metrics...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                      No order records found for the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr key={row.rawDate} className="hover:bg-[#F8F3F0]/20 transition-colors">
                      {/* DATE (CLICKABLE WITH "View shop breakdown" SUBTITLE) */}
                      <td className="py-3 px-4">
                        <button
                          onClick={() => setSelectedPopupDate(row)}
                          className="text-left group cursor-pointer"
                          title="Click to view shop breakdown"
                        >
                          <div className="font-bold text-slate-900 text-xs group-hover:text-[#EA580C] underline decoration-[#EA580C]/40 underline-offset-2 transition-colors">
                            {row.friendlyDate}
                          </div>
                          <div className="text-[10px] text-[#EA580C] font-semibold mt-0.5">
                            View shop breakdown
                          </div>
                        </button>
                      </td>

                      {/* TOTAL ORDERS (Clickable -> Opens Orders List Popup) */}
                      <td className="py-3 px-3 text-center text-sm">
                        <button
                          type="button"
                          onClick={() =>
                            openOrdersPopup(
                              `Orders — ${row.friendlyDate}`,
                              `${row.totalOrders} order(s) across ${row.shops.length} shop(s)`,
                              row.billsList
                            )
                          }
                          className="px-2.5 py-0.5 rounded-full bg-slate-100 font-bold text-slate-900 hover:text-[#EA580C] hover:bg-[#FFEDD5] transition-colors cursor-pointer"
                          title="Click to list all orders for this date"
                        >
                          {row.totalOrders}
                        </button>
                      </td>

                      {/* COMPLETED */}
                      <td className="py-3 px-3 text-center">
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-xs">
                          {row.completedCount}
                        </span>
                      </td>

                      {/* CASH ORDERS */}
                      <td className="py-3 px-3 text-center font-mono">
                        <button
                          type="button"
                          onClick={() =>
                            openOrdersPopup(
                              `Cash Orders — ${row.friendlyDate}`,
                              `${row.cashCount} cash order(s)`,
                              row.billsList.filter((b) => getBillPaymentMode(b).includes('CASH'))
                            )
                          }
                          className="hover:underline cursor-pointer"
                          title="Click to view cash orders"
                        >
                          <span className="font-bold text-slate-900">{row.cashCount}</span>
                          <span className="text-[11px] text-slate-500 ml-1">
                            (₹{row.cashAmount.toLocaleString()})
                          </span>
                        </button>
                      </td>

                      {/* UPI ORDERS */}
                      <td className="py-3 px-3 text-center font-mono">
                        <button
                          type="button"
                          onClick={() =>
                            openOrdersPopup(
                              `UPI / Online Orders — ${row.friendlyDate}`,
                              `${row.upiCount} UPI/online order(s)`,
                              row.billsList.filter((b) => !getBillPaymentMode(b).includes('CASH'))
                            )
                          }
                          className="hover:underline cursor-pointer"
                          title="Click to view UPI/online orders"
                        >
                          <span className="font-bold text-[#D4621A]">{row.upiCount}</span>
                          <span className="text-[11px] text-[#D4621A]/80 ml-1">
                            (₹{row.upiAmount.toLocaleString()})
                          </span>
                        </button>
                      </td>

                      {/* PARTIAL / DUE */}
                      <td className="py-3 px-3 text-center">
                        {row.partialCount > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              openOrdersPopup(
                                `Partial / Due Orders — ${row.friendlyDate}`,
                                `${row.partialCount} order(s) with pending due`,
                                row.billsList.filter((b) => getBillDueRupees(b) > 0)
                              )
                            }
                            className="hover:underline cursor-pointer"
                            title="Click to view due orders"
                          >
                            <span className="font-bold text-amber-700">{row.partialCount}</span>
                            {row.dueAmount > 0 && (
                              <span className="text-[11px] text-amber-600 ml-1">
                                (₹{row.dueAmount.toLocaleString()})
                              </span>
                            )}
                          </button>
                        ) : (
                          <span className="font-bold text-amber-700">{row.partialCount}</span>
                        )}
                      </td>

                      {/* CONTACTS */}
                      <td className="py-3 px-3 text-center font-semibold text-slate-800">
                        {row.contactsCount}
                      </td>

                      {/* SERVICES / ITEMS */}
                      <td className="py-3 px-3 text-center font-mono text-slate-700">
                        <button
                          type="button"
                          onClick={() =>
                            openOrdersPopup(
                              `Items & Services — ${row.friendlyDate}`,
                              `${row.servicesCount} unique item(s) across ${row.totalOrders} order(s)`,
                              row.billsList
                            )
                          }
                          className="hover:text-[#EA580C] hover:underline cursor-pointer"
                        >
                          {row.servicesCount} items
                        </button>
                      </td>

                      {/* REVENUE */}
                      <td className="py-3 px-4 text-right font-black text-slate-900 font-mono text-sm">
                        <button
                          type="button"
                          onClick={() => setSelectedPopupDate(row)}
                          className="hover:text-[#EA580C] hover:underline cursor-pointer font-black"
                          title="Click to view revenue breakdown by shop"
                        >
                          ₹{row.revenue.toLocaleString()}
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

      {/* 5. POPUP MODAL: SHOP BREAKDOWN FOR SELECTED DATE */}
      {selectedPopupDate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-[#F8F3F0] rounded-2xl max-w-5xl w-full max-h-[85vh] shadow-2xl border border-slate-300 p-6 flex flex-col">
            {/* Modal Header + 6 Summary Strip inside Shop Breakdown Modal */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C]">
                  SHOP BREAKDOWN
                </div>
                <h3 className="text-base font-bold text-slate-900 m-0">
                  {selectedPopupDate.friendlyDate}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 m-0">
                  {selectedPopupDate.shops.length} shop(s) &bull; Cash, UPI, Partial Due, Contacts &amp; Revenue &bull; balanced
                </p>
              </div>
              <button
                onClick={() => setSelectedPopupDate(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer text-xs font-bold"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-3">
              {[
                { label: 'TOTAL', val: selectedPopupDate.totalOrders },
                { label: 'COMPLETED', val: selectedPopupDate.completedCount },
                { label: 'PENDING / DUE', val: selectedPopupDate.partialCount },
                { label: 'CASH / UPI', val: `${selectedPopupDate.cashCount} / ${selectedPopupDate.upiCount}` },
                { label: 'CONTACTS', val: selectedPopupDate.contactsCount },
                { label: 'REVENUE', val: `₹${selectedPopupDate.revenue.toLocaleString()}` },
              ].map((card) => (
                <div key={card.label} className="bg-white rounded-xl border border-slate-200 px-3 py-2">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                    {card.label}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">{card.val}</div>
                </div>
              ))}
            </div>

            {/* Detailed Table in Centered Card */}
            <div className="overflow-x-auto flex-1 mt-4">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100/70 font-mono">
                    <SortableTh label="SHOP NAME" sortKey="shopName" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                    <SortableTh label="PHONE & CITY" sortKey="city" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3" />
                    <SortableTh label="TOTAL ORDERS" sortKey="totalOrders" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                    <SortableTh label="CASH" sortKey="cashCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                    <SortableTh label="UPI" sortKey="upiCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                    <SortableTh label="PARTIAL / DUE" sortKey="partialCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3" />
                    <SortableTh label="ITEMS / SERVICES" sortKey="servicesCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} className="py-3 px-3" />
                    <SortableTh label="REVENUE" sortKey="revenue" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="right" className="py-3 px-3" />
                    <th className="py-3 px-3 text-center">ACTION</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-900">
                  {sortByAccessors(selectedPopupDate.shops, popupShopSort, {
                    shopName: (s) => s.shopName,
                    city: (s) => s.city,
                    totalOrders: (s) => s.totalOrders,
                    cashCount: (s) => s.cashCount,
                    upiCount: (s) => s.upiCount,
                    partialCount: (s) => s.partialCount,
                    servicesCount: (s) => s.servicesCount,
                    revenue: (s) => s.revenue,
                  }).map((s) => (
                    <tr key={s.shopId} className="hover:bg-[#F8F3F0]/20 transition-colors">
                      {/* SHOP NAME */}
                      <td className="py-3 px-3 font-bold text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <span>{s.shopName}</span>
                          <SubscriptionStatusIcon
                            state={getShopSubscriptionState(s.shopId, subscriptions, s.shopObj, payments)}
                            size="sm"
                          />
                        </div>
                      </td>

                      {/* PHONE & CITY */}
                      <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">
                        <div>{s.city}</div>
                        <div className="text-slate-400">{s.phone}</div>
                      </td>

                      {/* TOTAL ORDERS (Clickable -> Opens Shop Orders List Popup) */}
                      <td className="py-3 px-3 text-center font-mono">
                        <button
                          type="button"
                          onClick={() =>
                            openOrdersPopup(
                              `${s.shopName} — Orders`,
                              `${selectedPopupDate.friendlyDate} • ${s.totalOrders} order(s)`,
                              s.billsList
                            )
                          }
                          className="px-2 py-0.5 rounded font-bold text-slate-900 hover:text-[#EA580C] hover:bg-[#FFEDD5] underline decoration-[#EA580C]/40 underline-offset-4 cursor-pointer"
                          title="Click to list orders for this shop"
                        >
                          {s.totalOrders}
                        </button>
                      </td>

                      {/* CASH */}
                      <td className="py-3 px-3 text-center font-mono text-slate-800 font-semibold">
                        <div>{s.cashCount}</div>
                        <div className="text-[10px] text-slate-500 font-normal">₹{s.cashAmount.toLocaleString()}</div>
                      </td>

                      {/* UPI */}
                      <td className="py-3 px-3 text-center font-mono text-[#D4621A] font-semibold">
                        <div>{s.upiCount}</div>
                        <div className="text-[10px] text-[#D4621A]/80 font-normal">₹{s.upiAmount.toLocaleString()}</div>
                      </td>

                      {/* PARTIAL / DUE */}
                      <td className="py-3 px-3 text-center font-mono text-amber-700">
                        <div>{s.partialCount}</div>
                        {s.dueAmount > 0 && (
                          <div className="text-[10px] text-amber-600 font-normal">₹{s.dueAmount.toLocaleString()}</div>
                        )}
                      </td>

                      {/* ITEMS USED */}
                      <td className="py-3 px-3 text-[11px]">
                        <div className="font-bold text-slate-900 font-mono">
                          {s.servicesCount} items
                        </div>
                        {s.servicesList.length > 0 && (
                          <div
                            className="text-slate-500 max-w-[200px] truncate"
                            title={s.servicesList.map((item) => `${item.name} (${item.count})`).join(', ')}
                          >
                            {s.servicesList.slice(0, 3).map((item) => item.name).join(', ')}
                            {s.servicesList.length > 3 ? '...' : ''}
                          </div>
                        )}
                      </td>

                      {/* REVENUE */}
                      <td className="py-3 px-3 text-right font-black text-slate-900 font-mono">
                        ₹{s.revenue.toLocaleString()}
                      </td>

                      {/* ACTION: VIEW SHOP */}
                      <td className="py-3 px-3 text-center">
                        {s.shopObj ? (
                          <button
                            onClick={() => {
                              setSelectedPopupDate(null);
                              handleSelectShop(s.shopObj!);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4621A] hover:bg-[#bf5312] text-white text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <span>View Shop</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-end">
              <button
                onClick={() => setSelectedPopupDate(null)}
                className="px-4 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. ORDERS LIST POPUP MODAL */}
      {selectedOrdersPopup && (
        <div
          onClick={() => setSelectedOrdersPopup(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-5xl w-full max-h-[88vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#F8F3F0] border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedOrdersPopup.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {selectedOrdersPopup.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={ordersPopupSearch}
                    onChange={(e) => setOrdersPopupSearch(e.target.value)}
                    placeholder="Search invoice, shop, customer..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-900 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrdersPopup(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Table Body */}
            <div className="overflow-auto flex-1">
              {filteredPopupBills.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No orders match your filter.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-600 font-mono z-10">
                    <tr>
                      <SortableTh label="Invoice #" sortKey="invoice" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-2.5 px-3.5" />
                      <SortableTh label="Shop" sortKey="shop" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-2.5 px-3.5" />
                      <SortableTh label="Customer" sortKey="customer" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-2.5 px-3.5" />
                      <SortableTh label="Date & Time" sortKey="ts" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} className="py-2.5 px-3.5" />
                      <SortableTh label="Payment" sortKey="mode" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-2.5 px-3.5" />
                      <SortableTh label="Amount" sortKey="amount" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} align="right" className="py-2.5 px-3.5" />
                      <SortableTh label="Status" sortKey="status" sort={ordersPopupSort} onSort={(k, d) => setOrdersPopupSort((s) => nextSortState(s, k, d))} defaultDir="asc" align="center" className="py-2.5 px-3.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPopupBills.map((b) => {
                      const shop = b.shop || shopMap.get(b.shop_id);
                      const amt = Number(b.total_amount ?? (b.total_minor ? Math.round(b.total_minor / 100) : 0));
                      const due = getBillDueRupees(b);
                      const mode = getBillPaymentMode(b);
                      const ts = b.issued_at || b.completed_at || b.created_at;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {b.invoice_number || b.bill_number || b.id.slice(0, 8)}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (shop) {
                                  setSelectedOrdersPopup(null);
                                  setSelectedPopupDate(null);
                                  handleSelectShop(shop);
                                }
                              }}
                              className="text-left font-semibold text-slate-900 hover:text-[#EA580C] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>{shop?.name || 'Shop'}</span>
                              {shop && (
                                <SubscriptionStatusIcon
                                  state={getShopSubscriptionState(shop.id, subscriptions, shop, payments)}
                                  size="xs"
                                />
                              )}
                            </button>
                            <div className="text-[10.5px] text-slate-400">{shop?.city || 'Tamil Nadu'}</div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="font-medium text-slate-800">
                              {b.customer?.name || b.customer_name || 'Walk-in Client'}
                            </div>
                            <div className="text-[10.5px] font-mono text-slate-400">
                              {b.customer?.phone || b.customer_phone || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                            <div>{ts ? new Date(ts).toLocaleDateString('en-IN') : '—'}</div>
                            <div className="text-[10px] text-slate-400">
                              {ts
                                ? new Date(ts).toLocaleTimeString('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    hour12: true,
                                  })
                                : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[10.5px] font-bold border border-slate-200">
                              {mode}
                            </span>
                            {due > 0 && (
                              <div className="text-[10px] text-amber-700 font-mono mt-0.5">
                                Due: ₹{due.toLocaleString()}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            ₹{amt.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {b.status || 'completed'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="font-mono text-slate-500">
                Showing {filteredPopupBills.length} of {selectedOrdersPopup.bills.length} order(s)
              </span>
              <button
                type="button"
                onClick={() => setSelectedOrdersPopup(null)}
                className="px-4 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
