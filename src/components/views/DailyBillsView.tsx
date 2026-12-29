'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  Download,
  Search,
  X,
  ChevronRight,
} from 'lucide-react';
import { Bill, Shop, Payment, Customer, Profile, ShopMember } from '../../types/database';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { fetchDeviceMetaByShop, formatIstDateTime, ShopDeviceMeta } from '../../utils/shopDeviceMeta';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { useAuth } from '../../context/AuthContext';
import { Button, Input } from 'antd';

interface DailyBillsViewProps {
  bills: Bill[];
  shops: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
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
  ownerName: string;
  city: string;
  state: string;
  language: string;
  phone: string;
  registeredIst: string;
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

type BreakdownMetricFilter =
  | 'all'
  | 'totalOrders'
  | 'completed'
  | 'cash'
  | 'upi'
  | 'partial'
  | 'contacts'
  | 'items'
  | 'revenue';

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
  profiles = [],
  shopMembers = [],
  payments = [],
  customers = [],
  subscriptions = [],
  loading = false,
  onRefresh,
  onOpenShopDrawer,
  onSelectSalon,
  onShowToast,
}: DailyBillsViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [tableSort, setTableSort] = useState<TableSortState<string>>({ key: 'rawDate', dir: 'desc' });
  const [popupShopSort, setPopupShopSort] = useState<TableSortState<string>>({ key: 'totalOrders', dir: 'desc' });
  const [ordersPopupSort, setOrdersPopupSort] = useState<TableSortState<string>>({ key: 'ts', dir: 'desc' });
  const [selectedPopupState, setSelectedPopupState] = useState<{
    row: DayMetricsRow;
    metricLabel: string;
    filter: BreakdownMetricFilter;
    showAll: boolean;
  } | null>(null);
  const [selectedOrdersPopup, setSelectedOrdersPopup] = useState<{
    title: string;
    subtitle: string;
    bills: Bill[];
  } | null>(null);
  const [ordersPopupSearch, setOrdersPopupSearch] = useState('');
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedOrdersPopup) {
          setSelectedOrdersPopup(null);
        } else if (selectedPopupState) {
          setSelectedPopupState(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrdersPopup, selectedPopupState]);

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
          ownerName: sh ? resolveShopOwnerName(sh, profiles, shopMembers, sData.bills) : '—',
          city: sh?.city || '—',
          state: sh?.state || '—',
          language: (sh as any)?.language || '—',
          phone: sh?.phone || '—',
          registeredIst: formatIstDateTime(sh?.created_at),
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
  }, [bills, customers, paymentByBillId, shopMap, profiles, shopMembers]);

  const openShopBreakdown = (
    row: DayMetricsRow,
    metricLabel: string,
    filter: BreakdownMetricFilter
  ) => {
    setSelectedPopupState({
      row,
      metricLabel,
      filter,
      showAll: filter === 'all',
    });
  };

  const visiblePopupShops = useMemo(() => {
    if (!selectedPopupState) return [];
    const { row, filter, showAll } = selectedPopupState;
    const filtered = showAll || filter === 'all'
      ? row.shops
      : row.shops.filter((s) => {
          if (filter === 'totalOrders') return s.totalOrders > 0;
          if (filter === 'completed') return s.completedCount > 0;
          if (filter === 'cash') return s.cashCount > 0;
          if (filter === 'upi') return s.upiCount > 0;
          if (filter === 'partial') return s.partialCount > 0;
          if (filter === 'contacts') return s.contactsCount > 0;
          if (filter === 'items') return s.servicesCount > 0;
          if (filter === 'revenue') return s.revenue > 0;
          return true;
        });

    return sortByAccessors(filtered, popupShopSort, {
      shopName: (s) => s.shopName,
      city: (s) => s.city,
      state: (s) => s.state,
      registeredAt: (s) => s.shopObj?.created_at || '',
      totalOrders: (s) => s.totalOrders,
      completedCount: (s) => s.completedCount,
      partialCount: (s) => s.partialCount,
      cashCount: (s) => s.cashCount,
      upiCount: (s) => s.upiCount,
      contactsCount: (s) => s.contactsCount,
      revenue: (s) => s.revenue,
    });
  }, [selectedPopupState, popupShopSort]);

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
          <h1 className="text-xl sm:text-2xl font-black text-neutral-900 tracking-tight">
            Daily Order Metrics
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Real order metrics across shops: Pending/Due &rarr; Completed &amp; Settled (Cash / UPI) with Contacts Added &amp; Revenue.
          </p>
          <div className="flex items-center gap-2.5 flex-wrap mt-2">
            <span className="text-[11px] text-neutral-500">
              Updated {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })},{' '}
              {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-neutral-100 text-neutral-950 border border-neutral-200">
              <span className="w-1.5 h-1.5 rounded-full -900" />
              <span>
                Balanced &bull; {summary.partialCount.toLocaleString()} + {summary.completedCount.toLocaleString()} ={' '}
                {summary.totalOrders.toLocaleString()}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            size="small"
            icon={<RotateCcw className="w-3.5 h-3.5 text-[#0A0A0A]" />}
            onClick={() => (onRefresh ? onRefresh() : window.location.reload())}
            title="Refresh Data"
          >
            Refresh
          </Button>

          {isAdminOrSuperAdmin && (
            <Button
              size="small"
              type="primary"
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={handleExportCSV}
            >
              Export Excel
            </Button>
          )}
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
          className="text-left bg-white border border-neutral-200/90 hover:border-[#0A0A0A] rounded-2xl p-4 shadow-2xs transition-all cursor-pointer group"
          title="Click to list all orders"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 group-hover:text-[#0A0A0A] flex items-center justify-between">
            <span>TOTAL ORDERS</span>
            <span className="text-[10px] opacity-0 group-hover:opacity-100 font-bold">List &rarr;</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 group-hover:text-[#0A0A0A] mt-1 transition-colors">
            {summary.totalOrders.toLocaleString()}
          </div>
          <div className="text-[11px] text-neutral-400 mt-1">created in selected range</div>
        </button>

        {/* COMPLETED ORDERS */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-950">
            COMPLETED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-950 mt-1">
            {summary.completedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {summary.completedPct}% of total &bull; settled orders
          </div>
        </div>

        {/* PENDING / DUE */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-800">
            PENDING / DUE
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-800 mt-1">
            {summary.partialCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-neutral-950/80 mt-1">
            {summary.partialPct}% of total &bull; ₹{summary.dueAmount.toLocaleString()} due
          </div>
        </div>

        {/* CASH & UPI SPLIT */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
            CASH &amp; UPI
          </div>
          <div className="text-lg font-black text-neutral-900 mt-1 leading-tight">
            {summary.cashCount.toLocaleString()} <span className="text-xs font-semibold text-neutral-400">Cash</span>
            {' · '}
            <span className="text-[#0A0A0A]">{summary.upiCount.toLocaleString()}</span>{' '}
            <span className="text-xs font-semibold text-[#0A0A0A]/80">UPI</span>
          </div>
          <div className="text-[11px] text-neutral-500 mt-1.5">
            ₹{summary.cashAmount.toLocaleString()} / ₹{summary.upiAmount.toLocaleString()}
          </div>
        </div>

        {/* CONTACTS ADDED */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
            CONTACTS ADDED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 mt-1">
            {summary.contactsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-neutral-400 mt-1">
            new customers in range
          </div>
        </div>

        {/* TOTAL REVENUE */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A0A0A]">
            REVENUE EARNED
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#0A0A0A] mt-1">
            ₹{summary.revenue.toLocaleString()}
          </div>
          <div className="text-[11px] text-neutral-400 mt-1">
            {summary.uniqueServicesCount} unique items sold
          </div>
        </div>
      </div>

      {/* 3. DAILY BREAKDOWN CONTROLS & TABLE */}
      <div className="space-y-4">
        {/* Controls row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-neutral-900">
              Daily breakdown
            </h2>
            <p className="text-xs text-neutral-500 font-mono mt-0.5">
              {filteredRows.length} days recorded
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Search input */}
            <Input
              size="small"
              allowClear
              prefix={<Search className="w-3.5 h-3.5 text-neutral-400" />}
              placeholder="Search shop, phone, city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 210 }}
            />

            {/* Month Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSelectedMonth('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedMonth === 'all'
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-white text-neutral-600 border border-neutral-300 hover:text-neutral-900'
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
                      ? 'bg-[#0A0A0A] text-white'
                      : 'bg-white text-neutral-600 border border-neutral-300 hover:text-neutral-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Export CSV Button (Admin & Super Admin only) */}
            {isAdminOrSuperAdmin && (
              <Button
                size="small"
                icon={<Download className="w-3.5 h-3.5 text-[#0A0A0A]" />}
                onClick={handleExportCSV}
              >
                Export CSV
              </Button>
            )}
          </div>
        </div>

        {/* 4. DAILY BREAKDOWN TABLE */}
        <div className="crm-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-neutral-200 text-[10px] font-bold uppercase tracking-wider text-neutral-500 bg-neutral-50/80">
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
              <tbody className="divide-y divide-neutral-100 text-neutral-800">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-xs text-neutral-400">
                      Loading daily order metrics...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-xs text-neutral-400">
                      No order records found for the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr key={row.rawDate} className="hover:bg-[#FAFAFA]/20 transition-colors">
                      {/* DATE (CLICKABLE WITH "View shop breakdown" SUBTITLE) */}
                      <td className="py-3 px-4">
                        <button
                          onClick={() => openShopBreakdown(row, 'ALL SHOPS', 'all')}
                          className="text-left group cursor-pointer"
                          title="Click to view shop breakdown"
                        >
                          <div className="font-bold text-neutral-900 text-xs group-hover:text-[#0A0A0A] underline decoration-[#0A0A0A]/40 underline-offset-2 transition-colors">
                            {row.friendlyDate}
                          </div>
                          <div className="text-[10px] text-[#0A0A0A] font-semibold mt-0.5">
                            View shop breakdown
                          </div>
                        </button>
                      </td>

                      {/* TOTAL ORDERS (Clickable -> Opens Shop Breakdown Popup) */}
                      <td className="py-3 px-3 text-center text-sm">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'TOTAL ORDERS', 'totalOrders')}
                          className="px-2.5 py-0.5 rounded-full bg-neutral-100 font-bold text-neutral-900 hover:text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer tabular-nums"
                          title="Click to view shops for this date"
                        >
                          {row.totalOrders}
                        </button>
                      </td>

                      {/* COMPLETED */}
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'COMPLETED ORDERS', 'completed')}
                          className="inline-flex px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-950 font-bold text-xs hover:bg-neutral-200 transition-colors cursor-pointer tabular-nums"
                          title="Click to view shops with completed orders"
                        >
                          {row.completedCount}
                        </button>
                      </td>

                      {/* CASH ORDERS */}
                      <td className="py-3 px-3 text-center font-mono">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'CASH ORDERS', 'cash')}
                          className="hover:underline cursor-pointer"
                          title="Click to view shops with cash orders"
                        >
                          <span className="font-bold text-neutral-900">{row.cashCount}</span>
                          <span className="text-[11px] text-neutral-500 ml-1">
                            (₹{row.cashAmount.toLocaleString()})
                          </span>
                        </button>
                      </td>

                      {/* UPI ORDERS */}
                      <td className="py-3 px-3 text-center font-mono">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'UPI / ONLINE ORDERS', 'upi')}
                          className="hover:underline cursor-pointer"
                          title="Click to view shops with UPI/online orders"
                        >
                          <span className="font-bold text-[#0A0A0A]">{row.upiCount}</span>
                          <span className="text-[11px] text-[#0A0A0A]/80 ml-1">
                            (₹{row.upiAmount.toLocaleString()})
                          </span>
                        </button>
                      </td>

                      {/* PARTIAL / DUE */}
                      <td className="py-3 px-3 text-center">
                        {row.partialCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => openShopBreakdown(row, 'PENDING / DUE ORDERS', 'partial')}
                            className="hover:underline cursor-pointer"
                            title="Click to view shops with due orders"
                          >
                            <span className="font-bold text-neutral-950">{row.partialCount}</span>
                            {row.dueAmount > 0 && (
                              <span className="text-[11px] text-neutral-800 ml-1">
                                (₹{row.dueAmount.toLocaleString()})
                              </span>
                            )}
                          </button>
                        ) : (
                          <span className="font-bold text-neutral-950">{row.partialCount}</span>
                        )}
                      </td>

                      {/* CONTACTS */}
                      <td className="py-3 px-3 text-center font-semibold text-neutral-800">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'CONTACTS ADDED', 'contacts')}
                          className="hover:underline cursor-pointer tabular-nums"
                          title="Click to view shops that added contacts"
                        >
                          {row.contactsCount}
                        </button>
                      </td>

                      {/* SERVICES / ITEMS */}
                      <td className="py-3 px-3 text-center font-mono text-neutral-700">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'ITEMS & SERVICES', 'items')}
                          className="hover:text-[#0A0A0A] hover:underline cursor-pointer"
                          title="Click to view shop breakdown by items"
                        >
                          {row.servicesCount} items
                        </button>
                      </td>

                      {/* REVENUE */}
                      <td className="py-3 px-4 text-right font-black text-neutral-900 font-mono text-sm">
                        <button
                          type="button"
                          onClick={() => openShopBreakdown(row, 'REVENUE', 'revenue')}
                          className="hover:text-[#0A0A0A] hover:underline cursor-pointer font-black"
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

      {/* 5. POPUP MODAL: SHOP BREAKDOWN FOR SELECTED DATE (Image 2 UI, Zero KPI Cards, Strict Monochrome) */}
      {selectedPopupState && (
        <div
          onClick={() => setSelectedPopupState(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-6xl w-full max-h-[86vh] shadow-2xl border border-neutral-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Modal Header (No KPI Cards per user instruction) */}
            <div className="px-6 py-4 border-b border-neutral-100 flex items-start justify-between gap-4 bg-white">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  SHOP BREAKDOWN &middot; {selectedPopupState.showAll ? 'ALL SHOPS' : selectedPopupState.metricLabel}
                </div>
                <h3 className="text-xl font-bold text-[#0A0A0A] m-0 mt-0.5 tracking-tight">
                  {selectedPopupState.row.friendlyDate}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5 m-0">
                  {visiblePopupShops.length} shop{visiblePopupShops.length === 1 ? '' : 's'} &middot; real Supabase records
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!selectedPopupState.showAll &&
                  selectedPopupState.row.shops.length > visiblePopupShops.length && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPopupState((prev) =>
                          prev ? { ...prev, showAll: true } : prev
                        )
                      }
                      className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-50 hover:border-neutral-300 transition-colors cursor-pointer"
                    >
                      Show all ({selectedPopupState.row.shops.length})
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setSelectedPopupState(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-800 hover:bg-neutral-50 hover:border-neutral-300 transition-colors cursor-pointer"
                  title="Close modal (Esc)"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Detailed Table directly below Header */}
            <div className="flex-1 overflow-auto bg-white">
              {visiblePopupShops.length === 0 ? (
                <div className="py-14 text-center text-xs text-neutral-400">
                  No shops recorded for {selectedPopupState.metricLabel.toLowerCase()} on this date.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-neutral-50/95 backdrop-blur-xs border-b border-neutral-200 z-10">
                    <tr className="text-[10.5px] font-semibold uppercase tracking-wider text-neutral-500">
                      <SortableTh label="BUSINESS & USER" sortKey="shopName" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 pl-6 pr-3 whitespace-nowrap" />
                      <th className="py-3 px-3 whitespace-nowrap">MOBILE</th>
                      <SortableTh label="CITY" sortKey="city" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="STATE" sortKey="state" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                      <th className="py-3 px-3 whitespace-nowrap">VERSION</th>
                      <th className="py-3 px-3 whitespace-nowrap">LANGUAGE</th>
                      <SortableTh label="REGISTERED (IST)" sortKey="registeredAt" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="TOTAL" sortKey="totalOrders" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="COMPLETED" sortKey="completedCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="PENDING / DUE" sortKey="partialCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="CASH" sortKey="cashCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="UPI" sortKey="upiCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="CONTACTS" sortKey="contactsCount" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                      <SortableTh label="REVENUE" sortKey="revenue" sort={popupShopSort} onSort={(k, d) => setPopupShopSort((s) => nextSortState(s, k, d))} align="right" className="py-3 px-3 whitespace-nowrap" />
                      <th className="py-3 pl-3 pr-6 text-center whitespace-nowrap">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-neutral-900">
                    {visiblePopupShops.map((s) => {
                      const versionLabel = deviceMetaByShop.get(s.shopId)?.versionLabel || '—';
                      return (
                        <tr key={s.shopId} className="hover:bg-neutral-50/70 transition-colors">
                          {/* BUSINESS & USER */}
                          <td className="py-3 pl-6 pr-3 max-w-[210px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <SubscriptionStatusIcon
                                state={getShopSubscriptionState(s.shopId, subscriptions, s.shopObj, payments)}
                                size="xs"
                              />
                              <span className="font-semibold text-[#0A0A0A] truncate">
                                {s.shopName}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                              {s.ownerName && s.ownerName !== '—' ? s.ownerName : s.shopName}
                            </div>
                          </td>

                          {/* MOBILE */}
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums text-neutral-700">
                            {s.phone && s.phone !== '—' ? (
                              <a
                                href={`tel:${s.phone}`}
                                className="hover:text-[#0A0A0A] hover:underline"
                                title="Click to call"
                              >
                                {s.phone}
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* CITY */}
                          <td className="py-3 px-3 text-neutral-700 max-w-[130px] truncate" title={s.city}>
                            {s.city}
                          </td>

                          {/* STATE */}
                          <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                            {s.state}
                          </td>

                          {/* VERSION */}
                          <td className="py-3 px-3 text-neutral-700 whitespace-nowrap tabular-nums">
                            {versionLabel}
                          </td>

                          {/* LANGUAGE */}
                          <td className="py-3 px-3 text-neutral-500 whitespace-nowrap">
                            {s.language}
                          </td>

                          {/* REGISTERED (IST) */}
                          <td className="py-3 px-3 text-neutral-600 whitespace-nowrap tabular-nums">
                            {s.registeredIst}
                          </td>

                          {/* TOTAL ORDERS (Clickable -> Opens Shop Orders List Popup) */}
                          <td className="py-3 px-3 text-center tabular-nums">
                            {s.totalOrders > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openOrdersPopup(
                                    `${s.shopName} — Orders`,
                                    `${selectedPopupState.row.friendlyDate} • ${s.totalOrders} order(s)`,
                                    s.billsList
                                  )
                                }
                                className="px-2 py-0.5 rounded font-bold text-[#0A0A0A] hover:bg-neutral-100 underline decoration-neutral-400 underline-offset-4 cursor-pointer"
                                title="Click to list orders for this shop"
                              >
                                {s.totalOrders}
                              </button>
                            ) : (
                              <span className="text-neutral-400">0</span>
                            )}
                          </td>

                          {/* COMPLETED */}
                          <td className="py-3 px-3 text-center tabular-nums text-neutral-800 font-medium">
                            {s.completedCount}
                          </td>

                          {/* PENDING / DUE */}
                          <td className="py-3 px-3 text-center tabular-nums text-neutral-800">
                            <div>{s.partialCount}</div>
                            {s.dueAmount > 0 && (
                              <div className="text-[10px] text-neutral-500">₹{s.dueAmount.toLocaleString('en-IN')}</div>
                            )}
                          </td>

                          {/* CASH */}
                          <td className="py-3 px-3 text-center tabular-nums text-neutral-800">
                            <div>{s.cashCount}</div>
                            {s.cashAmount > 0 && (
                              <div className="text-[10px] text-neutral-500">₹{s.cashAmount.toLocaleString('en-IN')}</div>
                            )}
                          </td>

                          {/* UPI */}
                          <td className="py-3 px-3 text-center tabular-nums text-neutral-800">
                            <div>{s.upiCount}</div>
                            {s.upiAmount > 0 && (
                              <div className="text-[10px] text-neutral-500">₹{s.upiAmount.toLocaleString('en-IN')}</div>
                            )}
                          </td>

                          {/* CONTACTS */}
                          <td className="py-3 px-3 text-center tabular-nums text-neutral-700">
                            {s.contactsCount}
                          </td>

                          {/* REVENUE */}
                          <td className="py-3 px-3 text-right font-bold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                            ₹{s.revenue.toLocaleString('en-IN')}
                          </td>

                          {/* ACTION: VIEW SHOP */}
                          <td className="py-3 pl-3 pr-6 text-center whitespace-nowrap">
                            {s.shopObj ? (
                              <button
                                onClick={() => {
                                  setSelectedPopupState(null);
                                  handleSelectShop(s.shopObj!);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                <span>View</span>
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="text-neutral-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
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
            className="bg-white rounded-2xl max-w-5xl w-full max-h-[88vh] shadow-2xl border border-neutral-200 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#FAFAFA] border-b border-neutral-200 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  {selectedOrdersPopup.title}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5 font-mono">
                  {selectedOrdersPopup.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={ordersPopupSearch}
                    onChange={(e) => setOrdersPopupSearch(e.target.value)}
                    placeholder="Search invoice, shop, customer..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white text-neutral-900 focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrdersPopup(null)}
                  className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200 transition-colors cursor-pointer"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Table Body */}
            <div className="overflow-auto flex-1">
              {filteredPopupBills.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-400">
                  No orders match your filter.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10.5px] font-bold uppercase tracking-wider text-neutral-600 font-mono z-10">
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
                  <tbody className="divide-y divide-neutral-100">
                    {filteredPopupBills.map((b) => {
                      const shop = b.shop || shopMap.get(b.shop_id);
                      const amt = Number(b.total_amount ?? (b.total_minor ? Math.round(b.total_minor / 100) : 0));
                      const due = getBillDueRupees(b);
                      const mode = getBillPaymentMode(b);
                      const ts = b.issued_at || b.completed_at || b.created_at;
                      return (
                        <tr key={b.id} className="hover:bg-neutral-50/80 transition-colors">
                          <td className="py-2.5 px-3.5 font-mono font-bold text-neutral-900 whitespace-nowrap">
                            {b.invoice_number || b.bill_number || b.id.slice(0, 8)}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (shop) {
                                  setSelectedOrdersPopup(null);
                                  setSelectedPopupState(null);
                                  handleSelectShop(shop);
                                }
                              }}
                              className="text-left font-semibold text-neutral-900 hover:text-[#0A0A0A] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>{shop?.name || 'Shop'}</span>
                              {shop && (
                                <SubscriptionStatusIcon
                                  state={getShopSubscriptionState(shop.id, subscriptions, shop, payments)}
                                  size="xs"
                                />
                              )}
                            </button>
                            <div className="text-[10.5px] text-neutral-400">{shop?.city || 'Tamil Nadu'}</div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="font-medium text-neutral-800">
                              {b.customer?.name || b.customer_name || 'Walk-in Client'}
                            </div>
                            <div className="text-[10.5px] font-mono text-neutral-400">
                              {b.customer?.phone || b.customer_phone || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-neutral-600 whitespace-nowrap">
                            <div>{ts ? new Date(ts).toLocaleDateString('en-IN') : '—'}</div>
                            <div className="text-[10px] text-neutral-400">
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
                            <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-800 font-mono text-[10.5px] font-bold border border-neutral-200">
                              {mode}
                            </span>
                            {due > 0 && (
                              <div className="text-[10px] text-neutral-950 font-mono mt-0.5">
                                Due: ₹{due.toLocaleString()}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono font-bold text-neutral-900 whitespace-nowrap">
                            ₹{amt.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-neutral-100 text-neutral-950 border border-neutral-200">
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
            <div className="px-6 py-3 bg-neutral-50 border-t border-neutral-200 flex items-center justify-between text-xs">
              <span className="font-mono text-neutral-500">
                Showing {filteredPopupBills.length} of {selectedOrdersPopup.bills.length} order(s)
              </span>
              <button
                type="button"
                onClick={() => setSelectedOrdersPopup(null)}
                className="px-4 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white font-bold transition-colors cursor-pointer"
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
