import { supabase } from '../lib/supabase';
import {
  Shop,
  Profile,
  Staff,
  ShopMember,
  Customer,
  Bill,
  Payment,
  Expense,
  MenuItem,
  MenuCategory,
} from '../types/database';
import {
  getShopSubscriptionState,
  resolveShopOwnerName,
  SubscriptionBadgeState,
} from '../utils/subscriptionStatus';
import { isShopTestAccount } from './testAccountsService';
import { resolveShopAdRegion } from './adSpendService';
import { isExcludedDemoShopName } from './shopsService';

export type CounterRangePreset = 'today' | '7d' | '30d' | '90d' | 'all_time' | 'custom';

export type CounterCapabilityId =
  | 'sales_invoices'
  | 'menu_catalog'
  | 'expenses'
  | 'vendors'
  | 'cash_sessions'
  | 'thermal_printer'
  | 'gst_billing'
  | 'table_management'
  | 'customers_crm'
  | 'team_staff'
  | 'shop_profile'
  | 'system_health';

export interface CounterAuxiliaryData {
  menuItems: MenuItem[];
  menuCategories: MenuCategory[];
  expenses: Expense[];
  vendors: any[];
  cashSessions: any[];
  pendingPayments: any[];
  billItems: any[];
  deviceTokens: any[];
  fetchedAt: string;
}

export const EMPTY_COUNTER_AUX_DATA: CounterAuxiliaryData = {
  menuItems: [],
  menuCategories: [],
  expenses: [],
  vendors: [],
  cashSessions: [],
  pendingPayments: [],
  billItems: [],
  deviceTokens: [],
  fetchedAt: new Date(0).toISOString(),
};

export interface CounterIntelligenceInput {
  shops: Shop[];
  profiles: Profile[];
  staff: Staff[];
  shopMembers: ShopMember[];
  customers: Customer[];
  bills: Bill[];
  payments: Payment[];
  subscriptions?: any[];
  testAccountIds?: Set<string>;
  testPhoneNumbers?: Iterable<string>;
  auxiliary: CounterAuxiliaryData;
  rangePreset: CounterRangePreset;
  customStart?: string;
  customEnd?: string;
}

export interface ShopOverviewFlowStep {
  label: string;
  count: number;
  unit: string;
  completed: boolean;
}

export interface ShopOverviewBarItem {
  label: string;
  count: number;
}

export interface ShopOverviewProfile {
  shopId: string;
  shop: Shop;
  shopName: string;
  shopType: string;
  initial: string;
  ownerName: string;
  phone: string;
  city: string;
  state: string;
  joinedAt: string;
  lastActiveAt: string;
  lastActiveLabel: string;
  daysSinceActive: number;
  totalInteractions: number;
  billsCount: number;
  allTimeBillsCount: number;
  totalRevenue: number;
  paymentsCount: number;
  customersCount: number;
  menuItemsCount: number;
  categoriesCount: number;
  expensesCount: number;
  vendorsCount: number;
  cashSessionsCount: number;
  pendingDuesCount: number;
  settledDuesCount: number;
  staffCount: number;
  extraStaffCount: number;
  printerEnabled: boolean;
  gstEnabled: boolean;
  tableManagementEnabled: boolean;
  areasUsed: number;
  totalAreas: number;
  featuresTried: number;
  totalFeatures: number;
  progressSegments: number;
  statusTier: 'active' | 'nearing_limit' | 'moderate' | 'rarely_active';
  statusLabel: string;
  isPro: boolean;
  subState: SubscriptionBadgeState;
  flowSteps: ShopOverviewFlowStep[];
  whereTheySpendTime: ShopOverviewBarItem[];
  topActions: ShopOverviewBarItem[];
  featureTags: CounterCapabilityId[];
  sectionUsage: {
    billsCount: number;
    paymentsCount: number;
    menuItemsCount: number;
    categoriesCount: number;
    customersCount: number;
    vendorsCount: number;
    expensesCount: number;
    cashSessionsCount: number;
    pendingDuesCount: number;
    printerConfigured: number;
    gstConfigured: number;
    tableConfigured: number;
  };
}

