import React, { useState, useMemo } from 'react';
import {
  Store,
  Users,
  Scissors,
  CreditCard,
  CalendarCheck,
  UserX,
  MessageSquare,
  ChevronRight,
  TrendingUp,
  Shield,
  Filter,
  Search,
  RotateCcw,
  Building2,
  Activity,
  Layers,
  Calendar,
  DollarSign,
  Receipt,
  Clock,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Check,
  Sliders,
  Wallet,
  MapPin,
  X,
  Phone,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import { KPICard } from '../common/KPICard';
import { StatusBadge } from '../common/StatusBadge';
import { ExportButton } from '../common/ExportButton';
import { useDateFilter } from '../../context/DateFilterContext';
import { filterByDateRange, formatDateTime, formatDate } from '../../utils/dateUtils';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import {
  Shop,
  Profile,
  Staff,
  Customer,
  Bill,
  Payment,
  Appointment,
  AccountDeletion,
  SupportMessage,
} from '../../types/database';
import { DateFilterOption, NavView } from '../../types/dashboard';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon, SubscriptionBadgeLegend } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface DashboardViewProps {
  shops: Shop[];
  profiles: Profile[];
  staff: Staff[];
  customers: Customer[];
  bills: Bill[];
  payments: Payment[];
  appointments?: Appointment[];
  deletions?: AccountDeletion[];
  supportMessages?: SupportMessage[];
  subscriptions?: any[];
  loading?: boolean;
  onRefresh?: () => void;
  onNavigate: (view: NavView) => void;
  onSelectSalon?: (shop: Shop) => void;
  onNavigateToStaff?: () => void;
  onNavigateToStylists?: () => void;
  onOpenPrivacyPolicy?: () => void;
  onOpenDeleteAccount?: () => void;
  initialTab?: 'overview' | 'daily_ledger' | 'all_bills' | 'salon_breakdown' | 'subscription_revenue';
}

// Minimal professional chart palette adhering to taste-skill
const CHART_PALETTE = ['#0A0A0A', '#404040', '#525252', '#A3A3A3', '#D4D4D4', '#E5E5E5'];

const Metric: React.FC<{ label: string; value: string; sub?: string; onClick?: () => void }> = ({
  label,
  value,
  sub,
  onClick,
}) => (
  <div
    onClick={onClick}
    className={`p-3.5 min-w-0 ${onClick ? 'cursor-pointer hover:bg-neutral-50/70 transition-colors' : ''}`}
  >
    <div className="text-[11.5px] text-neutral-500 font-normal truncate">{label}</div>
    <div className="text-xl font-mono tabular-nums text-neutral-900 font-semibold tracking-tight mt-1 truncate">{value}</div>
    {sub && <div className="text-[10.5px] text-neutral-400 font-normal mt-0.5 truncate">{sub}</div>}
  </div>
);

