import React, { useState, useMemo } from 'react';
import {
  Shop,
  Bill,
  Payment,
  Subscription,
  Profile,
  ShopMember,
  Customer,
} from '../../types/database';
import { formatINR, timeAgo } from '../../lib/adminData';
import {
  Store,
  Receipt,
  CreditCard,
  TrendingUp,
  AlertCircle,
  Clock,
  ArrowUpRight,
  ShieldAlert,
  CheckCircle2,
  Users,
  Smartphone,
  Printer,
  Sparkles,
  ArrowRight,
  Wallet,
  Activity,
  Layers,
  ShoppingBag,
  KeyRound,
  X,
  Mail,
  Lock,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface FounderDashboardViewProps {
  shops: Shop[];
  bills: Bill[];
  payments: Payment[];
  subscriptions: Subscription[];
  profiles: Profile[];
  shopMembers: ShopMember[];
  customers?: Customer[];
  adminUser?: { email: string; role: string; name?: string } | null;
  onUpdateAdminUser?: (user: { email: string; role: string; name: string }) => void;
  onOpenShopDrawer: (shop: Shop) => void;
  onNavigate: (view: string) => void;
  onShowToast?: (msg: string) => void;
}

export function FounderDashboardView({
  shops,
  bills,
  payments,
  subscriptions,
  profiles,
  shopMembers,
  customers = [],
  adminUser,
  onUpdateAdminUser,
  onOpenShopDrawer,
  onNavigate,
  onShowToast,
}: FounderDashboardViewProps) {
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState(adminUser?.email || 'counter365@tecstellar.com');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recentSort, setRecentSort] = useState<TableSortState>({ key: 'time', dir: 'desc' });

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEmail.trim() || !adminEmail.includes('@')) {
      onShowToast?.('Please enter a valid email address.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      onShowToast?.('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onShowToast?.('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail.trim(), password: newPassword }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        onShowToast?.('Admin email and password updated successfully.');
        if (data.user && onUpdateAdminUser) {
          onUpdateAdminUser(data.user);
        }
        setIsResetModalOpen(false);
        setNewPassword('');
        setConfirmPassword('');
      } else {
        onShowToast?.(data.message || 'Failed to update credentials.');
      }
    } catch (err) {
      onShowToast?.('Network error updating credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };
  // Real data calculations
  const completedBills = useMemo(
    () => bills.filter((b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'),
    [bills]
  );

  const totalGMV = useMemo(
    () => completedBills.reduce((acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)), 0),
    [completedBills]
  );

  const totalBillsCount = completedBills.length;
  const avgBill = totalBillsCount > 0 ? Math.round(totalGMV / totalBillsCount) : 0;

  // Today's metrics
  const { todayGMV, todayBillsCount, todayBills } = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const filteredToday = completedBills.filter(
      (b) => new Date(b.created_at || b.completed_at || 0).getTime() >= startOfToday
    );
    const gmv = filteredToday.reduce((acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)), 0);
    return { todayGMV: gmv, todayBillsCount: filteredToday.length, todayBills: filteredToday };
  }, [completedBills]);

  // Payment splits calculation
  const { cashGmv, upiGmv, pendingGmv, cashPct, upiPct, pendingPct } = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let pending = 0;

    completedBills.forEach((b) => {
      const amt = Number(b.total_amount || 0);
      const mode = (b.payment_mode || '').toLowerCase();
      const pend = Number(b.pending_amount || 0);

      if (pend > 0) pending += pend;
      if (mode.includes('upi') || mode.includes('gpay') || mode.includes('online')) {
        upi += Math.max(amt - pend, 0);
      } else {
        cash += Math.max(amt - pend, 0);
      }
    });

    const total = Math.max(cash + upi + pending, 1);
    return {
      cashGmv: cash,
      upiGmv: upi,
      pendingGmv: pending,
      cashPct: Math.round((cash / total) * 100),
      upiPct: Math.round((upi / total) * 100),
      pendingPct: Math.max(100 - Math.round((cash / total) * 100) - Math.round((upi / total) * 100), 0),
    };
  }, [completedBills]);

  // Active stores & hardware counts
  const activeShops = useMemo(() => shops.filter((s) => s.is_active), [shops]);
  const printerEnabledShops = useMemo(() => shops.filter((s) => s.printer_enabled), [shops]);
  const gstEnabledShops = useMemo(() => shops.filter((s) => s.gst_enabled), [shops]);

  // Top Performing Stores by GMV
  const topStores = useMemo(() => {
    return shops
      .map((shop) => {
        const shopBills = completedBills.filter((b) => b.shop_id === shop.id);
        const shopGmv = shopBills.reduce((acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)), 0);
        const billCount = shopBills.length;
        const sub = subscriptions.find((s) => s.shop_id === shop.id);
        const isPro = (sub?.plan || '').toLowerCase() === 'pro';
        const quotaPct = Math.min(Math.round((billCount / 100) * 100), 100);

        return {
          shop,
          shopGmv,
          billCount,
          isPro,
          quotaPct,
        };
      })
      .sort((a, b) => b.shopGmv - a.shopGmv);
  }, [shops, completedBills, subscriptions]);

  // 7-Day Revenue Trajectory
  const last7DaysData = useMemo(() => {
    const days: { label: string; dateStr: string; gmv: number; bills: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const label = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

      const dayBills = completedBills.filter((b) => {
        const bDate = (b.created_at || b.completed_at || '').split('T')[0];
        return bDate === dateStr;
      });

      const dayGmv = dayBills.reduce((acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)), 0);
      days.push({ label, dateStr, gmv: dayGmv, bills: dayBills.length });
    }
    const maxGmv = Math.max(...days.map((d) => d.gmv), 1);
    return days.map((d) => ({
      ...d,
      heightPct: Math.max(Math.round((d.gmv / maxGmv) * 100), d.gmv > 0 ? 15 : 6),
    }));
  }, [completedBills]);

  return (
    <div className="space-y-6 font-sans select-none animate-in fade-in duration-150">
      {/* 1. Header with Reset Password Button */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] m-0">
            Founder Dashboard
          </h1>
          <p className="text-xs text-neutral-500 m-0 mt-1">
            Realtime merchant sales, active shops, average ticket size & pending dues across {shops.length} POS counters.
          </p>
        </div>

        <button
          onClick={() => setIsResetModalOpen(true)}
          className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
          title="Reset Admin Email & Password"
        >
          <KeyRound className="w-3.5 h-3.5 text-[#0A0A0A]" />
          <span>Reset Password</span>
        </button>
      </div>

      {/* 2. Executive 5-Card KPI Stat Grid (Simple, small, compact, minimal whitespace) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Total GMV Card */}
        <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>Total Platform GMV</span>
            <TrendingUp className="w-3.5 h-3.5 text-[#0A0A0A]" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A0A0A]">
            {formatINR(totalGMV)}
          </div>
          <div className="mt-1 text-[10.5px] text-neutral-400">
            {completedBills.length} completed bills
          </div>
        </div>

        {/* Completed Invoices Card */}
        <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>Completed Invoices</span>
            <Receipt className="w-3.5 h-3.5 text-[#0A0A0A]" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A0A0A]">
            {completedBills.length}
          </div>
          <div className="mt-1 text-[10.5px] text-neutral-400">
            All-time sales orders
          </div>
        </div>

        {/* Active Shops Card */}
        <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>Active Shops</span>
            <Store className="w-3.5 h-3.5 text-[#0A0A0A]" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A0A0A]">
            {activeShops.length} <span className="text-xs font-normal text-neutral-400">/ {shops.length}</span>
          </div>
          <div className="mt-1 text-[10.5px] text-neutral-400">
            {shops.length > 0 ? `${Math.round((activeShops.length / shops.length) * 100)}% active rate` : '0 active'}
          </div>
        </div>

        {/* Average Bill Size Card */}
        <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>Avg Bill Ticket Size</span>
            <Receipt className="w-3.5 h-3.5 text-[#0A0A0A]" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A0A0A]">
            {formatINR(avgBill)}
          </div>
          <div className="mt-1 text-[10.5px] text-neutral-400">
            Per completed checkout
          </div>
        </div>

        {/* Pending Dues Card */}
        <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>Pending Dues</span>
            <AlertCircle className="w-3.5 h-3.5 text-neutral-800" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-neutral-800">
            {formatINR(pendingGmv)}
          </div>
          <div className="mt-1 text-[10.5px] text-neutral-400">
            Unsettled customer credit
          </div>
        </div>
      </div>

      {/* 3. Merchant 100 Quota Consumption & Top Shops Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Merchant Free Sales 100-Quota Radar */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-100 mb-4">
            <div>
              <h3 className="font-bold text-sm text-[#0A0A0A] m-0">Merchant Sales & 100 Free Quota Tracker</h3>
              <p className="text-[11px] text-neutral-400 m-0">
                Live monitoring of merchant sales usage toward the 100 free bill cap
              </p>
            </div>
            <button
              onClick={() => onNavigate('overview')}
              className="text-xs font-semibold text-[#0A0A0A] hover:underline flex items-center gap-1 cursor-pointer"
            >
              All Shops <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topStores.length === 0 ? (
            <div className="py-12 text-center text-neutral-400 text-xs">
              No registered merchant stores found in database.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100">
              {topStores.slice(0, 5).map(({ shop, shopGmv, billCount, isPro, quotaPct }) => {
                const isNearLimit = !isPro && billCount >= 80;
                const isLimitReached = !isPro && billCount >= 100;

                return (
                  <div
                    key={shop.id}
                    onClick={() => onOpenShopDrawer(shop)}
                    className="py-3 flex items-center justify-between gap-4 hover:bg-neutral-50/70 px-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs text-neutral-900 truncate">
                          {shop.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-600 font-mono">
                          {shop.shop_type || 'Retail'}
                        </span>
                        {isPro && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-[#0A0A0A]/15 text-[#0A0A0A] font-bold border border-[#0A0A0A]/30">
                            PRO
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-neutral-500 mt-0.5">
                        <span>{shop.city || 'Tamil Nadu'}</span>
                        <span>&bull;</span>
                        <span className="font-mono">{shop.phone}</span>
                      </div>
                    </div>

                    {/* Quota Progress Bar */}
                    <div className="w-40 hidden sm:block">
                      <div className="flex items-center justify-between text-[10.5px] font-mono mb-1">
                        <span className="font-semibold text-neutral-700">
                          {isPro ? 'Pro Unlimited' : `${billCount}/100 Sales`}
                        </span>
                        <span
                          className={`font-bold ${
                            isLimitReached
                              ? 'text-neutral-800'
                              : isNearLimit
                              ? 'text-neutral-800'
                              : 'text-neutral-500'
                          }`}
                        >
                          {isPro ? 'Active' : `${quotaPct}%`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isPro
                              ? 'bg-[#0A0A0A]'
                              : isLimitReached
                              ? '-900'
                              : isNearLimit
                              ? '-900'
                              : 'bg-[#0A0A0A]'
                          }`}
                          style={{ width: `${isPro ? 100 : quotaPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Revenue from store */}
                    <div className="text-right shrink-0">
                      <div className="font-bold text-xs text-neutral-900 font-mono">
                        {formatINR(shopGmv)}
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        {billCount} orders
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Diagnostics & Hardware Telemetry Widget */}
        <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-[#FAFAFA] text-[#0A0A0A]">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#0A0A0A] m-0">POS Hardware Readiness</h3>
                  <p className="text-[11px] text-neutral-400 m-0">Thermal printer & Bluetooth configuration</p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('app_telemetry')}
                className="text-xs font-semibold text-[#0A0A0A] hover:underline cursor-pointer"
              >
                Telemetry &rarr;
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center font-bold">
                    <Printer className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-neutral-900">ESC/POS Printers</div>
                    <div className="text-[10.5px] text-neutral-500">Wireless 58mm/80mm pairing</div>
                  </div>
                </div>
                <span className="font-bold text-xs text-[#0A0A0A] bg-[#FAFAFA] px-2 py-0.5 rounded-full border border-[#0A0A0A]/25">
                  {printerEnabledShops.length} Configured
                </span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-950 flex items-center justify-center font-bold">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-neutral-900">GSTIN Tax Ready</div>
                    <div className="text-[10.5px] text-neutral-500">Official tax invoices enabled</div>
                  </div>
                </div>
                <span className="font-bold text-xs text-neutral-950 bg-neutral-100 px-2 py-0.5 rounded-full border border-neutral-200">
                  {gstEnabledShops.length} Active
                </span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#F4F4F5] text-[#0A0A0A] flex items-center justify-center font-bold">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-neutral-900">Android POS App</div>
                    <div className="text-[10.5px] text-neutral-500">Counter Pro retail terminals</div>
                  </div>
                </div>
                <span className="font-bold text-xs text-black bg-[#F4F4F5] px-2 py-0.5 rounded-full border border-[#0A0A0A]/30">
                  {activeShops.length} Online
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-100 text-[11px] text-neutral-400 text-center">
            Zero hardware latency detected &bull; Realtime SQLite/Supabase sync
          </div>
        </div>
      </div>

      {/* 4. Deep Analytics Section: Payment Split & 7-Day Trend (Down Below) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payment Methods Split */}
        <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-[#FAFAFA] text-[#0A0A0A]">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#0A0A0A] m-0">Payment Collections Split</h3>
                  <p className="text-[11px] text-neutral-400 m-0">Real checkout modes recorded by POS cashiers</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-600">
                100% Real
              </span>
            </div>

            <div className="mt-5 space-y-4">
              {/* Cash Payment */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-neutral-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-neutral-800" />
                    <span>Cash Payment</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-neutral-900">{formatINR(cashGmv)}</span>
                    <span className="text-neutral-400 text-[11px] ml-1">({cashPct}%)</span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                  <div
                    className="h-full bg-neutral-800 rounded-full transition-all duration-500"
                    style={{ width: `${cashPct}%` }}
                  />
                </div>
              </div>

              {/* UPI / GPay */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-neutral-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0A0A0A]" />
                    <span>UPI / QR / Online</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-[#0A0A0A]">{formatINR(upiGmv)}</span>
                    <span className="text-neutral-400 text-[11px] ml-1">({upiPct}%)</span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                  <div
                    className="h-full bg-[#0A0A0A] rounded-full transition-all duration-500"
                    style={{ width: `${upiPct}%` }}
                  />
                </div>
              </div>

              {/* Pending / Credit */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-neutral-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-neutral-500" />
                    <span>Customer Credit (Udhaar)</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-neutral-950">{formatINR(pendingGmv)}</span>
                    <span className="text-neutral-400 text-[11px] ml-1">({pendingPct}%)</span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                  <div
                    className="h-full bg-neutral-500 rounded-full transition-all duration-500"
                    style={{ width: `${pendingPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center justify-between text-[11.5px] text-neutral-500">
            <span>Aggregated across {completedBills.length} orders</span>
            <button
              onClick={() => onNavigate('revenue_trend')}
              className="text-[#0A0A0A] font-bold hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              Revenue Trend &rarr;
            </button>
          </div>
        </div>

        {/* 7-Day Revenue Velocity Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-[#FAFAFA] text-[#0A0A0A]">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#0A0A0A] m-0">7-Day Sales Trajectory</h3>
                  <p className="text-[11px] text-neutral-400 m-0">Daily gross revenue and order frequency trends</p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('daily_bills')}
                className="text-xs font-semibold text-[#0A0A0A] hover:underline flex items-center gap-1 cursor-pointer"
              >
                Daily Bills <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bar Visualizer */}
            <div className="mt-6">
              <div className="h-44 flex items-end justify-between gap-3 pt-6 pb-2 border-b border-neutral-100">
                {last7DaysData.map((day, idx) => (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-mono font-bold text-neutral-700 bg-neutral-100 px-1.5 py-0.5 rounded shadow-2xs whitespace-nowrap">
                      {formatINR(day.gmv)} ({day.bills})
                    </div>
                    <div className="w-full max-w-[40px] bg-neutral-100 rounded-t-lg overflow-hidden h-full flex items-end">
                      <div
                        className="w-full bg-gradient-to-t from-[#262626] to-[#0A0A0A] rounded-t-lg transition-all duration-500 group-hover:brightness-110"
                        style={{ height: `${day.heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-neutral-400 group-hover:text-black">
                      {day.label.split(',')[0]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-neutral-500">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0A0A0A]" />
              <span>Real GMV Volume</span>
            </span>
            <span className="font-mono text-neutral-400 text-[11px]">
              {completedBills.length} Total Platform Transactions
            </span>
          </div>
        </div>
      </div>

      {/* 5. Recent Platform Bills Feed */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 mb-4">
          <div>
            <h3 className="font-bold text-sm text-[#0A0A0A] m-0">Recent Counter Transactions</h3>
            <p className="text-[11px] text-neutral-400 m-0">Live verified transactions processed across retail terminals</p>
          </div>
          <button
            onClick={() => onNavigate('daily_bills')}
            className="text-xs font-semibold text-[#0A0A0A] hover:underline flex items-center gap-1 cursor-pointer"
          >
            View All Bills <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {bills.length === 0 ? (
          <div className="py-14 text-center text-neutral-400 text-xs">
            <Receipt className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
            <div className="font-semibold text-neutral-600">No transactions recorded yet in live database.</div>
            <div className="text-[11px] text-neutral-400 mt-0.5">Bills created on POS counters will appear here instantly.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-100 text-neutral-400 font-bold uppercase text-[10.5px] tracking-wider">
                  <SortableTh label="Bill #" sortKey="bill" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} className="pb-3 px-2" />
                  <SortableTh label="Shop" sortKey="shop" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} className="pb-3 px-2" />
                  <SortableTh label="Customer" sortKey="customer" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} className="pb-3 px-2" />
                  <SortableTh label="Payment Mode" sortKey="payment" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} className="pb-3 px-2" />
                  <SortableTh label="Amount (₹)" sortKey="amount" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="pb-3 px-2" />
                  <SortableTh label="Timestamp" sortKey="time" sort={recentSort} onSort={(k, d) => setRecentSort((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="pb-3 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {sortByAccessors(bills.slice(0, 6), recentSort, {
                  bill: (bill) => bill.invoice_number || bill.bill_number || bill.id,
                  shop: (bill) => shops.find((s) => s.id === bill.shop_id)?.name || '',
                  customer: (bill) => bill.customer?.name || bill.customer_name || 'Walk-in',
                  payment: (bill) => bill.payment_mode || '',
                  amount: (bill) => Number(bill.total_amount ?? (bill.total_minor ? bill.total_minor / 100 : 0)),
                  time: (bill) => new Date(bill.issued_at || bill.completed_at || bill.created_at).getTime(),
                }).map((bill) => {
                  const shop = shops.find((s) => s.id === bill.shop_id);
                  const isPending = (bill.payment_mode || '').toLowerCase().includes('pending');
                  return (
                    <tr
                      key={bill.id}
                      onClick={() => shop && onOpenShopDrawer(shop)}
                      className="hover:bg-neutral-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-2 font-mono font-bold text-neutral-900">
                        #{bill.bill_number}
                      </td>
                      <td className="py-3 px-2 font-medium text-neutral-900">
                        {shop?.name || 'Counter Pro Store'}
                      </td>
                      <td className="py-3 px-2 text-neutral-600">
                        {bill.customer_name || 'Walk-in Shopper'}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                            isPending
                              ? 'bg-neutral-100 text-neutral-950 border border-neutral-200'
                              : 'bg-[#FAFAFA] text-[#0A0A0A] border border-[#0A0A0A]/25'
                          }`}
                        >
                          {bill.payment_mode || 'Cash'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-bold text-neutral-900">
                        {formatINR(Number(bill.total_amount || 0))}
                      </td>
                      <td className="py-3 px-2 text-right text-neutral-400 font-mono text-[11px]">
                        {timeAgo(bill.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Reset Credentials Modal */}
      {isResetModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-neutral-200 p-6 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FAFAFA] text-[#0A0A0A] flex items-center justify-center border border-[#0A0A0A]/20">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0A0A0A] m-0">Reset Admin Credentials</h3>
                  <p className="text-xs text-neutral-500 m-0 mt-0.5">Update Super Admin login email & password</p>
                </div>
              </div>
              <button
                onClick={() => setIsResetModalOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResetSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#0A0A0A]" />
                  <span>Admin Email Address</span>
                </label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full text-xs p-3 rounded-xl border border-neutral-200 focus:border-[#0A0A0A] focus:outline-hidden bg-neutral-50 focus:bg-white text-neutral-900 font-medium"
                  placeholder="admin@tecstellar.com"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#0A0A0A]" />
                  <span>New Password</span>
                </label>
                <input
                  type="password"
                  placeholder="At least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full text-xs p-3 rounded-xl border border-neutral-200 focus:border-[#0A0A0A] focus:outline-hidden bg-neutral-50 focus:bg-white text-neutral-900"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0A0A0A]" />
                  <span>Confirm New Password</span>
                </label>
                <input
                  type="password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full text-xs p-3 rounded-xl border border-neutral-200 focus:border-[#0A0A0A] focus:outline-hidden bg-neutral-50 focus:bg-white text-neutral-900"
                  required
                />
              </div>

              <div className="pt-3 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 text-xs font-bold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 text-xs font-bold text-white bg-[#0A0A0A] hover:bg-[#262626] rounded-xl shadow-md shadow-[#0A0A0A]/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {isSubmitting ? (
                    <span>Saving...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Save Credentials</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
