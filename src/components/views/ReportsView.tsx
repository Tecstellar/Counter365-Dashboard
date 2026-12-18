import React, { useState, useMemo } from 'react';
import {
  FileBarChart,
  Store,
  Users,
  UserX,
  Calendar,
  CreditCard,
  Download,
  Building2,
  MapPin,
  Filter,
  X,
  Sparkles,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { ExportButton } from '../common/ExportButton';
import { UnavailableBanner } from '../common/UnavailableBanner';
import { useDateFilter } from '../../context/DateFilterContext';
import { filterByDateRange, formatDateTime, formatDate } from '../../utils/dateUtils';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { Shop, Profile, Bill, Appointment, AccountDeletion } from '../../types/database';
import { getShopSubscriptionState } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface ReportsViewProps {
  shops: Shop[];
  profiles: Profile[];
  bills: Bill[];
  appointments: Appointment[];
  deletions: AccountDeletion[];
  subscriptions?: any[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  shops,
  profiles,
  bills,
  appointments,
  deletions,
  subscriptions = [],
}) => {
  const { dateRange } = useDateFilter();
  const [reportType, setReportType] = useState<'shops' | 'financial' | 'appointments' | 'deletions' | 'unavailable'>('shops');

  // Multi-Attribute Filter States for Reports
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [exactDate, setExactDate] = useState<string>('');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'yesterday' | '7d' | '30d'>('all');
  const [shopSort, setShopSort] = useState<TableSortState>({ key: 'bills', dir: 'desc' });
  const [billingSort, setBillingSort] = useState<TableSortState>({ key: 'issued', dir: 'desc' });
  const [apptSort, setApptSort] = useState<TableSortState>({ key: 'starts', dir: 'desc' });
  const [delSort, setDelSort] = useState<TableSortState>({ key: 'deleted', dir: 'desc' });

  // Shop Map
  const shopMap = useMemo(() => {
    const map = new Map<string, Shop>();
    shops.forEach((s) => {
      map.set(s.id, s);
      if (s.duplicate_ids) {
        s.duplicate_ids.forEach((dupId) => map.set(dupId, s));
      }
    });
    return map;
  }, [shops]);

  // Unique deduplicated shops
  const deduplicatedShops = useMemo(() => {
    const seen = new Set<string>();
    return shops
      .filter((s) => {
        const norm = s.name.trim().toLowerCase();
        if (seen.has(norm)) return false;
        seen.add(norm);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [shops]);

  // Unique Cities
  const uniqueCities = useMemo(() => {
    const set = new Set<string>();
    shops.forEach((s) => {
      if (s.city && s.city.trim()) set.add(s.city.trim());
    });
    return Array.from(set).sort();
  }, [shops]);

  const handlePreset = (preset: 'all' | 'today' | 'yesterday' | '7d' | '30d') => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === 'today') {
      setExactDate(now.toISOString().split('T')[0]);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      setExactDate(y.toISOString().split('T')[0]);
    } else {
      setExactDate('');
    }
  };

  // Base date filtered lists
  const baseShops = useMemo(() => filterByDateRange(shops, 'created_at', dateRange), [shops, dateRange]);
  const baseBills = useMemo(() => filterByDateRange(bills, 'issued_at', dateRange), [bills, dateRange]);
  const baseAppts = useMemo(() => filterByDateRange(appointments, 'starts_at', dateRange), [appointments, dateRange]);
  const baseDeletions = useMemo(() => filterByDateRange(deletions, 'created_at', dateRange), [deletions, dateRange]);

  // Allowed IDs for selected shop filter (including duplicate IDs)
  const allowedShopIds = useMemo(() => {
    if (shopFilter === 'all') return [];
    const selected = shops.find((s) => s.id === shopFilter);
    return selected?.duplicate_ids && selected.duplicate_ids.length > 0
      ? selected.duplicate_ids
      : [shopFilter];
  }, [shopFilter, shops]);

  // Scoped lists with City, Shop, Exact Date filters
  const filteredShops = useMemo(() => {
    return baseShops.filter((s) => {
      if (cityFilter !== 'all' && s.city?.toLowerCase() !== cityFilter.toLowerCase()) return false;
      if (shopFilter !== 'all' && !allowedShopIds.includes(s.id)) return false;
      if (exactDate) {
        const d = new Date(s.created_at).toISOString().split('T')[0];
        if (d !== exactDate) return false;
      }
      return true;
    });
  }, [baseShops, cityFilter, shopFilter, allowedShopIds, exactDate]);

  const filteredBills = useMemo(() => {
    return baseBills.filter((b) => {
      const shop = shopMap.get(b.shop_id);
      if (cityFilter !== 'all' && shop?.city?.toLowerCase() !== cityFilter.toLowerCase()) return false;
      if (shopFilter !== 'all' && !allowedShopIds.includes(b.shop_id)) return false;
      if (exactDate) {
        const d = new Date(b.issued_at || b.created_at).toISOString().split('T')[0];
        if (d !== exactDate) return false;
      }
      return true;
    });
  }, [baseBills, shopMap, cityFilter, shopFilter, allowedShopIds, exactDate]);

  const filteredAppts = useMemo(() => {
    return baseAppts.filter((a) => {
      const shop = shopMap.get(a.shop_id);
      if (cityFilter !== 'all' && shop?.city?.toLowerCase() !== cityFilter.toLowerCase()) return false;
      if (shopFilter !== 'all' && !allowedShopIds.includes(a.shop_id)) return false;
      if (exactDate) {
        const d = new Date(a.starts_at || a.created_at).toISOString().split('T')[0];
        if (d !== exactDate) return false;
      }
      return true;
    });
  }, [baseAppts, shopMap, cityFilter, shopFilter, allowedShopIds, exactDate]);

  const filteredDeletions = useMemo(() => {
    return baseDeletions.filter((d) => {
      if (exactDate) {
        const dateStr = d.created_at || d.deleted_at || '';
        if (!dateStr) return false;
        const day = new Date(dateStr).toISOString().split('T')[0];
        if (day !== exactDate) return false;
      }
      return true;
    });
  }, [baseDeletions, exactDate]);

  // Reset Filters
  const resetFilters = () => {
    setCityFilter('all');
    setShopFilter('all');
    setExactDate('');
    setDatePreset('all');
  };

  const isAnyFilterActive = cityFilter !== 'all' || shopFilter !== 'all' || exactDate !== '' || datePreset !== 'all';

  // Dynamic Filename suffix
  const scopeSuffix = useMemo(() => {
    if (shopFilter !== 'all') {
      const s = shopMap.get(shopFilter);
      return `_${(s?.name || 'shop').toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    }
    if (cityFilter !== 'all') {
      return `_${cityFilter.toLowerCase()}`;
    }
    return '';
  }, [shopFilter, cityFilter, shopMap]);

  const scopeLabel = useMemo(() => {
    if (shopFilter !== 'all') {
      const s = shopMap.get(shopFilter);
      return `for ${s?.name || 'Shop'}`;
    }
    if (cityFilter !== 'all') {
      return `for ${cityFilter}`;
    }
    return '';
  }, [shopFilter, cityFilter, shopMap]);

  // Aggregate monthly/daily shops report
  const shopReportRows = useMemo(() => {
    const base = filteredShops.map((s) => ({
      id: s.id,
      name: s.name,
      phone: s.phone || '—',
      city: s.city || '—',
      address: s.address || '—',
      staff_count: s.staff_count ?? 0,
      customer_count: s.customer_count ?? 0,
      bill_count: s.bill_count ?? 0,
      created_raw: s.created_at ? new Date(s.created_at).getTime() : 0,
      created_at: formatDateTime(s.created_at),
    }));
    return sortByAccessors(base, shopSort, {
      name: (r) => r.name || '',
      city: (r) => r.city || '',
      phone: (r) => r.phone || '',
      staff: (r) => r.staff_count,
      clients: (r) => r.customer_count,
      bills: (r) => r.bill_count,
      created: (r) => r.created_raw,
    });
  }, [filteredShops, shopSort]);

  // Aggregate billing report
  const billingReportRows = useMemo(() => {
    const base = filteredBills.map((b) => {
      const shop = shopMap.get(b.shop_id);
      const amountVal = Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0));
      return {
        shop_id: b.shop_id,
        invoice_number: b.invoice_number,
        shop: b.shop?.name || shop?.name || b.shop_id,
        city: shop?.city || '—',
        amount_num: amountVal,
        amount: formatCurrency(amountVal),
        status: b.status,
        issued_raw: b.issued_at ? new Date(b.issued_at).getTime() : 0,
        issued_at: formatDateTime(b.issued_at),
      };
    });
    return sortByAccessors(base, billingSort, {
      invoice: (r) => r.invoice_number || '',
      shop: (r) => r.shop || '',
      city: (r) => r.city || '',
      amount: (r) => r.amount_num,
      status: (r) => r.status || '',
      issued: (r) => r.issued_raw,
    });
  }, [filteredBills, shopMap, billingSort]);

  // Aggregate appointments report
  const appointmentReportRows = useMemo(() => {
    const base = filteredAppts.map((a) => {
      const shop = shopMap.get(a.shop_id);
      return {
        id: a.id,
        shop: shop?.name || a.shop_id,
        city: shop?.city || '—',
        customer: a.customer?.name || 'Walk-in',
        duration_minutes: a.duration_minutes,
        status: a.status,
        starts_raw: a.starts_at ? new Date(a.starts_at).getTime() : 0,
        starts_at: formatDateTime(a.starts_at),
      };
    });
    return sortByAccessors(base, apptSort, {
      shop: (r) => r.shop || '',
      city: (r) => r.city || '',
      customer: (r) => r.customer || '',
      duration: (r) => r.duration_minutes || 0,
      status: (r) => r.status || '',
      starts: (r) => r.starts_raw,
    });
  }, [filteredAppts, shopMap, apptSort]);

  // Aggregate deletions report
  const deletionReportRows = useMemo(() => {
    const base = filteredDeletions.map((d) => ({
      id: d.id,
      shop: d.shop_name || '—',
      phone: d.phone || '—',
      reason: d.reason || 'Unspecified',
      status: d.status,
      deleted_raw: d.deleted_at ? new Date(d.deleted_at).getTime() : 0,
      deleted_at: formatDateTime(d.deleted_at),
    }));
    return sortByAccessors(base, delSort, {
      shop: (r) => r.shop || '',
      phone: (r) => r.phone || '',
      reason: (r) => r.reason || '',
      status: (r) => r.status || '',
      deleted: (r) => r.deleted_raw,
    });
  }, [filteredDeletions, delSort]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-[#EA580C] text-white shadow-xs">
            <FileBarChart className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Audit &amp; Intelligence Reports
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Generate and download scoped analytical reports for a single shop, specific city, or platform-wide.
            </p>
          </div>
        </div>

        {/* Dynamic Export Button for current report */}
        <div className="flex items-center gap-2">
          {reportType === 'shops' && (
            <ExportButton
              data={shopReportRows}
              filename={`counterpro_shops_report${scopeSuffix}`}
              label={`Download Shops Report ${scopeLabel}`}
            />
          )}
          {reportType === 'financial' && (
            <ExportButton
              data={billingReportRows}
              filename={`counterpro_financial_report${scopeSuffix}`}
              label={`Download Financial Report ${scopeLabel}`}
            />
          )}
          {reportType === 'appointments' && (
            <ExportButton
              data={appointmentReportRows}
              filename={`counterpro_appointments_report${scopeSuffix}`}
              label={`Download Bookings Report ${scopeLabel}`}
            />
          )}
          {reportType === 'deletions' && (
            <ExportButton
              data={deletionReportRows}
              filename={`counterpro_deletions_report${scopeSuffix}`}
              label={`Download Deletions Report ${scopeLabel}`}
            />
          )}
        </div>
      </div>

      {/* Filter Toolbar: City, Single Shop, Date, Presets */}
      <div className="p-4 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2 text-xs font-bold text-neutral-900">
            <Sparkles className="w-4 h-4 text-[#EA580C]" />
            <span>Scope Targeting (Filter by City, Specific Shop, or Exact Date)</span>
          </div>

          {/* Quick Date Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-neutral-400 mr-1">Presets:</span>
            {(['all', 'today', 'yesterday', '7d', '30d'] as const).map((p) => (
              <button
                key={p}
                onClick={() => handlePreset(p)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors capitalize ${
                  datePreset === p && !exactDate
                    ? 'bg-[#EA580C] text-white shadow-xs font-bold'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {p === '7d' ? 'Last 7 Days' : p === '30d' ? 'Last 30 Days' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* 1. City Filter (e.g. Coimbatore) */}
          <div>
            <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-neutral-400" />
              <span>City / Region (e.g. Coimbatore)</span>
            </label>
            <select
              value={cityFilter}
              onChange={(e) => {
                setCityFilter(e.target.value);
                if (e.target.value !== 'all') setShopFilter('all');
              }}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-900 focus:outline-none focus:border-[#EA580C] transition-all"
            >
              <option value="all">All Cities ({uniqueCities.length})</option>
              {uniqueCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Target Single Shop */}
          <div>
            <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1 flex items-center gap-1">
              <Building2 className="w-3 h-3 text-neutral-400" />
              <span>Target Single Shop</span>
            </label>
            <select
              value={shopFilter}
              onChange={(e) => setShopFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-900 focus:outline-none focus:border-[#EA580C] transition-all"
            >
              <option value="all">All Shops ({deduplicatedShops.length})</option>
              {deduplicatedShops
                .filter((s) => (cityFilter === 'all' ? true : s.city?.toLowerCase() === cityFilter.toLowerCase()))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city || 'Tamil Nadu'})
                  </option>
                ))}
            </select>
          </div>

          {/* 3. Exact Date */}
          <div>
            <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-neutral-400" />
              <span>Exact Date</span>
            </label>
            <input
              type="date"
              value={exactDate}
              onChange={(e) => {
                setExactDate(e.target.value);
                setDatePreset('all');
              }}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-900 focus:outline-none focus:border-[#EA580C] transition-all"
            />
          </div>
        </div>

        {/* Clear Filters */}
        {isAnyFilterActive && (
          <div className="flex items-center justify-between pt-2 text-xs border-t border-neutral-100">
            <span className="text-neutral-500 font-medium">
              Filtered Scope: <span className="font-bold text-[#EA580C]">{scopeLabel || 'Custom Selection'}</span>
            </span>
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs rounded-lg bg-neutral-100 text-black hover:bg-neutral-200 font-semibold transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear All Filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Report Categories Navigation */}
      <div className="flex items-center gap-2 border-b border-neutral-200 pb-3 overflow-x-auto text-xs">
        {[
          { id: 'shops', label: `Shop Registrations (${filteredShops.length})`, icon: Store },
          { id: 'financial', label: `Billing & Revenue (${filteredBills.length})`, icon: CreditCard },
          { id: 'appointments', label: `Booking Volume (${filteredAppts.length})`, icon: Calendar },
          { id: 'deletions', label: `Account Deletions (${filteredDeletions.length})`, icon: UserX },
          { id: 'unavailable', label: 'App / Telemetry / Trials Reports', icon: FileBarChart },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = reportType === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setReportType(tab.id as any)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-[#EA580C] text-white shadow-xs font-bold'
                  : 'bg-white text-neutral-600 hover:text-[#EA580C] border border-neutral-200 hover:border-[#EA580C]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Shop Registrations Report */}
      {reportType === 'shops' && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-neutral-900">
              Shop Registrations &amp; Density Report {scopeLabel}
            </h3>
            <span className="text-xs font-mono font-bold text-neutral-900">
              {filteredShops.length} Registered Shops
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 text-neutral-500 font-mono uppercase tracking-wider text-[11px] border-y border-neutral-200">
                <tr>
                  <SortableTh label="Shop Name" sortKey="name" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="City" sortKey="city" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Phone" sortKey="phone" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Staff" sortKey="staff" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Clients" sortKey="clients" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Bills" sortKey="bills" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Created Date" sortKey="created" sort={shopSort} onSort={(k, d) => setShopSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {shopReportRows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="px-4 py-3 font-bold text-neutral-900">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{row.name}</span>
                        <SubscriptionStatusIcon
                          state={getShopSubscriptionState(row.id, subscriptions, shopMap.get(row.id))}
                          size="xs"
                        />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-neutral-700">{row.city}</td>
                    <td className="px-4 py-3 font-mono text-neutral-700">{row.phone}</td>
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">{row.staff_count}</td>
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">{row.customer_count}</td>
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">{row.bill_count}</td>
                    <td className="px-4 py-3 font-mono text-neutral-500">{row.created_at}</td>
                  </tr>
                ))}
                {shopReportRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-neutral-400">
                      No shops match the selected city, shop, or date criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Billing & Financial Report */}
      {reportType === 'financial' && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-neutral-900">
              Financial &amp; Invoiced Revenue Report {scopeLabel}
            </h3>
            <span className="text-xs font-mono font-bold text-neutral-900">
              {filteredBills.length} Invoiced Bills
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 text-neutral-500 font-mono uppercase tracking-wider text-[11px] border-y border-neutral-200">
                <tr>
                  <SortableTh label="Invoice #" sortKey="invoice" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Shop Business" sortKey="shop" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="City" sortKey="city" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Billed Amount" sortKey="amount" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Issued Date" sortKey="issued" sort={billingSort} onSort={(k, d) => setBillingSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {billingReportRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">{row.invoice_number}</td>
                    <td className="px-4 py-3 font-semibold text-neutral-900">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{row.shop}</span>
                        <SubscriptionStatusIcon
                          state={getShopSubscriptionState(row.shop_id, subscriptions, shopMap.get(row.shop_id))}
                          size="xs"
                        />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-neutral-700">{row.city}</td>
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">{row.amount}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 text-neutral-800 border border-neutral-200">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-500">{row.issued_at}</td>
                  </tr>
                ))}
                {billingReportRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                      No invoices recorded for the selected city or shop.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Appointments Volume Report */}
      {reportType === 'appointments' && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-neutral-900">
              Appointments &amp; Booking Volume {scopeLabel}
            </h3>
            <span className="text-xs font-mono font-bold text-neutral-900">
              {filteredAppts.length} Booking Entries
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 text-neutral-500 font-mono uppercase tracking-wider text-[11px] border-y border-neutral-200">
                <tr>
                  <SortableTh label="Shop" sortKey="shop" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="City" sortKey="city" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Client" sortKey="customer" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Duration" sortKey="duration" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Appointment Time" sortKey="starts" sort={apptSort} onSort={(k, d) => setApptSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {appointmentReportRows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="px-4 py-3 font-semibold text-neutral-900">{row.shop}</td>
                    <td className="px-4 py-3 text-neutral-700">{row.city}</td>
                    <td className="px-4 py-3 font-bold text-neutral-900">{row.customer}</td>
                    <td className="px-4 py-3 font-mono text-neutral-700">{row.duration_minutes} mins</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 text-neutral-800 border border-neutral-200">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-500">{row.starts_at}</td>
                  </tr>
                ))}
                {appointmentReportRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                      No appointment records found matching the active scope.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Account Deletions Report */}
      {reportType === 'deletions' && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-neutral-900">
              Platform Account Deletions Compliance Log
            </h3>
            <span className="text-xs font-mono font-bold text-neutral-900">
              {filteredDeletions.length} Records
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 text-neutral-500 font-mono uppercase tracking-wider text-[11px] border-y border-neutral-200">
                <tr>
                  <SortableTh label="Shop / User" sortKey="shop" sort={delSort} onSort={(k, d) => setDelSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Phone" sortKey="phone" sort={delSort} onSort={(k, d) => setDelSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Reason" sortKey="reason" sort={delSort} onSort={(k, d) => setDelSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={delSort} onSort={(k, d) => setDelSort((prev) => nextSortState(prev, k, d))} className="px-4 py-3" />
                  <SortableTh label="Executed At" sortKey="deleted" sort={delSort} onSort={(k, d) => setDelSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-sans">
                {deletionReportRows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="px-4 py-3 font-bold text-neutral-900">{row.shop}</td>
                    <td className="px-4 py-3 font-mono text-neutral-700">{row.phone}</td>
                    <td className="px-4 py-3 text-neutral-700">{row.reason}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#D4621A]/10 text-black border border-[#D4621A]/20">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-500">{row.deleted_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Unavailable Tables */}
      {reportType === 'unavailable' && (
        <UnavailableBanner
          title="SaaS Subscriptions & Mobile Crash BI Not Yet Formatted"
          sourceTable="App Versions & Device Telemetry"
          message="CounterPro app crash dumps and direct Google Play subscription receipts are not aggregated in a separate report table. Live billing and transaction logs are available in the financial report."
        />
      )}
    </div>
  );
};