export const DashboardView: React.FC<DashboardViewProps> = ({
  shops,
  profiles,
  staff,
  customers,
  bills,
  payments,
  appointments = [],
  deletions = [],
  supportMessages = [],
  subscriptions = [],
  loading = false,
  onRefresh,
  onNavigate,
  onSelectSalon,
  onNavigateToStylists,
  onOpenPrivacyPolicy,
  onOpenDeleteAccount,
  initialTab = 'daily_ledger',
}) => {
  const { dateRange, selectedOption, setSelectedOption, setCustomRange } = useDateFilter();

  // Multi-Attribute Filter State
  const [selectedSalonFilter, setSelectedSalonFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [segmentFilter, setSegmentFilter] = useState<'all' | 'with_staff' | 'with_appts' | 'deduplicated'>('all');
  const [exactDateInput, setExactDateInput] = useState<string>('');
  const [billStatusFilter, setBillStatusFilter] = useState<string>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'overview' | 'daily_ledger' | 'all_bills' | 'salon_breakdown' | 'subscription_revenue'>(initialTab);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [billsPageSize, setBillsPageSize] = useState<number>(10);
  const [billsPage, setBillsPage] = useState<number>(1);
  const [matrixPopup, setMatrixPopup] = useState<{
    rawDate: string;
    displayDate: string;
    title: string;
    filterMode: 'all' | 'paid' | 'pending';
    bills: Bill[];
    shopFilterId?: string;
  } | null>(null);
  const [matrixPopupSearch, setMatrixPopupSearch] = useState<string>('');
  const [matrixPopupTab, setMatrixPopupTab] = useState<'shops' | 'orders'>('orders');
  const [dailyMatrixSort, setDailyMatrixSort] = useState<TableSortState>({ key: 'date', dir: 'desc' });
  const [billsLedgerSort, setBillsLedgerSort] = useState<TableSortState>({ key: 'date', dir: 'desc' });
  const [salonContribSort, setSalonContribSort] = useState<TableSortState>({ key: 'revenue', dir: 'desc' });
  const [tierLedgerSort, setTierLedgerSort] = useState<TableSortState>({ key: 'collected', dir: 'desc' });
  const [popupShopsSort, setPopupShopsSort] = useState<TableSortState>({ key: 'orders', dir: 'desc' });
  const [popupBillsSort, setPopupBillsSort] = useState<TableSortState>({ key: 'time', dir: 'desc' });

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Determine Effective Date Range
  const effectiveDateRange = useMemo(() => {
    if (exactDateInput.trim()) {
      const parts = exactDateInput.split('-');
      if (parts.length === 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        const start = new Date(year, month, day, 0, 0, 0, 0);
        const end = new Date(year, month, day, 23, 59, 59, 999);
        return {
          startDate: start,
          endDate: end,
          label: `Exact Date: ${start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`,
        };
      }
    }
    return dateRange;
  }, [exactDateInput, dateRange]);

  // Unique Payment Methods from Database
  const availablePaymentMethods = useMemo(() => {
    const set = new Set<string>();
    payments.forEach((p) => {
      const m = p.method || p.payment_method;
      if (m) set.add(m.toUpperCase());
    });
    return Array.from(set);
  }, [payments]);

  // Map of bill_id -> Payment
  const paymentByBillId = useMemo(() => {
    const map = new Map<string, Payment>();
    payments.forEach((p) => {
      if (p.bill_id) {
        map.set(p.bill_id, p);
      }
    });
    return map;
  }, [payments]);

  // Base Filtered Salons
  const baseFilteredShops = useMemo(() => {
    return shops.filter((s) => {
      if (selectedSalonFilter !== 'all' && s.id !== selectedSalonFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (s.name || '').toLowerCase().includes(q);
        const matchesCity = (s.city || '').toLowerCase().includes(q);
        const matchesPhone = (s.phone || '').includes(q);
        if (!matchesName && !matchesCity && !matchesPhone) return false;
      }
      if (segmentFilter === 'with_staff' && (!s.staff_count || s.staff_count === 0)) return false;
      if (segmentFilter === 'with_appts') {
        const hasAppts = (s.appointment_count && s.appointment_count > 0) || appointments.some((a) => a.shop_id === s.id);
        if (!hasAppts) return false;
      }
      if (segmentFilter === 'deduplicated' && (!s.duplicate_count || s.duplicate_count === 0)) return false;
      return true;
    });
  }, [shops, selectedSalonFilter, searchQuery, segmentFilter, appointments]);

  const filteredShops = useMemo(
    () => filterByDateRange(baseFilteredShops, 'created_at', effectiveDateRange),
    [baseFilteredShops, effectiveDateRange]
  );

  const matchingShopIds = useMemo(() => {
    if (selectedSalonFilter === 'all') return null;
    const selectedShopObj = shops.find((s) => s.id === selectedSalonFilter);
    return new Set(selectedShopObj?.duplicate_ids ? selectedShopObj.duplicate_ids : [selectedSalonFilter]);
  }, [selectedSalonFilter, shops]);

  // Scoped Bills
  const scopedBills = useMemo(() => {
    let list = bills;

    if (matchingShopIds) {
      list = list.filter((b) => matchingShopIds.has(b.shop_id));
    }

    if (billStatusFilter !== 'all') {
      list = list.filter((b) => (b.status || '').toLowerCase() === billStatusFilter.toLowerCase());
    }

    if (paymentMethodFilter !== 'all') {
      list = list.filter((b) => {
        const linkedPayment = paymentByBillId.get(b.id);
        const method = (linkedPayment?.method || b.payment_mode || '').toUpperCase();
        return method === paymentMethodFilter.toUpperCase();
      });
    }

    list = filterByDateRange(list, 'issued_at', effectiveDateRange);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((b) => {
        const invMatch = (b.invoice_number || b.bill_number || '').toLowerCase().includes(q);
        const shopMatch = (b.shop?.name || '').toLowerCase().includes(q);
        const custNameMatch = (b.customer?.name || b.customer_name || '').toLowerCase().includes(q);
        const custPhoneMatch = (b.customer?.phone || b.customer_phone || '').includes(q);
        const notesMatch = (b.notes || '').toLowerCase().includes(q);
        return invMatch || shopMatch || custNameMatch || custPhoneMatch || notesMatch;
      });
    }

    return list;
  }, [bills, matchingShopIds, billStatusFilter, paymentMethodFilter, effectiveDateRange, searchQuery, paymentByBillId]);

  const scopedPayments = useMemo(() => {
    let list = payments;
    if (matchingShopIds) list = list.filter((p) => matchingShopIds.has(p.shop_id));
    if (paymentMethodFilter !== 'all') {
      list = list.filter((p) => (p.method || p.payment_method || '').toUpperCase() === paymentMethodFilter.toUpperCase());
    }
    return filterByDateRange(list, 'paid_at', effectiveDateRange);
  }, [payments, matchingShopIds, paymentMethodFilter, effectiveDateRange]);

  const scopedStaff = useMemo(() => {
    if (matchingShopIds) return staff.filter((st) => matchingShopIds.has(st.shop_id));
    return staff;
  }, [staff, matchingShopIds]);

  const validScopedBills = useMemo(() => {
    return scopedBills.filter(
      (b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
    );
  }, [scopedBills]);

  const totalBilledRupees = useMemo(() => {
    return validScopedBills.reduce(
      (acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
      0
    );
  }, [validScopedBills]);

  const totalPaidRupees = useMemo(() => {
    return scopedPayments.reduce(
      (acc, p) => acc + Number(p.amount ?? (p.amount_minor ? p.amount_minor / 100 : 0)),
      0
    );
  }, [scopedPayments]);

  const avgTicketRupees = validScopedBills.length > 0 ? Math.round(totalBilledRupees / validScopedBills.length) : 0;

  // -------------------------------------------------------------
  // DAILY BILLING & REVENUE AGGREGATION
  // -------------------------------------------------------------
  interface DailyMetric {
    rawDate: string; // YYYY-MM-DD
    displayDate: string;
    billsCount: number;
    totalAmountRupees: number;
    avgBillRupees: number;
    paidBillsCount: number;
    pendingBillsCount: number;
    uniqueSalonsCount: number;
    topSalonName: string;
    topSalonId: string;
    topSalonBills: number;
    dayBills: Bill[];
  }

  const dailyBillingBreakdown = useMemo(() => {
    const map = new Map<string, { bills: Bill[]; totalRupees: number }>();

    let sourceBills = bills;
    if (selectedSalonFilter !== 'all') {
      sourceBills = sourceBills.filter((b) => b.shop_id === selectedSalonFilter);
    }
    if (paymentMethodFilter !== 'all') {
      sourceBills = sourceBills.filter((b) => {
        const p = paymentByBillId.get(b.id);
        const m = (p?.method || b.payment_mode || '').toUpperCase();
        return m === paymentMethodFilter.toUpperCase();
      });
    }

    sourceBills.forEach((b) => {
      if (b.is_cancelled || b.is_deleted || b.status === 'cancelled' || b.status === 'deleted') return;
      const dateObj = new Date(b.issued_at || b.created_at);
      if (isNaN(dateObj.getTime())) return;
      const yyyy = dateObj.getFullYear();
      const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dd = String(dateObj.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;

      const amt = Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0));
      const entry = map.get(key) || { bills: [], totalRupees: 0 };
      entry.bills.push(b);
      entry.totalRupees += amt;
      map.set(key, entry);
    });

    const result: DailyMetric[] = [];
    map.forEach((data, key) => {
      const parts = key.split('-');
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      const displayDate = d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

      const salonCounts: Record<string, { count: number; name: string }> = {};
      const uniqueSalons = new Set<string>();
      let paidCount = 0;
      let pendingCount = 0;

      data.bills.forEach((b) => {
        uniqueSalons.add(b.shop_id);
        const due = Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0));
        if (due > 0) pendingCount++;
        else paidCount++;

        const sId = b.shop_id;
        const sName = b.shop?.name || 'Shop';
        if (!salonCounts[b.shop_id]) {
          salonCounts[b.shop_id] = { count: 0, name: sName };
        }
        salonCounts[b.shop_id].count++;
      });

      let topSalonName = 'None';
      let topSalonId = '';
      let topSalonBills = 0;
      Object.entries(salonCounts).forEach(([id, sc]) => {
        if (sc.count > topSalonBills) {
          topSalonBills = sc.count;
          topSalonName = sc.name;
          topSalonId = id;
        }
      });

      result.push({
        rawDate: key,
        displayDate,
        billsCount: data.bills.length,
        totalAmountRupees: data.totalRupees,
        avgBillRupees: data.bills.length > 0 ? Math.round(data.totalRupees / data.bills.length) : 0,
        paidBillsCount: paidCount,
        pendingBillsCount: pendingCount,
        uniqueSalonsCount: uniqueSalons.size,
        topSalonName,
        topSalonId,
        topSalonBills,
        dayBills: data.bills,
      });
    });

    return result.sort((a, b) => b.rawDate.localeCompare(a.rawDate));
  }, [bills, selectedSalonFilter, paymentMethodFilter, paymentByBillId]);

  // Salon Contributions
  interface SalonContribution {
    id: string;
    name: string;
    city: string;
    billsCount: number;
    totalAmountRupees: number;
    avgBillRupees: number;
    percentShare: number;
  }

  const salonContributions = useMemo(() => {
    const map = new Map<string, { name: string; city: string; count: number; totalRupees: number }>();

    validScopedBills.forEach((b) => {
      const shop = b.shop || shops.find((s) => s.id === b.shop_id);
      const name = shop?.name || 'Unknown Shop';
      const city = shop?.city || 'Tamil Nadu';
      const amt = Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0));

      const entry = map.get(b.shop_id) || { name, city, count: 0, totalRupees: 0 };
      entry.count++;
      entry.totalRupees += amt;
      map.set(b.shop_id, entry);
    });

    const list: SalonContribution[] = [];
    map.forEach((data, id) => {
      list.push({
        id,
        name: data.name,
        city: data.city,
        billsCount: data.count,
        totalAmountRupees: data.totalRupees,
        avgBillRupees: data.count > 0 ? Math.round(data.totalRupees / data.count) : 0,
        percentShare: totalBilledRupees > 0 ? Math.round((data.totalRupees / totalBilledRupees) * 100) : 0,
      });
    });

    return list.sort((a, b) => b.totalAmountRupees - a.totalAmountRupees);
  }, [validScopedBills, shops, totalBilledRupees]);

  const sortedDailyBillingBreakdown = useMemo(
    () =>
      sortByAccessors(dailyBillingBreakdown, dailyMatrixSort, {
        date: (r) => r.rawDate,
        orders: (r) => r.billsCount,
        revenue: (r) => r.totalAmountRupees,
        avg: (r) => r.avgBillRupees,
        paid: (r) => r.paidBillsCount,
        top_merchant: (r) => r.topSalonName || '',
      }),
    [dailyBillingBreakdown, dailyMatrixSort]
  );

  const sortedScopedBills = useMemo(
    () =>
      sortByAccessors(scopedBills, billsLedgerSort, {
        invoice: (b) => b.invoice_number || b.bill_number || b.id,
        shop: (b) => (b.shop || shops.find((s) => s.id === b.shop_id))?.name || '',
        customer: (b) => b.customer?.name || b.customer_name || 'Walk-in Client',
        date: (b) => new Date(b.issued_at || b.created_at).getTime(),
        payment: (b) => (paymentByBillId.get(b.id)?.method || b.payment_mode || '').toUpperCase(),
        amount: (b) => Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        status: (b) => (b.is_cancelled || b.status === 'cancelled' ? 'cancelled' : Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0)) > 0 ? 'pending' : 'paid'),
      }),
    [scopedBills, billsLedgerSort, shops, paymentByBillId]
  );

  const paginatedBills = useMemo(() => {
    const startIndex = (billsPage - 1) * billsPageSize;
    return sortedScopedBills.slice(startIndex, startIndex + billsPageSize);
  }, [sortedScopedBills, billsPage, billsPageSize]);

  const totalBillPages = Math.ceil(sortedScopedBills.length / billsPageSize) || 1;

  const sortedSalonContributions = useMemo(
    () =>
      sortByAccessors(salonContributions, salonContribSort, {
        shop: (s) => s.name || '',
        location: (s) => s.city || '',
        orders: (s) => s.billsCount,
        revenue: (s) => s.totalAmountRupees,
        avg: (s) => s.avgBillRupees,
        share: (s) => s.percentShare,
      }),
    [salonContributions, salonContribSort]
  );

  const dailyChartData = useMemo(() => {
    return dailyBillingBreakdown
      .slice(0, 14)
      .reverse()
      .map((d) => ({
        date: d.displayDate.replace(/, 20\d\d/, ''),
        revenue: Math.round(d.totalAmountRupees),
        bills: d.billsCount,
      }));
  }, [dailyBillingBreakdown]);

  const monthlyRevenueTrend = useMemo(() => {
    const map = new Map<string, { month: string; invoiced: number; collected: number; txnCount: number }>();

    validScopedBills.forEach((b) => {
      const d = new Date(b.issued_at || b.created_at);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const entry = map.get(key) || { month: monthLabel, invoiced: 0, collected: 0, txnCount: 0 };
      entry.invoiced += Math.round(Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)));
      map.set(key, entry);
    });

    scopedPayments.forEach((p) => {
      const d = new Date(p.paid_at || p.created_at);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const entry = map.get(key) || { month: monthLabel, invoiced: 0, collected: 0, txnCount: 0 };
      entry.collected += Math.round(Number(p.amount ?? (p.amount_minor ? p.amount_minor / 100 : 0)));
      entry.txnCount += 1;
      map.set(key, entry);
    });

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, v]) => v);
  }, [validScopedBills, scopedPayments]);

  // Founder Dashboard: Platform SaaS Subscription Metrics & Real Tier Classification
  const { companySubMetrics, salonTierLedger } = useMemo(() => {
    let totalSubRevINR = 0;
    let proSubCount = 0;

    const ledger = shops.map((s) => {
      // Find real subscription from subscriptions table
      const sub = (subscriptions || []).find((subItem: any) => subItem.shop_id === s.id);
      // Real check: only active paid subscription (plan != free and amount > 0)
      const isPaidSub = Boolean(
        sub &&
        (sub.status === 'active' || sub.status === 'paid') &&
        (sub.plan || '').toLowerCase() !== 'free' &&
        (Number(sub.amount || 0) > 0 || Number(sub.amount_minor || 0) > 0)
      );

      let subAmtINR = 0;
      let planName = 'Free Plan (100 Quota)';
      let tier: 'Pro Plan' | 'Free Quota' = 'Free Quota';
      let tierBadge = 'bg-white text-black border border-black font-bold';

      if (isPaidSub) {
        const raw = typeof sub?.amount === 'number' && sub.amount > 0
          ? sub.amount
          : (typeof sub?.amount_minor === 'number' ? Math.round(sub.amount_minor / 100) : 0);
        subAmtINR = raw;
        totalSubRevINR += subAmtINR;
        proSubCount += 1;
        planName = sub?.plan_name || 'Pro Plan';
        tier = 'Pro Plan';
        tierBadge = 'bg-[#0A0A0A] text-white border-[#0A0A0A] font-bold';
      }

      const sBills = bills.filter(
        (b) => b.shop_id === s.id && !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
      );
      const lastPmt = sub?.created_at || sub?.subscription_start_at || s.created_at;

      return {
        shop: s,
        id: s.id,
        name: s.name,
        city: s.city || 'Tamil Nadu',
        tier,
        planName,
        tierBadge,
        subAmtINR,
        billedRupees: sBills.reduce((acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)), 0),
        collectedRupees: subAmtINR,
        txnCount: isPaidSub ? 1 : 0,
        billsCount: sBills.length,
        lastActive: lastPmt,
      };
    }).sort((a, b) => b.subAmtINR - a.subAmtINR);

    const freeQuotaCount = Math.max(0, shops.length - proSubCount);

    return {
      companySubMetrics: {
        totalRevenueRupees: totalSubRevINR,
        proSubCount,
        freeQuotaCount,
      },
      salonTierLedger: ledger,
    };
  }, [shops, subscriptions, bills]);

  // Average orders for shops on free quota towards the 100 limit
  const avgFreeQuotaBills = useMemo(() => {
    if (shops.length === 0) return 0;
    const nonDeletedBills = bills.filter((b) => b.status !== 'deleted');
    return Math.round(nonDeletedBills.length / shops.length);
  }, [bills, shops]);

  // Shops that have reached or are approaching 100 quota limit (>= 80 orders)
  const quotaAlertsCount = useMemo(() => {
    const counts: Record<string, number> = {};
    bills.forEach((b) => {
      if (b.status !== 'deleted') {
        counts[b.shop_id] = (counts[b.shop_id] || 0) + 1;
      }
    });
    return shops.filter((s) => (counts[s.id] || 0) >= 80).length;
  }, [bills, shops]);

  const deletionReasonsBreakdown = useMemo(() => {
    if (deletions.length === 0) return [];
    const map = new Map<string, number>();
    deletions.forEach((d) => {
      const reason = d.reason?.trim() || 'No reason provided';
      map.set(reason, (map.get(reason) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [deletions]);

  const handleResetFilters = () => {
    setSelectedSalonFilter('all');
    setSearchQuery('');
    setSegmentFilter('all');
    setExactDateInput('');
    setBillStatusFilter('all');
    setPaymentMethodFilter('all');
    setSelectedOption('all_time');
    setBillsPage(1);
  };

  const hasActiveFilters =
    selectedSalonFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    segmentFilter !== 'all' ||
    exactDateInput.trim() !== '' ||
    billStatusFilter !== 'all' ||
    paymentMethodFilter !== 'all' ||
    !!effectiveDateRange.startDate;

  const handleSelectDayDrilldown = (rawDate: string) => {
    setExactDateInput(rawDate);
    setActiveTab('all_bills');
    setBillsPage(1);
  };

  const openMatrixPopup = (
    row: DailyMetric,
    filterMode: 'all' | 'paid' | 'pending' = 'all',
    shopFilterId?: string,
    defaultTab: 'shops' | 'orders' = 'orders'
  ) => {
    const labelSuffix = shopFilterId
      ? row.topSalonName
      : filterMode === 'paid'
      ? 'Paid Orders'
      : filterMode === 'pending'
      ? 'Pending Orders'
      : 'All Orders';

    setMatrixPopup({
      rawDate: row.rawDate,
      displayDate: row.displayDate,
      title: `${row.displayDate} — ${labelSuffix}`,
      filterMode,
      bills: row.dayBills,
      shopFilterId,
    });
    setMatrixPopupSearch('');
    setMatrixPopupTab(defaultTab);
  };

  const matrixPopupData = useMemo(() => {
    if (!matrixPopup) return { filteredBills: [], groupedShops: [] };

    const scoped = matrixPopup.bills.filter((b) => {
      if (matrixPopup.shopFilterId && b.shop_id !== matrixPopup.shopFilterId) return false;
      const due = Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0));
      if (matrixPopup.filterMode === 'paid' && due > 0) return false;
      if (matrixPopup.filterMode === 'pending' && due <= 0) return false;

      if (matrixPopupSearch.trim()) {
        const q = matrixPopupSearch.toLowerCase();
        const shop = b.shop || shops.find((s) => s.id === b.shop_id);
        const owner = resolveShopOwnerName(shop, profiles, [], bills);
        const cust = b.customer?.name || b.customer_name || 'Walk-in Client';
        const custPhone = b.customer?.phone || b.customer_phone || '';
        const inv = b.invoice_number || b.bill_number || '';
        if (
          !(shop?.name || '').toLowerCase().includes(q) &&
          !owner.toLowerCase().includes(q) &&
          !cust.toLowerCase().includes(q) &&
          !custPhone.toLowerCase().includes(q) &&
          !inv.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    const shopGroupMap = new Map<
      string,
      {
        shopId: string;
        shop?: Shop;
        shopName: string;
        ownerName: string;
        phone: string;
        city: string;
        ordersCount: number;
        revenue: number;
        paidCount: number;
        pendingCount: number;
      }
    >();

    scoped.forEach((b) => {
      const shop = b.shop || shops.find((s) => s.id === b.shop_id);
      const amt = Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0));
      const due = Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0));
      const existing = shopGroupMap.get(b.shop_id) || {
        shopId: b.shop_id,
        shop,
        shopName: shop?.name || 'Registered Shop',
        ownerName: resolveShopOwnerName(shop, profiles, [], bills),
        phone: shop?.phone || '',
        city: shop?.city || 'Tamil Nadu',
        ordersCount: 0,
        revenue: 0,
        paidCount: 0,
        pendingCount: 0,
      };
      existing.ordersCount += 1;
      existing.revenue += amt;
      if (due > 0) existing.pendingCount += 1;
      else existing.paidCount += 1;
      shopGroupMap.set(b.shop_id, existing);
    });

    const groupedShops = Array.from(shopGroupMap.values()).sort((a, b) => b.ordersCount - a.ordersCount);
    return { filteredBills: scoped, groupedShops };
  }, [matrixPopup, matrixPopupSearch, shops, profiles, bills]);

  const sortedSalonTierLedger = useMemo(
    () =>
      sortByAccessors(salonTierLedger, tierLedgerSort, {
        shop: (item) => item.name || '',
        plan: (item) => item.planName || '',
        collected: (item) => item.subAmtINR || 0,
        invoiced: (item) => item.billedRupees || 0,
        txns: (item) => item.billsCount || 0,
        last_active: (item) => (item.lastActive ? new Date(item.lastActive).getTime() : 0),
      }),
    [salonTierLedger, tierLedgerSort]
  );

  const sortedPopupGroupedShops = useMemo(
    () =>
      sortByAccessors(matrixPopupData.groupedShops, popupShopsSort, {
        shop: (g) => g.shopName || '',
        owner: (g) => g.ownerName || '',
        city: (g) => g.city || g.phone || '',
        orders: (g) => g.ordersCount,
        paid: (g) => g.paidCount,
        revenue: (g) => g.revenue,
      }),
    [matrixPopupData.groupedShops, popupShopsSort]
  );

  const sortedPopupFilteredBills = useMemo(
    () =>
      sortByAccessors(matrixPopupData.filteredBills, popupBillsSort, {
        invoice: (b) => b.invoice_number || b.bill_number || b.id,
        shop: (b) => (b.shop || shops.find((s) => s.id === b.shop_id))?.name || '',
        customer: (b) => b.customer?.name || b.customer_name || 'Walk-in Client',
        time: (b) => new Date(b.issued_at || b.completed_at || b.created_at).getTime(),
        payment: (b) => (paymentByBillId.get(b.id)?.method || b.payment_mode || 'CASH').toUpperCase(),
        amount: (b) => Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        status: (b) => (Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0)) > 0 ? 'pending' : 'paid'),
      }),
    [matrixPopupData.filteredBills, popupBillsSort, shops, paymentByBillId]
  );

  // Dynamic Export payload based on active tab
  const exportConfig: { data: Record<string, any>[]; filename: string; label: string } = useMemo(() => {
    if (activeTab === 'daily_ledger') {
      return {
        data: dailyBillingBreakdown.map((d) => ({
          'Date': d.displayDate,
          'Raw Date': d.rawDate,
          'Total Sales (INR)': d.totalAmountRupees,
          'Orders Count': d.billsCount,
          'Avg Bill (INR)': d.avgBillRupees,
          'Paid Orders': d.paidBillsCount,
          'Pending Orders': d.pendingBillsCount,
          'Active Shops': d.uniqueSalonsCount,
          'Top Shop': d.topSalonName,
        })),
        filename: `counterpro_daily_ledger_${exactDateInput || selectedOption}`,
        label: 'Export Daily Ledger',
      };
    }
    if (activeTab === 'salon_breakdown') {
      return {
        data: salonContributions.map((s) => ({
          'Shop Name': s.name,
          'City': s.city,
          'Orders Count': s.billsCount,
          'Total Sales (INR)': s.totalAmountRupees,
          'Avg Ticket (INR)': s.avgBillRupees,
          'Revenue Share (%)': `${s.percentShare}%`,
        })),
        filename: `counterpro_shops_breakdown_${exactDateInput || selectedOption}`,
        label: 'Export Shops',
      };
    }
    if (activeTab === 'subscription_revenue') {
      return {
        data: salonTierLedger.map((s) => ({
          'Shop Name': s.name,
          'City': s.city,
          'Plan': s.planName,
          'Tier': s.tier,
          'Subscription Amount (INR)': s.subAmtINR,
          'Orders Completed': s.billsCount,
          'Total Billed (INR)': s.billedRupees,
          'Last Active Date': formatDateTime(s.lastActive),
        })),
        filename: `counterpro_subscriptions_${exactDateInput || selectedOption}`,
        label: 'Export Subscriptions',
      };
    }
    // Default (all_bills, overview)
    return {
      data: validScopedBills.map((b) => ({
        'Invoice Number': b.invoice_number || b.bill_number,
        'Shop': b.shop?.name || b.shop_id,
        'Customer': b.customer?.name || b.customer_name || 'Walk-in',
        'Customer Phone': b.customer?.phone || b.customer_phone || 'None',
        'Issued Date': formatDateTime(b.issued_at || b.created_at),
        'Subtotal (INR)': Number(b.subtotal ?? (b.subtotal_minor ? b.subtotal_minor / 100 : 0)),
        'Total (INR)': Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        'Payment Mode': b.payment_mode || 'CASH',
        'Status': b.status,
      })),
      filename: `counterpro_orders_report_${exactDateInput || selectedOption}`,
      label: 'Export Orders',
    };
  }, [activeTab, dailyBillingBreakdown, salonContributions, salonTierLedger, scopedBills, exactDateInput, selectedOption]);

  return (
    <div className="space-y-4">
      {/* Header bar: Title, exact date chip, All Time selector, Refresh icon, Export */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-neutral-900">Founder Dashboard</h1>
          {exactDateInput && (
            <button
              type="button"
              onClick={() => {
                setExactDateInput('');
                setBillsPage(1);
              }}
              title="Clear date"
              className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F4F4F5] text-black border border-[#0A0A0A]/30 hover:bg-[#0A0A0A]/20 cursor-pointer"
            >
              {effectiveDateRange.label} ✕
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* All Time Date Filter Icon & Selector */}
          <div className="relative inline-flex items-center">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0A0A0A]/25 bg-white text-black text-xs font-bold shadow-2xs hover:bg-[#F4F4F5] transition-colors">
              <Calendar className="w-3.5 h-3.5 text-[#0A0A0A]" />
              <select
                value={selectedOption}
                onChange={(e) => {
                  setSelectedOption(e.target.value as any);
                  setExactDateInput('');
                  setBillsPage(1);
                }}
                className="bg-transparent text-xs font-bold text-black outline-none cursor-pointer"
              >
                <option value="all_time">All Time</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="this_week">This Week</option>
                <option value="this_month">This Month</option>
                <option value="last_month">Last Month</option>
              </select>
            </div>
          </div>

          {/* Refresh Icon Button */}
          <button
            onClick={() => {
              if (onRefresh) onRefresh();
            }}
            disabled={loading}
            title="Refresh Data"
            className="p-2 rounded-lg border border-[#0A0A0A]/25 bg-white text-black hover:bg-[#F4F4F5] transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
          >
            <RotateCcw className={`w-3.5 h-3.5 text-[#0A0A0A] ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* Export Button */}
          <ExportButton
            data={exportConfig.data}
            filename={exportConfig.filename}
            label={exportConfig.label}
          />
        </div>
      </div>

      {/* Summary: Platform SaaS Subscription & Sales Metrics (Founder Dashboard) - Exactly 6 cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-neutral-200/80 divide-x divide-y lg:divide-y-0 divide-neutral-100 bg-white rounded-lg shadow-2xs overflow-hidden">
        <Metric
          label="Total Revenue"
          value={formatCurrency(totalBilledRupees)}
          sub={`${validScopedBills.length} valid orders`}
          onClick={() => setActiveTab('all_bills')}
        />
        <Metric
          label="Subscription Revenue"
          value={formatCurrency(companySubMetrics.totalRevenueRupees)}
          sub="Company SaaS Revenue"
          onClick={() => setActiveTab('subscription_revenue')}
        />
        <Metric
          label="Free Quota Shops (100)"
          value={formatNumber(companySubMetrics.freeQuotaCount)}
          sub={`Avg ${avgFreeQuotaBills} / 100 orders`}
          onClick={() => onNavigate('salons_360')}
        />
        <Metric
          label="Free Quota Alerts"
          value={formatNumber(quotaAlertsCount)}
          sub=">= 80 of 100 quota"
          onClick={() => onNavigate('salons_360')}
        />
        <Metric
          label="Total Shops"
          value={formatNumber(shops.length)}
          sub={`${shops.filter((s) => s.is_active).length} active shops`}
          onClick={() => onNavigate('salons_360')}
        />
        <Metric
          label="Total Staff Accounts"
          value={formatNumber(staff.length)}
          sub={`${staff.filter((s) => s.invitation_status === 'active' || s.is_active).length} active staff`}
          onClick={() => onNavigate('staff_access')}
        />
      </div>

      {/* Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-3 text-xs">
          <div className="text-neutral-500">
            <span className="font-medium text-neutral-800">{effectiveDateRange.label}</span>
            <span className="mx-1.5 text-neutral-300">|</span>
            {validScopedBills.length} orders · <span className="font-mono tabular-nums">{formatCurrency(totalBilledRupees)}</span>
            {hasActiveFilters && (
              <button
                onClick={handleResetFilters}
                className="ml-2.5 text-neutral-600 hover:text-neutral-900 underline cursor-pointer"
                title="Reset all active filters"
              >
                Reset
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="h-7 px-2.5 rounded-md border border-neutral-200 text-neutral-600 font-medium hover:bg-neutral-50 hover:text-neutral-900 cursor-pointer text-xs"
          >
            {showFilters ? 'Hide filters' : 'Filters'}
          </button>
        </div>

        {showFilters && (
          <div className="space-y-3 border border-neutral-200/80 rounded-lg bg-neutral-50/50 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500">Shop</label>
                <select
                  value={selectedSalonFilter}
                  onChange={(e) => {
                    setSelectedSalonFilter(e.target.value);
                    setBillsPage(1);
                  }}
                  className="w-full text-xs font-medium h-8 px-2.5 rounded-md border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-400 cursor-pointer shadow-2xs"
                >
                  <option value="all">All Shops ({shops.length})</option>
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} • {s.city || 'Tamil Nadu'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-neutral-500">Date</label>
                  {exactDateInput && (
                    <button
                      onClick={() => setExactDateInput('')}
                      className="text-[10px] text-neutral-400 hover:text-neutral-700 cursor-pointer underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={exactDateInput}
                  onChange={(e) => {
                    setExactDateInput(e.target.value);
                    setBillsPage(1);
                  }}
                  className="w-full text-xs font-medium h-8 px-2.5 rounded-md border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-400 cursor-pointer shadow-2xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500">Payment</label>
                <select
                  value={paymentMethodFilter}
                  onChange={(e) => {
                    setPaymentMethodFilter(e.target.value);
                    setBillsPage(1);
                  }}
                  className="w-full text-xs font-medium h-8 px-2.5 rounded-md border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-400 cursor-pointer shadow-2xs"
                >
                  <option value="all">All Methods</option>
                  <option value="CASH">CASH</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">CARD</option>
                  {availablePaymentMethods.filter((m) => !['CASH', 'UPI', 'CARD'].includes(m)).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500">Status</label>
                <select
                  value={billStatusFilter}
                  onChange={(e) => {
                    setBillStatusFilter(e.target.value);
                    setBillsPage(1);
                  }}
                  className="w-full text-xs font-medium h-8 px-2.5 rounded-md border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-400 cursor-pointer shadow-2xs"
                >
                  <option value="all">All</option>
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 pt-2 border-t border-neutral-200/60">
              <div className="relative flex-1 max-w-md">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Search invoice, shop, customer, phone"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setBillsPage(1);
                  }}
                  className="w-full pl-8 pr-2.5 h-8 text-xs rounded-md border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-400 shadow-2xs"
                />
              </div>

              <div className="inline-flex rounded-md border border-neutral-200 bg-white p-0.5 text-xs shadow-2xs">
                {(
                  [
                    ['all', 'All'],
                    ['with_staff', 'With Staff'],
                    ['with_appts', 'With Active Orders'],
                    ['deduplicated', 'Unique'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setSegmentFilter(id)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      segmentFilter === id
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5 Tabs matching Counter365 brand palette */}
      <div className="flex items-center gap-5 border-b border-neutral-200 overflow-x-auto">
        {[
          { id: 'daily_ledger', label: `Daily (${dailyBillingBreakdown.length})` },
          { id: 'all_bills', label: `Orders (${scopedBills.length})` },
          { id: 'salon_breakdown', label: `Shops (${salonContributions.length})` },
          { id: 'overview', label: 'Charts' },
          { id: 'subscription_revenue', label: 'Subscription Rev' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-0.5 pb-2.5 -mb-px border-b-2 text-xs transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'border-[#0A0A0A] text-[#262626] font-bold'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900 font-medium'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VISUAL OVERVIEW & CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">Daily Sales</h3>
                </div>
                <span className="text-xs font-mono font-bold text-neutral-800">
                  {dailyChartData.length} days
                </span>
              </div>

              <div className="h-64 w-full">
                {dailyChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#E5E5E5" />
                      <XAxis dataKey="date" stroke="#A3A3A3" fontSize={11} tickLine={false} />
                      <YAxis stroke="#A3A3A3" fontSize={11} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#E5E5E5',
                          borderRadius: '8px',
                          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.08)',
                          fontSize: '12px',
                          color: '#0A0A0A',
                        }}
                      />
                      <Bar dataKey="revenue" fill="#171717" radius={[3, 3, 0, 0]} name="Sales (₹)" maxBarSize={28} />
                      <Bar dataKey="bills" fill="#F4F4F5" stroke="#0A0A0A" radius={[3, 3, 0, 0]} name="Orders Count" maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full text-xs text-neutral-400">
                    No sales for the current filters.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">Account Deletions</h3>
                </div>
                <span className="text-xs font-mono font-medium text-neutral-600">
                  {deletions.length} requests
                </span>
              </div>

              {deletionReasonsBreakdown.length > 0 ? (
                <div className="space-y-4">
                  <div className="h-44 w-full flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={deletionReasonsBreakdown}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={70}
                          paddingAngle={3}
                        >
                          {deletionReasonsBreakdown.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={CHART_PALETTE[index % CHART_PALETTE.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            borderColor: '#E5E5E5',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.08)',
                            fontSize: '11px',
                            color: '#0A0A0A',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="pt-2 border-t border-neutral-100 text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Total Requests</span>
                      <span className="font-semibold text-neutral-900">{deletions.length}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-48 text-xs text-neutral-400">
                  No account deletion requests.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DAILY SALES MATRIX */}
      {activeTab === 'daily_ledger' && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Daily Order Matrix</h3>
            </div>
            <div className="text-xs text-neutral-500 font-medium">
              {dailyBillingBreakdown.length} active dates
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-neutral-200/80">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50/60 text-neutral-500 font-medium text-[11.5px] border-b border-neutral-200/80">
                <tr>
                  <SortableTh label="Date" sortKey="date" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5 font-medium" />
                  <SortableTh label="Orders" sortKey="orders" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5 font-medium" />
                  <SortableTh label="Revenue" sortKey="revenue" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5 font-medium" />
                  <SortableTh label="Avg Order" sortKey="avg" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5 font-medium" />
                  <SortableTh label="Paid / Pending" sortKey="paid" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5 font-medium" />
                  <SortableTh label="Top Merchant" sortKey="top_merchant" sort={dailyMatrixSort} onSort={(k, d) => setDailyMatrixSort((prev) => nextSortState(prev, k, d))} className="px-4 py-2.5 font-medium" />
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {sortedDailyBillingBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-neutral-400">
                      No orders match the current filters.
                    </td>
                  </tr>
                ) : (
                  sortedDailyBillingBreakdown.map((row) => (
                    <tr
                      key={row.rawDate}
                      className="hover:bg-neutral-50/70 transition-colors cursor-pointer"
                      onClick={() => openMatrixPopup(row, 'all')}
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all');
                          }}
                          className="text-left group cursor-pointer"
                          title="Click to see who ordered on this date"
                        >
                          <div className="font-medium text-neutral-900 group-hover:text-[#0A0A0A] underline decoration-[#0A0A0A]/35 underline-offset-2">
                            {row.displayDate}
                          </div>
                          <span className="text-[10px] text-neutral-400 font-mono">{row.rawDate}</span>
                        </button>
                      </td>

                      <td className="px-4 py-2.5 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all');
                          }}
                          className="px-2.5 py-1 rounded-md font-bold text-neutral-900 hover:text-[#0A0A0A] hover:bg-[#F4F4F5] underline decoration-[#0A0A0A]/40 underline-offset-4 transition-colors cursor-pointer"
                          title={`Click to view all ${row.billsCount} order(s) and who placed them`}
                        >
                          {row.billsCount}
                        </button>
                      </td>

                      <td className="px-4 py-2.5 font-medium text-neutral-900 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all', undefined, 'shops');
                          }}
                          className="font-semibold text-neutral-900 hover:text-[#0A0A0A] hover:underline cursor-pointer"
                          title="Click to see shop breakdown"
                        >
                          {formatCurrency(row.totalAmountRupees)}
                        </button>
                      </td>

                      <td className="px-4 py-2.5 text-neutral-600 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all');
                          }}
                          className="hover:text-[#0A0A0A] hover:underline cursor-pointer"
                        >
                          {formatCurrency(row.avgBillRupees)}
                        </button>
                      </td>

                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 text-xs text-neutral-600">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openMatrixPopup(row, 'paid');
                            }}
                            className="text-neutral-950 font-semibold hover:underline cursor-pointer"
                            title="Click to see paid orders"
                          >
                            {row.paidBillsCount} paid
                          </button>
                          <span className="text-neutral-300">•</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openMatrixPopup(row, 'pending');
                            }}
                            className={`font-medium hover:underline cursor-pointer ${
                              row.pendingBillsCount > 0 ? 'text-neutral-950 font-semibold' : ''
                            }`}
                            title="Click to see pending orders"
                          >
                            {row.pendingBillsCount} pending
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all', row.topSalonId || undefined);
                          }}
                          className="text-left group cursor-pointer"
                          title="Click to inspect this merchant's orders"
                        >
                          <div className="font-medium text-neutral-800 group-hover:text-[#0A0A0A] flex items-center gap-1.5">
                            <span>{row.topSalonName}</span>
                            {row.topSalonId && (
                              <SubscriptionStatusIcon
                                state={getShopSubscriptionState(row.topSalonId, subscriptions, shops.find((s) => s.id === row.topSalonId), payments)}
                                size="xs"
                              />
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-400 font-mono tabular-nums">
                            {row.topSalonBills} orders
                          </span>
                        </button>
                      </td>

                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMatrixPopup(row, 'all');
                          }}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
                        >
                          View List
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE ORDERS & INVOICES LEDGER */}
      {activeTab === 'all_bills' && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Orders &amp; Invoices</h3>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500">Rows:</span>
              <select
                value={billsPageSize}
                onChange={(e) => {
                  setBillsPageSize(Number(e.target.value));
                  setBillsPage(1);
                }}
                className="text-xs font-medium px-2 py-1 rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-800 focus:outline-none cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 font-semibold uppercase tracking-wider text-[11px] border-b border-neutral-200">
                <tr>
                  <SortableTh label="Invoice" sortKey="invoice" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} className="px-4 py-3" />
                  <SortableTh label="Shop" sortKey="shop" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} className="px-4 py-3" />
                  <SortableTh label="Customer" sortKey="customer" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} className="px-4 py-3" />
                  <SortableTh label="Date" sortKey="date" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Payment" sortKey="payment" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} className="px-4 py-3" />
                  <SortableTh label="Amount" sortKey="amount" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={billsLedgerSort} onSort={(k, d) => { setBillsLedgerSort((prev) => nextSortState(prev, k, d)); setBillsPage(1); }} className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {paginatedBills.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-neutral-400">
                      No orders match the current filters.
                    </td>
                  </tr>
                ) : (
                  paginatedBills.map((b) => {
                    const shop = b.shop || shops.find((s) => s.id === b.shop_id);
                    const payment = paymentByBillId.get(b.id);
                    return (
                      <tr key={b.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="px-4 py-3.5">
                          <span className="font-mono font-bold text-neutral-900 block">{b.invoice_number || b.bill_number}</span>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-neutral-900">{shop?.name || 'Shop'}</span>
                            <SubscriptionStatusIcon
                              state={getShopSubscriptionState(b.shop_id, subscriptions, shop, payments)}
                              size="xs"
                            />
                          </div>
                          <span className="text-[11px] text-neutral-500">{shop?.city || 'Tamil Nadu'}</span>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="font-medium text-neutral-900 block">{b.customer?.name || b.customer_name || 'Walk-in Client'}</span>
                          <span className="text-[11px] font-mono text-neutral-500">{b.customer?.phone || b.customer_phone || 'None'}</span>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="text-neutral-900 block">{formatDate(b.issued_at || b.created_at)}</span>
                          <span className="text-[10px] text-neutral-400 font-mono">
                            {new Date(b.issued_at || b.created_at).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-neutral-100 text-neutral-900 border border-neutral-300">
                            {payment?.method ? payment.method.toUpperCase() : (b.payment_mode ? b.payment_mode.toUpperCase() : 'CASH')}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="font-mono font-bold text-neutral-900 text-sm">
                            {formatCurrency(Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)))}
                          </span>
                          {b.tax_minor && b.tax_minor > 0 ? (
                            <span className="text-[10px] text-neutral-500 block">
                              Tax: {formatCurrency(b.tax_minor / 100)}
                            </span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5">
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalBillPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-neutral-200 text-xs">
              <span className="text-neutral-500">
                Showing {(billsPage - 1) * billsPageSize + 1} to{' '}
                {Math.min(billsPage * billsPageSize, scopedBills.length)} of {scopedBills.length} orders
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={billsPage === 1}
                  onClick={() => setBillsPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  Previous
                </button>
                <span className="font-mono font-bold text-neutral-900 px-2">
                  Page {billsPage} of {totalBillPages}
                </span>
                <button
                  disabled={billsPage === totalBillPages}
                  onClick={() => setBillsPage((p) => Math.min(totalBillPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SHOP SALES CONTRIBUTION */}
      {activeTab === 'salon_breakdown' && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Shops by Revenue</h3>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <SubscriptionBadgeLegend />
              <div className="text-xs font-mono text-neutral-600 font-semibold">
                {salonContributions.length} merchants
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50/80 text-neutral-500 font-semibold uppercase tracking-wider text-[10.5px] border-b border-neutral-200">
                <tr>
                  <SortableTh label="Shop" sortKey="shop" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} className="px-4 py-2.5" />
                  <SortableTh label="Location" sortKey="location" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} className="px-4 py-2.5" />
                  <SortableTh label="Orders" sortKey="orders" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                  <SortableTh label="Revenue" sortKey="revenue" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                  <SortableTh label="Avg Order" sortKey="avg" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                  <SortableTh label="Share" sortKey="share" sort={salonContribSort} onSort={(k, d) => setSalonContribSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {sortedSalonContributions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-neutral-400">
                      No shops match the current filters.
                    </td>
                  </tr>
                ) : (
                  sortedSalonContributions.map((sc, idx) => (
                    <tr key={sc.id} className="hover:bg-neutral-50/80 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-neutral-400 font-medium w-4">{idx + 1}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-neutral-900">{sc.name}</span>
                            <SubscriptionStatusIcon
                              state={getShopSubscriptionState(sc.id, subscriptions, shops.find((s) => s.id === sc.id), payments)}
                              size="xs"
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-neutral-600">{sc.city}</td>

                      <td className="px-4 py-2.5 font-medium text-neutral-800">
                        {sc.billsCount}
                      </td>

                      <td className="px-4 py-2.5 font-semibold text-neutral-900 tabular-nums">
                        {formatCurrency(sc.totalAmountRupees)}
                      </td>

                      <td className="px-4 py-2.5 text-neutral-600 tabular-nums">
                        {formatCurrency(sc.avgBillRupees)}
                      </td>

                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                            <div
                              className="h-full bg-[#0A0A0A] rounded-full"
                              style={{ width: `${Math.min(100, sc.percentShare)}%` }}
                            />
                          </div>
                          <span className="font-medium text-neutral-700 text-[11px] tabular-nums">
                            {sc.percentShare}%
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => {
                            setSelectedSalonFilter(sc.id);
                            setActiveTab('all_bills');
                            setBillsPage(1);
                          }}
                          className="px-2.5 py-1 rounded-md border border-neutral-200 text-[#0A0A0A] text-xs font-semibold hover:border-[#0A0A0A] hover:bg-[#0A0A0A]/10 transition-colors cursor-pointer"
                        >
                          View Orders
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: 100 QUOTA & PRO UPGRADE TRACKER */}
      {activeTab === 'subscription_revenue' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <KPICard
              title="Subscription Revenue"
              value={formatCurrency(companySubMetrics.totalRevenueRupees)}
              subtitle="Our collected SaaS revenue"
            />
            <KPICard
              title="Pro Subscriptions"
              value={formatNumber(companySubMetrics.proSubCount)}
              subtitle="Active Pro shops"
            />
            <KPICard
              title="Free Quota Shops"
              value={formatNumber(companySubMetrics.freeQuotaCount)}
              subtitle="100 sales free tier"
            />
            <KPICard
              title="Pending Sub Dues"
              value="₹0"
              subtitle="All subscriptions prepaid"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">Monthly Revenue</h3>
                </div>
                <div className="flex items-center gap-3 text-xs font-medium">
                  <div className="flex items-center gap-1.5 text-neutral-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0A0A0A] inline-block" />
                    <span>Collected INR</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-neutral-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#262626] inline-block" />
                    <span>Invoiced INR</span>
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                {monthlyRevenueTrend.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={monthlyRevenueTrend} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#E5E5E5" />
                      <XAxis dataKey="month" stroke="#A3A3A3" fontSize={11} tickLine={false} />
                      <YAxis
                        stroke="#A3A3A3"
                        fontSize={11}
                        tickLine={false}
                        tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#E5E5E5',
                          borderRadius: '8px',
                          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.08)',
                          fontSize: '11px',
                          color: '#0A0A0A',
                        }}
                        formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Amount']}
                      />
                      <Area
                        type="monotone"
                        dataKey="collected"
                        name="Collected Revenue"
                        stroke="#0A0A0A"
                        strokeWidth={2}
                        fill="#0A0A0A"
                        fillOpacity={0.15}
                      />
                      <Area
                        type="monotone"
                        dataKey="invoiced"
                        name="Invoiced Total"
                        stroke="#262626"
                        strokeWidth={1.75}
                        strokeDasharray="4 4"
                        fill="#262626"
                        fillOpacity={0.06}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-neutral-400">
                    No revenue in the selected period.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 shadow-xs">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Subscription Plans</h3>
              </div>

              <div className="space-y-2.5 pt-1">
                {[
                  {
                    name: 'Pro Plan (3 Months)',
                    desc: 'Paid SaaS subscription (₹2,999 / 3 months)',
                    count: companySubMetrics.proSubCount,
                    badge: 'bg-[#0A0A0A] text-white border-[#0A0A0A]',
                  },
                  {
                    name: 'Free Plan (100 Sales Quota)',
                    desc: 'Onboarding tier with 100 free sales limit',
                    count: companySubMetrics.freeQuotaCount,
                    badge: 'bg-[#0A0A0A]/10 text-[#0A0A0A] border-[#0A0A0A]/20',
                  },
                ].map((tier, idx) => (
                  <div key={idx} className="p-3 rounded-lg border border-neutral-200 bg-neutral-50/50 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-neutral-900">{tier.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${tier.badge}`}>
                        {tier.count} Shops
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500">{tier.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200 p-5 overflow-hidden space-y-3 shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Shop Subscriptions ({salonTierLedger.length})</h3>
              </div>

              <ExportButton
                data={salonTierLedger.map((s) => ({
                  name: s.name,
                  city: s.city,
                  'Subscription Plan': s.planName,
                  'Our Collected Rev (INR)': s.subAmtINR,
                  'Invoiced (INR)': Number((s.billedRupees || 0).toFixed(2)),
                  billsCount: s.billsCount,
                  lastActive: formatDateTime(s.lastActive),
                }))}
                filename="counterpro_subscription_revenue_report"
                label="Export CSV"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-neutral-50/80 text-neutral-500 font-semibold uppercase tracking-wider text-[10.5px] border-b border-neutral-200">
                  <tr>
                    <SortableTh label="Shop" sortKey="shop" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} className="px-4 py-2.5" />
                    <SortableTh label="Subscription Plan" sortKey="plan" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} className="px-4 py-2.5" />
                    <SortableTh label="Our Collected Rev" sortKey="collected" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                    <SortableTh label="Invoiced (Orders)" sortKey="invoiced" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                    <SortableTh label="Transactions" sortKey="txns" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                    <SortableTh label="Last Active" sortKey="last_active" sort={tierLedgerSort} onSort={(k, d) => setTierLedgerSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-2.5" />
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-sans">
                  {sortedSalonTierLedger.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50/80 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-neutral-900 flex items-center gap-1.5">
                          <span>{item.name}</span>
                          <SubscriptionStatusIcon
                            state={getShopSubscriptionState(item.id, subscriptions, item.shop, payments)}
                            size="xs"
                          />
                        </div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-neutral-400" />
                          <span>{item.city}</span>
                        </div>
                      </td>

                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${item.tierBadge}`}>
                          {item.tier}
                        </span>
                      </td>

                      <td className="px-4 py-2.5 font-semibold text-neutral-900 tabular-nums">
                        {formatCurrency(item.collectedRupees)}
                      </td>

                      <td className="px-4 py-2.5 text-neutral-600 tabular-nums">
                        {formatCurrency(item.billedRupees)}
                      </td>

                      <td className="px-4 py-2.5 text-neutral-600">
                        {item.txnCount}
                      </td>

                      <td className="px-4 py-2.5 text-neutral-500">
                        {formatDateTime(item.lastActive)}
                      </td>

                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => {
                            setSelectedSalonFilter(item.id);
                            setActiveTab('all_bills');
                            setBillsPage(1);
                          }}
                          className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
                        >
                          View Orders
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Daily Order Matrix Drilldown Popup ("Who placed these orders?") */}
      {matrixPopup && (
        <div
          onClick={() => setMatrixPopup(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-5xl w-full max-h-[88vh] shadow-2xl border border-neutral-200 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#FAFAFA] border-b border-neutral-200 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#0A0A0A]">
                  Daily Order Matrix Drilldown
                </span>
                <h3 className="text-base font-bold text-neutral-900 m-0">
                  {matrixPopup.title} ({matrixPopupData.filteredBills.length} orders · {matrixPopupData.groupedShops.length} shops)
                </h3>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={matrixPopupSearch}
                    onChange={(e) => setMatrixPopupSearch(e.target.value)}
                    placeholder="Search shop, owner, customer..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white text-neutral-900 focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMatrixPopup(null)}
                  className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200 transition-colors cursor-pointer"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Mode Switch & Filter Bar */}
            <div className="px-6 py-2.5 bg-white border-b border-neutral-100 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMatrixPopupTab('orders')}
                  className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                    matrixPopupTab === 'orders'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  Orders &amp; Customers ({matrixPopupData.filteredBills.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixPopupTab('shops')}
                  className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                    matrixPopupTab === 'shops'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  By Shop / Owner ({matrixPopupData.groupedShops.length})
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {(['all', 'paid', 'pending'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      setMatrixPopup((prev) => (prev ? { ...prev, filterMode: mode, shopFilterId: undefined } : prev))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer border ${
                      matrixPopup.filterMode === mode && !matrixPopup.shopFilterId
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Body */}
            <div className="overflow-auto flex-1">
              {matrixPopupTab === 'shops' ? (
                matrixPopupData.groupedShops.length === 0 ? (
                  <div className="py-12 text-center text-xs text-neutral-400">No shops match the filter.</div>
                ) : (
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10.5px] font-bold uppercase tracking-wider text-neutral-600 font-mono z-10">
                      <tr>
                        <SortableTh label="Shop" sortKey="shop" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                        <SortableTh label="Owner" sortKey="owner" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                        <SortableTh label="City & Phone" sortKey="city" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-4" />
                        <SortableTh label="Orders" sortKey="orders" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="center" className="py-2.5 px-4" />
                        <SortableTh label="Paid / Pending" sortKey="paid" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="center" className="py-2.5 px-4" />
                        <SortableTh label="Revenue" sortKey="revenue" sort={popupShopsSort} onSort={(k, d) => setPopupShopsSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="py-2.5 px-4" />
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {sortedPopupGroupedShops.map((gs) => (
                        <tr key={gs.shopId} className="hover:bg-neutral-50/70 transition-colors">
                          <td className="py-3 px-4 font-bold text-neutral-900">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{gs.shopName}</span>
                              {gs.shop && (
                                <SubscriptionStatusIcon
                                  state={getShopSubscriptionState(gs.shopId, subscriptions, gs.shop, payments)}
                                  size="xs"
                                />
                              )}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-medium text-neutral-800">{gs.ownerName}</td>
                          <td className="py-3 px-4 text-neutral-600 font-mono text-[11px]">
                            <div>{gs.city}</div>
                            {gs.phone && (
                              <div className="text-neutral-400 inline-flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                <span>+91 {gs.phone}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-neutral-900">
                            {gs.ordersCount}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-[11px]">
                            <span className="text-neutral-950 font-bold">{gs.paidCount} paid</span>
                            <span className="text-neutral-300 mx-1">/</span>
                            <span className="text-neutral-950">{gs.pendingCount} pending</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-neutral-900">
                            {formatCurrency(gs.revenue)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setMatrixPopup((prev) =>
                                    prev ? { ...prev, shopFilterId: gs.shopId } : prev
                                  );
                                  setMatrixPopupTab('orders');
                                }}
                                className="px-2 py-1 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-semibold cursor-pointer"
                              >
                                Orders
                              </button>
                              {gs.shop && onSelectSalon && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMatrixPopup(null);
                                    onSelectSalon(gs.shop!);
                                  }}
                                  className="px-2.5 py-1 rounded bg-[#0A0A0A] hover:bg-[#262626] text-white font-semibold cursor-pointer"
                                >
                                  Inspect
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : matrixPopupData.filteredBills.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-400">No orders match the filter.</div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10.5px] font-bold uppercase tracking-wider text-neutral-600 font-mono z-10">
                    <tr>
                      <SortableTh label="Invoice #" sortKey="invoice" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-3.5" />
                      <SortableTh label="Shop & Owner" sortKey="shop" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-3.5" />
                      <SortableTh label="Customer" sortKey="customer" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-3.5" />
                      <SortableTh label="Time" sortKey="time" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-2.5 px-3.5" />
                      <SortableTh label="Payment" sortKey="payment" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} className="py-2.5 px-3.5" />
                      <SortableTh label="Amount" sortKey="amount" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="py-2.5 px-3.5" />
                      <SortableTh label="Status" sortKey="status" sort={popupBillsSort} onSort={(k, d) => setPopupBillsSort((prev) => nextSortState(prev, k, d))} align="center" className="py-2.5 px-3.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {sortedPopupFilteredBills.map((b) => {
                      const shop = b.shop || shops.find((s) => s.id === b.shop_id);
                      const ownerName = resolveShopOwnerName(shop, profiles, [], bills);
                      const amt = Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0));
                      const due = Number(b.pending_amount ?? (b.due_amount_minor ? b.due_amount_minor / 100 : 0));
                      const linkedPayment = paymentByBillId.get(b.id);
                      const mode = (linkedPayment?.method || b.payment_mode || 'CASH').toUpperCase();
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
                                if (shop && onSelectSalon) {
                                  setMatrixPopup(null);
                                  onSelectSalon(shop);
                                }
                              }}
                              className="text-left font-semibold text-neutral-900 hover:text-[#0A0A0A] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>{shop?.name || 'Registered Shop'}</span>
                              {shop && (
                                <SubscriptionStatusIcon
                                  state={getShopSubscriptionState(shop.id, subscriptions, shop, payments)}
                                  size="xs"
                                />
                              )}
                            </button>
                            <div className="text-[10.5px] text-neutral-500">
                              Owner: {ownerName} • {shop?.city || 'Tamil Nadu'}
                            </div>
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
                            {ts
                              ? new Date(ts).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true,
                                })
                              : '—'}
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
                            {formatCurrency(amt)}
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                due > 0
                                  ? 'bg-neutral-100 text-neutral-950 border-neutral-200'
                                  : 'bg-neutral-100 text-neutral-950 border-neutral-200'
                              }`}
                            >
                              {due > 0 ? 'Pending' : 'Paid'}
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
              <button
                type="button"
                onClick={() => {
                  const date = matrixPopup.rawDate;
                  setMatrixPopup(null);
                  handleSelectDayDrilldown(date);
                }}
                className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
              >
                Open in Orders &amp; Invoices Tab &rarr;
              </button>
              <button
                type="button"
                onClick={() => setMatrixPopup(null)}
                className="px-4 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer bar */}
      <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
        <div className="flex items-center gap-2">
          <span>CounterPro Admin Console</span>
        </div>
        <div className="flex items-center gap-3">
          {onOpenPrivacyPolicy && (
            <button
              onClick={onOpenPrivacyPolicy}
              className="p-1.5 rounded-lg text-neutral-600 hover:text-black hover:bg-neutral-100 transition-colors cursor-pointer"
              title="Privacy Policy"
            >
              <Shield className="w-4 h-4" />
            </button>
          )}
          {onOpenDeleteAccount && (
            <button
              onClick={onOpenDeleteAccount}
              className="p-1.5 rounded-lg text-neutral-600 hover:text-black hover:bg-neutral-100 transition-colors cursor-pointer"
              title="Account Deletion Info"
            >
              <UserX className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