export interface CounterUsageTrendPoint {
  dateKey: string;
  label: string;
  dau: number;
  interactions: number;
}

export interface CounterBreakdownRow {
  label: string;
  count: number;
  pct: number;
}

export interface CounterOverviewSummary {
  rangeLabel: string;
  profiles: ShopOverviewProfile[];
  totalShops: number;
  activeHealthyCount: number;
  nearingLimitCount: number;
  rarelyActiveCount: number;
  moderateCount: number;
  totalInteractionsAll: number;
  availableStates: string[];
  usageTrend: CounterUsageTrendPoint[];
  paymentModeBreakdown: CounterBreakdownRow[];
  platformSummary: {
    totalBills: number;
    totalRevenue: number;
    totalBillItems: number;
    activePushDevices: number;
    cancelledBills: number;
    overallStatus: 'verified_healthy' | 'degraded' | 'insufficient_data';
    statusSummary: string;
  };
}

const REGION_TO_STATE_LABEL: Record<string, string> = {
  tamil_nadu: 'Tamil Nadu',
  kerala: 'Kerala',
  karnataka: 'Karnataka',
  andhra: 'Andhra Pradesh',
  telangana: 'Telangana',
};

/**
 * Fetches only genuine Counter365 Supabase tables that exist in the schema.
 */
