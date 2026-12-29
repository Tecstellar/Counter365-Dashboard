import {
  Bill,
  Customer,
  MenuItem,
  Profile,
  Shop,
  ShopMember,
} from '../types/database';
import { PRODUCT_ANALYTICS_CONFIG } from '../config/productAnalyticsConfig';
import { resolveSubscriptionRupees } from '../constants/subscriptionPricing';
import { isPaidSubscriptionRecord } from './subscriptionStatus';

export const COUNTER365_LAUNCH_YEAR = 2026;
export const COUNTER365_LAUNCH_MONTH_INDEX = 9; // October (0-indexed)
export const COUNTER365_LAUNCH_YM = '2026-10';

export interface MonthlyRevenuePoint {
  ym: string;
  year: number;
  monthIndex: number;
  label: string;
  shortLabel: string;
  subscriptionRevenue: number;
  billedGmv: number;
  paidSubsCount: number;
  billsCount: number;
  isCurrent: boolean;
}

export interface ShopOnboardingClassification {
  onboardedActive: Shop[];
  onboardedIdle: Shop[];
  incompleteShops: Shop[];
  unlinkedProfiles: Profile[];
}

export interface ShopScoreResult {
  shop: Shop;
  score: number;
  bucketId: 'highly_engaged' | 'moderately_engaged' | 'at_risk' | 'inactive';
  daysSinceActivity: number;
  billsCount: number;
}