export async function fetchCounterAuxiliaryData(): Promise<CounterAuxiliaryData> {
  const { fetchAllPaged } = await import('../lib/supabase');
  const [
    menuItemsRes,
    menuCatsRes,
    expensesRes,
    vendorsRes,
    cashRes,
    pendingRes,
    billItemsRes,
    tokensRes,
  ] = await Promise.allSettled([
    fetchAllPaged<MenuItem>('menu_items', {
      select: 'id, shop_id, category_id, name, price, is_favorite, is_available, image_url, created_at, updated_at',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    }),
    fetchAllPaged<MenuCategory>('menu_categories', {
      select: 'id, shop_id, name, sort_order, is_active, created_at, updated_at',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    }),
    fetchAllPaged<Expense>('expenses', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<any>('vendors', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<any>('cash_sessions', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<any>('pending_payments', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<any>('bill_items', {
      select: 'id, shop_id, bill_id, quantity, created_at',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    }),
    fetchAllPaged<any>('device_push_tokens', {
      select: 'id, shop_id, profile_id, platform, app_version, is_active, last_seen_at, created_at',
      orderBy: 'created_at',
      ascending: false,
      secondaryOrderBy: 'id',
    }),
  ]);

  const extract = <T = any>(res: PromiseSettledResult<{ data: T[] | null; error: any }>): T[] => {
    if (res.status === 'fulfilled' && !res.value.error && Array.isArray(res.value.data)) {
      return res.value.data;
    }
    return [];
  };

  return {
    menuItems: extract<MenuItem>(menuItemsRes),
    menuCategories: extract<MenuCategory>(menuCatsRes),
    expenses: extract<Expense>(expensesRes),
    vendors: extract(vendorsRes),
    cashSessions: extract(cashRes),
    pendingPayments: extract(pendingRes),
    billItems: extract(billItemsRes),
    deviceTokens: extract(tokensRes),
    fetchedAt: new Date().toISOString(),
  };
}

function parseTimestamp(ts?: string | null): number {
  if (!ts) return NaN;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? NaN : parsed;
}

function toLocalDayKey(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayShort(dayKey: string): string {
  if (!dayKey) return '';
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function inWindow(ts: string | null | undefined, startMs: number, endMs: number): boolean {
  const t = parseTimestamp(ts);
  return !Number.isNaN(t) && t >= startMs && t <= endMs;
}

/**
 * Excludes rows automatically seeded during shop registration (within 5s of shop creation and never updated).
 */
function isNonSeededRecord(
  createdAt?: string | null,
  updatedAt?: string | null,
  shopCreatedAt?: string | null
): boolean {
  const createdMs = parseTimestamp(createdAt);
  if (Number.isNaN(createdMs)) return true;
  const shopCreatedMs = parseTimestamp(shopCreatedAt);
  if (Number.isNaN(shopCreatedMs)) return true;
  if (Math.abs(createdMs - shopCreatedMs) > 5000) return true;
  const updatedMs = parseTimestamp(updatedAt);
  return !Number.isNaN(updatedMs) && updatedMs - createdMs > 5000;
}

function resolveDateBounds(
  preset: CounterRangePreset,
  customStart?: string,
  customEnd?: string,
  nowDate: Date = new Date()
): { startDate: Date; endDate: Date; label: string } {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  let startDate: Date;
  let endDate = endOfDay(nowDate);
  let label = 'All Time';

  if (preset === 'today') {
    startDate = startOfDay(nowDate);
    label = 'Today';
  } else if (preset === '7d') {
    const s = new Date(nowDate);
    s.setDate(nowDate.getDate() - 6);
    startDate = startOfDay(s);
    label = 'Last 7 Days';
  } else if (preset === '30d') {
    const s = new Date(nowDate);
    s.setDate(nowDate.getDate() - 29);
    startDate = startOfDay(s);
    label = 'Last 30 Days';
  } else if (preset === '90d') {
    const s = new Date(nowDate);
    s.setDate(nowDate.getDate() - 89);
    startDate = startOfDay(s);
    label = 'Last 90 Days';
  } else if (preset === 'custom' && customStart && customEnd) {
    const s = new Date(`${customStart}T00:00:00`);
    const e = new Date(`${customEnd}T23:59:59`);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= e) {
      startDate = s;
      endDate = e;
      label = `${customStart} to ${customEnd}`;
    } else {
      startDate = new Date(2025, 0, 1, 0, 0, 0, 0);
      label = 'All Time';
    }
  } else {
    startDate = new Date(2025, 0, 1, 0, 0, 0, 0);
    label = 'All Time';
  }

  return { startDate, endDate, label };
}

function buildDayKeys(startDate: Date, endDate: Date): string[] {
  const keys: string[] = [];
  const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const limit = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const spanDays = Math.ceil((limit.getTime() - cursor.getTime()) / 86400000);
  if (spanDays > 60) {
    cursor.setTime(limit.getTime() - 44 * 86400000);
  }
  let guard = 0;
  while (cursor <= limit && guard < 120) {
    keys.push(toLocalDayKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return keys;
}

function formatRelativeActiveDay(lastTsMs: number, nowMs: number): { label: string; days: number } {
  if (Number.isNaN(lastTsMs) || lastTsMs <= 0) return { label: 'no activity', days: 999 };
  const lastDay = toLocalDayKey(new Date(lastTsMs));
  const nowDay = toLocalDayKey(new Date(nowMs));
  if (lastDay === nowDay) return { label: 'active today', days: 0 };
  const diffDays = Math.max(1, Math.floor((nowMs - lastTsMs) / 86400000));
  if (diffDays === 1) return { label: '1d ago', days: 1 };
  return { label: `${diffDays}d ago`, days: diffDays };
}

function normalizeDisplayState(shop: Shop): string {
  const region = resolveShopAdRegion(shop);
  if (REGION_TO_STATE_LABEL[region]) return REGION_TO_STATE_LABEL[region];
  const raw = String(shop.state || '').trim();
  return raw || '—';
}

export function buildCounterOverviewSummary(
  input: CounterIntelligenceInput,
  referenceNow?: Date
): CounterOverviewSummary {
  const now = referenceNow || new Date();
  const nowMs = now.getTime();
  const { startDate, endDate, label: rangeLabel } = resolveDateBounds(
    input.rangePreset,
    input.customStart,
    input.customEnd,
    now
  );
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const useWindowFilter = input.rangePreset !== 'all_time';

  const testIds = input.testAccountIds || new Set<string>();
  const testPhoneSet = new Set<string>(input.testPhoneNumbers || []);

  // Exclude all test/demo shops strictly
  const liveShops = (input.shops || []).filter((shop) => {
    if (!shop?.id) return false;
    if (isExcludedDemoShopName(shop.name)) return false;
    const ownerName = resolveShopOwnerName(shop, input.profiles, input.shopMembers, input.bills);
    if (isShopTestAccount(shop, testIds, ownerName, testPhoneSet)) return false;
    return true;
  });
  const liveShopIdSet = new Set(liveShops.map((s) => s.id));
  const belongToLive = (sid?: string | null) => Boolean(sid && liveShopIdSet.has(sid));

  const groupByShop = <T extends { shop_id?: string | null }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    rows.forEach((r) => {
      if (!r?.shop_id || !liveShopIdSet.has(r.shop_id)) return;
      const list = map.get(r.shop_id) || [];
      list.push(r);
      map.set(r.shop_id, list);
    });
    return map;
  };

  const allLiveBills = (input.bills || []).filter((b) => belongToLive(b.shop_id));
  const validBills = allLiveBills.filter(
    (b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
  );
  const cancelledBillsCount = allLiveBills.filter(
    (b) => (b.is_cancelled || b.is_deleted || b.status === 'cancelled' || b.status === 'deleted') &&
      (!useWindowFilter || inWindow(b.issued_at || b.created_at, startMs, endMs))
  ).length;

  const billsByShop = groupByShop(validBills);
  const paymentsByShop = groupByShop(input.payments || []);
  const customersByShop = groupByShop(input.customers || []);
  const staffByShop = groupByShop(input.staff || []);
  const membersByShop = groupByShop(input.shopMembers || []);
  const menuItemsByShop = groupByShop(input.auxiliary.menuItems || []);
  const categoriesByShop = groupByShop(input.auxiliary.menuCategories || []);
  const expensesByShop = groupByShop(input.auxiliary.expenses || []);
  const vendorsByShop = groupByShop(input.auxiliary.vendors || []);
  const cashByShop = groupByShop(input.auxiliary.cashSessions || []);
  const pendingByShop = groupByShop(input.auxiliary.pendingPayments || []);
  const tokensByShop = groupByShop(input.auxiliary.deviceTokens || []);

  // Real bill_items count in window (mapped via live bills)
  const validBillIdSet = new Set(
    validBills
      .filter((b) => !useWindowFilter || inWindow(b.issued_at || b.created_at, startMs, endMs))
      .map((b) => b.id)
  );
  const totalBillItemsInRange = (input.auxiliary.billItems || []).filter(
    (bi) => bi?.bill_id && validBillIdSet.has(bi.bill_id)
  ).length;

  const activePushDevicesCount = (input.auxiliary.deviceTokens || []).filter(
    (tk) => tk?.is_active !== false && belongToLive(tk?.shop_id)
  ).length;

  // Daily activity & payment mode accumulators
  const dayActiveShops = new Map<string, Set<string>>();
  const dayInteractions = new Map<string, number>();
  const paymentModeCounts = new Map<string, number>();

  const bumpDay = (ts?: string | null, shopId?: string | null) => {
    if (!ts || !shopId || !liveShopIdSet.has(shopId)) return;
    const ms = parseTimestamp(ts);
    if (Number.isNaN(ms)) return;
    if (useWindowFilter && (ms < startMs || ms > endMs)) return;
    const dk = toLocalDayKey(new Date(ms));
    if (!dk) return;
    if (!dayActiveShops.has(dk)) dayActiveShops.set(dk, new Set());
    dayActiveShops.get(dk)!.add(shopId);
    dayInteractions.set(dk, (dayInteractions.get(dk) || 0) + 1);
  };

  const inPeriodOrAll = (ts?: string | null) => (!useWindowFilter ? true : inWindow(ts, startMs, endMs));

  const profilesOut: ShopOverviewProfile[] = liveShops.map((shop) => {
    const sBillsAll = billsByShop.get(shop.id) || [];
    const sPaymentsAll = paymentsByShop.get(shop.id) || [];
    const sCustomersAll = customersByShop.get(shop.id) || [];
    const sMenuAll = menuItemsByShop.get(shop.id) || [];
    const sCatsAll = categoriesByShop.get(shop.id) || [];
    const sExpensesAll = expensesByShop.get(shop.id) || [];
    const sVendorsAll = vendorsByShop.get(shop.id) || [];
    const sCashAll = cashByShop.get(shop.id) || [];
    const sPendingAll = pendingByShop.get(shop.id) || [];
    const sTokensAll = tokensByShop.get(shop.id) || [];
    const sStaff = staffByShop.get(shop.id) || [];
    const sMembers = membersByShop.get(shop.id) || [];

    const sBills = sBillsAll.filter((b) => inPeriodOrAll(b.issued_at || b.created_at));
    const sPayments = sPaymentsAll.filter((p) => inPeriodOrAll(p.paid_at || p.created_at));
    const sCustomers = sCustomersAll.filter((c) => inPeriodOrAll(c.created_at));
    const sExpenses = sExpensesAll.filter((ex) => inPeriodOrAll(ex.created_at || ex.expense_date));
    const sVendors = sVendorsAll.filter((v) => inPeriodOrAll(v.created_at));
    const sCash = sCashAll.filter((cs) => inPeriodOrAll(cs.opened_at || cs.created_at));
    const sPending = sPendingAll.filter((pp) => inPeriodOrAll(pp.created_at || pp.settled_at));

    const sCustomMenu = sMenuAll.filter(
      (m) => inPeriodOrAll(m.created_at) && isNonSeededRecord(m.created_at, m.updated_at, shop.created_at)
    );
    const sCustomCats = sCatsAll.filter(
      (c) => inPeriodOrAll(c.created_at) && isNonSeededRecord(c.created_at, null, shop.created_at)
    );

    // Track payment mode breakdown strictly from real bills
    sBills.forEach((b) => {
      const modeRaw = String(b.payment_mode || 'CASH').trim().toUpperCase();
      const label =
        modeRaw.includes('UPI') || modeRaw.includes('GPAY')
          ? 'UPI / GPay'
          : modeRaw.includes('CARD')
          ? 'Card'
          : modeRaw.includes('SPLIT')
          ? 'Split'
          : modeRaw.includes('PEND') || modeRaw.includes('CREDIT')
          ? 'Pending / Credit'
          : 'Cash';
      paymentModeCounts.set(label, (paymentModeCounts.get(label) || 0) + 1);
    });

    // Record daily real merchant activity points
    sBills.forEach((b) => bumpDay(b.issued_at || b.created_at, shop.id));
    sPayments.forEach((p) => bumpDay(p.paid_at || p.created_at, shop.id));
    sCustomers.forEach((c) => bumpDay(c.created_at, shop.id));
    sCustomMenu.forEach((m) => bumpDay(m.created_at, shop.id));
    sExpenses.forEach((ex) => bumpDay(ex.created_at || ex.expense_date, shop.id));
    sCash.forEach((cs) => bumpDay(cs.opened_at || cs.created_at, shop.id));
    sPending.forEach((pp) => bumpDay(pp.created_at, shop.id));

    const totalRevenue = sBills.reduce(
      (acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
      0
    );

    const printerEnabled = Boolean(shop.printer_enabled || (shop.printer_name && shop.printer_name.trim()));
    const gstEnabled = Boolean(
      shop.gst_enabled ||
        (shop.gst_rate && shop.gst_rate > 0) ||
        (shop.gst_number && shop.gst_number.trim()) ||
        (shop.gstin && shop.gstin.trim())
    );
    const tableManagementEnabled = Boolean((shop as any).table_management_enabled);
    const hasLogo = Boolean((shop.logo_url && shop.logo_url.trim()) || (shop.logo_path && shop.logo_path.trim()));
    const hasUpi = Boolean((shop as any).upi_id && String((shop as any).upi_id).trim().length > 0);
    const hasCustomPrefix = Boolean(
      shop.invoice_prefix && shop.invoice_prefix.trim() && shop.invoice_prefix.trim() !== 'INV'
    );
    const hasProfileSetup = Boolean(
      hasLogo ||
        hasUpi ||
        printerEnabled ||
        gstEnabled ||
        tableManagementEnabled ||
        shop.round_off_enabled ||
        shop.daily_backup_enabled ||
        hasCustomPrefix
    );

    const settledDuesCount = sPending.filter(
      (p) => Boolean(p.is_settled || p.is_cleared) || String(p.status || '').toLowerCase() === 'settled'
    ).length;
    const pendingDuesCount = sPending.length;
    const staffCount = Math.max(sStaff.length, sMembers.length);
    const extraStaffCount = Math.max(0, staffCount - 1);

    // 8 real Counter365 product areas (strictly real non-seeded merchant activity)
    const areas = [
      sBills.length > 0,
      sPayments.length > 0,
      sCustomMenu.length > 0 || sCustomCats.length > 0,
      sCustomers.length > 0,
      sExpenses.length > 0,
      sVendors.length > 0,
      sCash.length > 0,
      printerEnabled || gstEnabled || tableManagementEnabled || hasLogo || hasUpi,
    ];
    const areasUsed = areas.filter(Boolean).length;
    const totalAreas = 8;

    const featureFlags = [
      sBills.length > 0,
      sPayments.length > 0,
      sCustomMenu.length > 0,
      sCustomCats.length > 0,
      sCustomers.length > 0,
      pendingDuesCount > 0,
      settledDuesCount > 0,
      sExpenses.length > 0,
      sVendors.length > 0,
      sCash.length > 0,
      extraStaffCount > 0,
      printerEnabled,
      gstEnabled,
      tableManagementEnabled,
      hasLogo,
      Boolean(shop.round_off_enabled || shop.daily_backup_enabled || hasUpi),
    ];
    const featuresTried = featureFlags.filter(Boolean).length;
    const totalFeatures = featureFlags.length;

    // Strictly real non-seeded merchant database actions (zero synthetic multipliers)
    const totalInteractions =
      sBills.length +
      sPayments.length +
      sCustomers.length +
      sCustomMenu.length +
      sCustomCats.length +
      sExpenses.length +
      sVendors.length +
      sCash.length +
      pendingDuesCount;

    // Last active timestamp strictly from genuine merchant actions/device heartbeats
    const tsCandidates: number[] = [];
    const pushTs = (ts?: string | null) => {
      const ms = parseTimestamp(ts);
      if (!Number.isNaN(ms)) tsCandidates.push(ms);
    };
    pushTs(shop.created_at);
    pushTs(shop.updated_at);
    sBillsAll.forEach((b) => pushTs(b.issued_at || b.created_at));
    sPaymentsAll.forEach((p) => pushTs(p.paid_at || p.created_at));
    sCustomersAll.forEach((c) => pushTs(c.created_at));
    sExpensesAll.forEach((ex) => pushTs(ex.created_at || ex.expense_date));
    sVendorsAll.forEach((v) => pushTs(v.created_at));
    sCashAll.forEach((cs) => pushTs(cs.closed_at || cs.opened_at || cs.created_at));
    sPendingAll.forEach((pp) => pushTs(pp.settled_at || pp.created_at));
    sTokensAll.forEach((tk) => pushTs(tk.last_seen_at || tk.created_at));

    const lastActiveMs = tsCandidates.length > 0 ? Math.max(...tsCandidates) : parseTimestamp(shop.created_at);
    const lastActiveAt = !Number.isNaN(lastActiveMs) ? new Date(lastActiveMs).toISOString() : shop.created_at;
    const { label: lastActiveLabel, days: daysSinceActive } = formatRelativeActiveDay(lastActiveMs, nowMs);

    const subState = getShopSubscriptionState(shop.id, input.subscriptions || [], shop, input.payments || []);
    const isPro = subState === 'active';
    const freeLimit = shop.free_sales_limit ?? 100;
    const allTimeBillsCount = sBillsAll.length;

    let statusTier: ShopOverviewProfile['statusTier'] = 'moderate';
    let statusLabel = 'MODERATE';
    if (!isPro && allTimeBillsCount >= Math.max(70, Math.round(freeLimit * 0.7)) && allTimeBillsCount < freeLimit + 20) {
      statusTier = 'nearing_limit';
      statusLabel = `NEARING ${freeLimit} ORDERS`;
    } else if (allTimeBillsCount < 5 || daysSinceActive >= 30) {
      statusTier = 'rarely_active';
      statusLabel = 'RARELY ACTIVE';
    } else if (daysSinceActive <= 7 && (allTimeBillsCount >= 10 || totalInteractions >= 15)) {
      statusTier = 'active';
      statusLabel = 'ACTIVE';
    }

    const progressSegments =
      totalInteractions === 0 ? 0 : areasUsed >= 7 ? 4 : areasUsed >= 5 ? 3 : areasUsed >= 3 ? 2 : 1;

    const featureTags: CounterCapabilityId[] = [];
    if (sBills.length > 0) featureTags.push('sales_invoices');
    if (sCustomMenu.length > 0 || sCustomCats.length > 0) featureTags.push('menu_catalog');
    if (sExpenses.length > 0) featureTags.push('expenses');
    if (sVendors.length > 0) featureTags.push('vendors');
    if (sCash.length > 0) featureTags.push('cash_sessions');
    if (printerEnabled) featureTags.push('thermal_printer');
    if (gstEnabled) featureTags.push('gst_billing');
    if (tableManagementEnabled) featureTags.push('table_management');
    if (sCustomers.length > 0 || pendingDuesCount > 0) featureTags.push('customers_crm');
    if (extraStaffCount > 0) featureTags.push('team_staff');
    if (hasProfileSetup) featureTags.push('shop_profile');

    const flowSteps: ShopOverviewFlowStep[] = [
      { label: 'Custom Menu', count: sCustomMenu.length, unit: 'items', completed: sCustomMenu.length > 0 },
      { label: 'Customers', count: sCustomers.length, unit: 'added', completed: sCustomers.length > 0 },
      { label: 'POS Bills', count: sBills.length, unit: 'bills', completed: sBills.length > 0 },
      { label: 'Payments', count: sPayments.length, unit: 'paid', completed: sPayments.length > 0 },
    ];

    const whereTheySpendTime: ShopOverviewBarItem[] = [
      { label: 'POS & Bills', count: sBills.length + sPayments.length },
      { label: 'Custom Menu', count: sCustomMenu.length + sCustomCats.length },
      { label: 'Customers & Dues', count: sCustomers.length + pendingDuesCount },
      { label: 'Expenses', count: sExpenses.length },
      { label: 'Cash Register', count: sCash.length },
      { label: 'Vendors & Staff', count: sVendors.length + extraStaffCount },
    ].sort((a, b) => b.count - a.count);

    const topActions: ShopOverviewBarItem[] = [
      { label: 'Bill created', count: sBills.length },
      { label: 'Payment collected', count: sPayments.length },
      { label: 'Menu item added', count: sCustomMenu.length },
      { label: 'Customer added', count: sCustomers.length },
      { label: 'Expense logged', count: sExpenses.length },
      { label: 'Cash session', count: sCash.length },
      ...(pendingDuesCount > 0 ? [{ label: 'Pending credit', count: pendingDuesCount }] : []),
      ...(sVendors.length > 0 ? [{ label: 'Vendor added', count: sVendors.length }] : []),
    ]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const rawShopName = (shop.name || '').trim();
    const ownerName = resolveShopOwnerName(shop, input.profiles, input.shopMembers, sBillsAll) || '—';

    return {
      shopId: shop.id,
      shop,
      shopName: rawShopName || 'Unnamed Shop',
      shopType: (shop as any).shop_type || (shop as any).business_type || 'Retail / POS',
      initial: (rawShopName || ownerName || 'S').charAt(0).toUpperCase(),
      ownerName,
      phone: shop.phone || '—',
      city: shop.city || '—',
      state: normalizeDisplayState(shop),
      joinedAt: shop.created_at,
      lastActiveAt,
      lastActiveLabel,
      daysSinceActive,
      totalInteractions,
      billsCount: sBills.length,
      allTimeBillsCount,
      totalRevenue,
      paymentsCount: sPayments.length,
      customersCount: sCustomers.length,
      menuItemsCount: sCustomMenu.length,
      categoriesCount: sCustomCats.length,
      expensesCount: sExpenses.length,
      vendorsCount: sVendors.length,
      cashSessionsCount: sCash.length,
      pendingDuesCount,
      settledDuesCount,
      staffCount,
      extraStaffCount,
      printerEnabled,
      gstEnabled,
      tableManagementEnabled,
      areasUsed,
      totalAreas,
      featuresTried,
      totalFeatures,
      progressSegments,
      statusTier,
      statusLabel,
      isPro,
      subState,
      flowSteps,
      whereTheySpendTime,
      topActions,
      featureTags,
      sectionUsage: {
        billsCount: sBills.length,
        paymentsCount: sPayments.length,
        menuItemsCount: sCustomMenu.length,
        categoriesCount: sCustomCats.length,
        customersCount: sCustomers.length,
        vendorsCount: sVendors.length,
        expensesCount: sExpenses.length,
        cashSessionsCount: sCash.length,
        pendingDuesCount,
        printerConfigured: printerEnabled ? 1 : 0,
        gstConfigured: gstEnabled ? 1 : 0,
        tableConfigured: tableManagementEnabled ? 1 : 0,
      },
    };
  });

  profilesOut.sort(
    (a, b) =>
      b.lastActiveAt.localeCompare(a.lastActiveAt) || b.totalInteractions - a.totalInteractions
  );

  const statesSet = new Set<string>();
  profilesOut.forEach((p) => {
    if (p.state && p.state !== '—') statesSet.add(p.state);
  });

  const dayKeys = buildDayKeys(startDate, endDate);
  const usageTrend: CounterUsageTrendPoint[] = dayKeys.map((dk) => ({
    dateKey: dk,
    label: formatDayShort(dk),
    dau: (dayActiveShops.get(dk) || new Set()).size,
    interactions: dayInteractions.get(dk) || 0,
  }));

  const totalRangeBills = profilesOut.reduce((acc, p) => acc + p.billsCount, 0);
  const totalRangeRevenue = profilesOut.reduce((acc, p) => acc + p.totalRevenue, 0);

  const paymentModeBreakdown: CounterBreakdownRow[] = Array.from(paymentModeCounts.entries())
    .map(([label, count]) => ({
      label,
      count,
      pct: totalRangeBills > 0 ? Math.round((count / totalRangeBills) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    rangeLabel,
    profiles: profilesOut,
    totalShops: profilesOut.length,
    activeHealthyCount: profilesOut.filter((p) => p.statusTier === 'active').length,
    nearingLimitCount: profilesOut.filter((p) => p.statusTier === 'nearing_limit').length,
    rarelyActiveCount: profilesOut.filter((p) => p.statusTier === 'rarely_active').length,
    moderateCount: profilesOut.filter((p) => p.statusTier === 'moderate').length,
    totalInteractionsAll: profilesOut.reduce((acc, p) => acc + p.totalInteractions, 0),
    availableStates: Array.from(statesSet).sort(),
    usageTrend,
    paymentModeBreakdown,
    platformSummary: {
      totalBills: totalRangeBills,
      totalRevenue: totalRangeRevenue,
      totalBillItems: totalBillItemsInRange,
      activePushDevices: activePushDevicesCount,
      cancelledBills: cancelledBillsCount,
      overallStatus: totalRangeBills > 0 ? 'verified_healthy' : 'insufficient_data',
      statusSummary: `${profilesOut.length} live Counter365 shop(s) · ${totalRangeBills.toLocaleString('en-IN')} valid bills in ${rangeLabel}.`,
    },
  };
}