export function normalizePhone10Digits(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

export function toIstDateKeySafe(input?: string | Date | null): string {
  if (!input) return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch {
    return '';
  }
}

export function toIstYearMonthSafe(input?: string | Date | null): string | null {
  const key = toIstDateKeySafe(input);
  return key && key.length >= 7 ? key.slice(0, 7) : null;
}

export function isValidBillRecord(b: Bill): boolean {
  return (
    !b.is_cancelled &&
    !b.is_deleted &&
    b.status !== 'cancelled' &&
    b.status !== 'deleted'
  );
}

export function resolveBillRupees(b: Bill): number {
  if (typeof b.total_amount === 'number' && !Number.isNaN(b.total_amount)) {
    return Number(b.total_amount);
  }
  const parsed = Number(b.total_amount);
  if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  if (typeof b.total_minor === 'number' && !Number.isNaN(b.total_minor)) {
    return b.total_minor / 100;
  }
  return 0;
}

/**
 * Resolves the authoritative Counter365 launch YYYY-MM, anchored at or after October 2026
 * so charts and dropdowns never render empty pre-launch months (Jan-Sep 2026).
 */
export function resolveAppLaunchYm(
  shops: Array<{ created_at?: string | null }> = [],
  subscriptions: Array<{ created_at?: string | null; subscription_start_at?: string | null; current_period_start?: string | null }> = []
): string {
  let earliestPostLaunch: string | null = null;
  const consider = (raw?: string | null) => {
    const ym = toIstYearMonthSafe(raw);
    if (!ym || ym < COUNTER365_LAUNCH_YM) return;
    if (!earliestPostLaunch || ym < earliestPostLaunch) {
      earliestPostLaunch = ym;
    }
  };
  shops.forEach((s) => consider(s.created_at));
  subscriptions.forEach((s) => {
    consider(s.current_period_start || s.subscription_start_at || s.created_at);
  });
  return earliestPostLaunch || COUNTER365_LAUNCH_YM;
}

export function getAvailableLaunchYears(launchYm: string, referenceNow: Date = new Date()): number[] {
  const launchYear = Math.max(COUNTER365_LAUNCH_YEAR, Number(launchYm.slice(0, 4)) || COUNTER365_LAUNCH_YEAR);
  const currentYm = toIstYearMonthSafe(referenceNow) || launchYm;
  const currentYear = Math.max(launchYear, Number(currentYm.slice(0, 4)) || launchYear);
  const years: number[] = [];
  for (let y = currentYear; y >= launchYear; y -= 1) {
    years.push(y);
  }
  return years;
}

export function getLaunchBoundedMonthsForYear(
  year: number,
  launchYm: string = COUNTER365_LAUNCH_YM,
  referenceNow: Date = new Date()
): Array<{ monthIndex: number; value: string; label: string; ym: string }> {
  const launchY = Math.max(COUNTER365_LAUNCH_YEAR, Number(launchYm.slice(0, 4)) || COUNTER365_LAUNCH_YEAR);
  const launchM =
    Number(launchYm.slice(5, 7)) - 1 >= 0
      ? Number(launchYm.slice(5, 7)) - 1
      : COUNTER365_LAUNCH_MONTH_INDEX;

  const nowYm = toIstYearMonthSafe(referenceNow) || launchYm;
  const nowY = Number(nowYm.slice(0, 4)) || launchY;
  const nowM = (Number(nowYm.slice(5, 7)) || 12) - 1;

  const startIdx = year === launchY ? launchM : year > launchY ? 0 : 12;
  const endIdx = year === nowY ? nowM : year < nowY ? 11 : -1;

  const out: Array<{ monthIndex: number; value: string; label: string; ym: string }> = [];
  for (let idx = startIdx; idx <= endIdx; idx += 1) {
    if (idx < 0 || idx > 11) continue;
    const label = new Date(year, idx, 1).toLocaleDateString('en-IN', { month: 'short' });
    const value = String(idx + 1).padStart(2, '0');
    out.push({
      monthIndex: idx,
      value,
      label,
      ym: `${year}-${value}`,
    });
  }
  return out;
}

export function isActivePaidSubscriptionForRevenue(sub: any): boolean {
  if (!isPaidSubscriptionRecord(sub)) return false;
  const status = String(sub?.status || '').toLowerCase().trim();
  const isPaidStatus = status === 'active' || status === 'paid' || status === 'completed' || status === 'success';
  return isPaidStatus && resolveSubscriptionRupees(sub) > 0;
}

export function buildLaunchMonthlyRevenueSeries(params: {
  shops?: Shop[];
  subscriptions?: any[];
  bills?: Bill[];
  filterYear?: number | null;
  referenceNow?: Date;
}): MonthlyRevenuePoint[] {
  const {
    shops = [],
    subscriptions = [],
    bills = [],
    filterYear = null,
    referenceNow = new Date(),
  } = params;

  const launchYm = resolveAppLaunchYm(shops, subscriptions);
  const nowYm = toIstYearMonthSafe(referenceNow) || launchYm;
  const launchY = Number(launchYm.slice(0, 4)) || COUNTER365_LAUNCH_YEAR;
  const nowY = Math.max(launchY, Number(nowYm.slice(0, 4)) || launchY);

  const years = filterYear ? [filterYear] : [];
  if (!filterYear) {
    for (let y = launchY; y <= nowY; y += 1) years.push(y);
  }

  const slots: Array<{ year: number; monthIndex: number; label: string; ym: string }> = [];
  years.forEach((yr) => {
    getLaunchBoundedMonthsForYear(yr, launchYm, referenceNow).forEach((m) => {
      slots.push({ year: yr, monthIndex: m.monthIndex, label: m.label, ym: m.ym });
    });
  });

  const subRevByYm = new Map<string, { revenue: number; count: number }>();
  subscriptions.forEach((s) => {
    if (!isActivePaidSubscriptionForRevenue(s)) return;
    const rawDate = s.current_period_start || s.subscription_start_at || s.subscription_start_date || s.created_at;
    const ym = toIstYearMonthSafe(rawDate);
    if (!ym) return;
    const prev = subRevByYm.get(ym) || { revenue: 0, count: 0 };
    subRevByYm.set(ym, {
      revenue: prev.revenue + resolveSubscriptionRupees(s),
      count: prev.count + 1,
    });
  });

  const gmvByYm = new Map<string, { gmv: number; count: number }>();
  bills.forEach((b) => {
    if (!isValidBillRecord(b)) return;
    const rawDate = (b as any).issued_at || b.completed_at || b.created_at;
    const ym = toIstYearMonthSafe(rawDate);
    if (!ym) return;
    const prev = gmvByYm.get(ym) || { gmv: 0, count: 0 };
    gmvByYm.set(ym, {
      gmv: prev.gmv + resolveBillRupees(b),
      count: prev.count + 1,
    });
  });

  return slots.map((slot) => {
    const subBucket = subRevByYm.get(slot.ym) || { revenue: 0, count: 0 };
    const gmvBucket = gmvByYm.get(slot.ym) || { gmv: 0, count: 0 };
    const showYr = nowY > launchY && !filterYear;
    const displayLabel = showYr
      ? `${slot.label} '${String(slot.year).slice(-2)}`
      : slot.label;

    return {
      ym: slot.ym,
      year: slot.year,
      monthIndex: slot.monthIndex,
      label: displayLabel,
      shortLabel: slot.label,
      subscriptionRevenue: Math.round(subBucket.revenue),
      billedGmv: Math.round(gmvBucket.gmv),
      paidSubsCount: subBucket.count,
      billsCount: gmvBucket.count,
      isCurrent: slot.ym === nowYm,
    };
  });
}

export function isShopOnboardingIncomplete(shop: Shop): boolean {
  const n = String(shop.name || '').trim();
  const owner = String((shop as any).owner_name || '').trim();
  const city = String(shop.city || '').trim();
  const state = String(shop.state || '').trim();
  const phone10 = normalizePhone10Digits(shop.phone);
  const isPlaceholderName = !n || /^(ts|cs)\d{6,}$/i.test(n);
  return (
    isPlaceholderName ||
    phone10.length < 10 ||
    (!city && !state) ||
    (!owner && isPlaceholderName)
  );
}

/**
 * Classifies registered shops and unlinked authenticated profiles into:
 * - Onboarded & active (profile complete + created >= 1 valid bill)
 * - Onboarded & idle (profile complete + 0 valid bills)
 * - Onboarding pending (shops missing core details + authenticated profiles with no shop)
 */
export function classifyCustomerOnboarding(params: {
  shops: Shop[];
  validBills: Bill[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
}): ShopOnboardingClassification {
  const { shops, validBills, profiles = [], shopMembers = [] } = params;
  const billsByShop = new Map<string, number>();
  validBills.forEach((b) => {
    if (b.shop_id) {
      billsByShop.set(b.shop_id, (billsByShop.get(b.shop_id) || 0) + 1);
    }
  });

  const onboardedActive: Shop[] = [];
  const onboardedIdle: Shop[] = [];
  const incompleteShops: Shop[] = [];

  const linkedShopPhones = new Set<string>();
  const linkedProfileIds = new Set<string>();

  shops.forEach((s) => {
    const p10 = normalizePhone10Digits(s.phone);
    if (p10.length === 10) linkedShopPhones.add(p10);
    if (s.owner_profile_id) linkedProfileIds.add(s.owner_profile_id);
    if ((s as any).owner_id) linkedProfileIds.add((s as any).owner_id);

    if (isShopOnboardingIncomplete(s)) {
      incompleteShops.push(s);
    } else if ((billsByShop.get(s.id) || 0) > 0) {
      onboardedActive.push(s);
    } else {
      onboardedIdle.push(s);
    }
  });

  shopMembers.forEach((m: any) => {
    if (m?.user_id) linkedProfileIds.add(m.user_id);
    if (m?.profile_id) linkedProfileIds.add(m.profile_id);
  });

  const unlinkedProfiles = profiles.filter((p) => {
    if (!p?.id || linkedProfileIds.has(p.id)) return false;
    const p10 = normalizePhone10Digits(p.phone);
    if (p10.length === 10 && linkedShopPhones.has(p10)) return false;
    return true;
  });

  return {
    onboardedActive,
    onboardedIdle,
    incompleteShops,
    unlinkedProfiles,
  };
}

/**
 * Exhaustive, mutually exclusive split between Active Users and Rarely Active
 * so `active.length + rarelyActive.length === shops.length`.
 */
export function partitionShopActivity(params: {
  shops: Shop[];
  billsCountByShop: Map<string, number>;
  activityCountByShop: Map<string, number>;
  lastActiveMsByShop: Map<string, number>;
  useWindowOnly?: boolean;
  referenceNowMs?: number;
}): { active: Shop[]; rarelyActive: Shop[] } {
  const {
    shops,
    billsCountByShop,
    activityCountByShop,
    lastActiveMsByShop,
    useWindowOnly = false,
    referenceNowMs = Date.now(),
  } = params;

  const thirtyDaysAgoMs = referenceNowMs - 30 * 86400000;
  const active: Shop[] = [];
  const rarelyActive: Shop[] = [];

  shops.forEach((s) => {
    const billsCnt = billsCountByShop.get(s.id) || 0;
    const actCnt = activityCountByShop.get(s.id) || 0;
    const lastMs = lastActiveMsByShop.get(s.id) || 0;
    const hasRecentSignal = useWindowOnly ? true : lastMs >= thirtyDaysAgoMs;

    if ((billsCnt >= 2 || (billsCnt >= 1 && actCnt >= 2)) && hasRecentSignal) {
      active.push(s);
    } else {
      rarelyActive.push(s);
    }
  });

  return { active, rarelyActive };
}

/**
 * Computes 0-100 Customer Engagement Scores using the exact scoring weights in
 * `PRODUCT_ANALYTICS_CONFIG.engagementScoring`.
 */
export function computeCustomerScoreResults(params: {
  shops: Shop[];
  validBills: Bill[];
  menuItems?: MenuItem[];
  customers?: Customer[];
  referenceNowMs?: number;
}): ShopScoreResult[] {
  const {
    shops,
    validBills,
    menuItems = [],
    customers = [],
    referenceNowMs = Date.now(),
  } = params;

  const billsByShop = new Map<string, Bill[]>();
  validBills.forEach((b) => {
    if (!b.shop_id) return;
    const list = billsByShop.get(b.shop_id) || [];
    list.push(b);
    billsByShop.set(b.shop_id, list);
  });

  const menuByShop = new Map<string, number>();
  menuItems.forEach((m) => {
    if (m.shop_id) menuByShop.set(m.shop_id, (menuByShop.get(m.shop_id) || 0) + 1);
  });

  const custByShop = new Map<string, number>();
  customers.forEach((c) => {
    if (c.shop_id) custByShop.set(c.shop_id, (custByShop.get(c.shop_id) || 0) + 1);
  });

  return shops.map((s) => {
    const sBills = billsByShop.get(s.id) || [];
    let lastMs = s.created_at ? new Date(s.created_at).getTime() : referenceNowMs;
    if (Number.isNaN(lastMs)) lastMs = referenceNowMs;
    sBills.forEach((b) => {
      const t = new Date((b as any).issued_at || b.completed_at || b.created_at || 0).getTime();
      if (!Number.isNaN(t) && t > lastMs) lastMs = t;
    });

    const daysSinceActivity = Math.max(0, Math.floor((referenceNowMs - lastMs) / 86400000));

    let recencyScore = 0;
    for (const rule of PRODUCT_ANALYTICS_CONFIG.engagementScoring.recencyRules) {
      if (daysSinceActivity <= rule.maxDays) {
        recencyScore = rule.score;
        break;
      }
    }

    const eventVolume = sBills.length * 2 + (menuByShop.get(s.id) || 0) + (custByShop.get(s.id) || 0);
    let frequencyScore = 0;
    for (const rule of PRODUCT_ANALYTICS_CONFIG.engagementScoring.frequencyRules) {
      if (eventVolume >= rule.minEvents) {
        frequencyScore = rule.score;
        break;
      }
    }

    let coreActionScore = 0;
    for (const rule of PRODUCT_ANALYTICS_CONFIG.engagementScoring.coreActionRules) {
      if (sBills.length >= rule.minActions) {
        coreActionScore = rule.score;
        break;
      }
    }

    const score = Math.min(100, recencyScore + frequencyScore + coreActionScore);
    const bucketId: ShopScoreResult['bucketId'] =
      score >= 70
        ? 'highly_engaged'
        : score >= 40
        ? 'moderately_engaged'
        : score >= 15
        ? 'at_risk'
        : 'inactive';

    return {
      shop: s,
      score,
      bucketId,
      daysSinceActivity,
      billsCount: sBills.length,
    };
  });
}
