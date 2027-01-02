export const LAUNCH_OFFER_DURATION_DAYS = 30;
export const BASE_MONTHLY_REGULAR_PRICE = 999;
export const BASE_MONTHLY_OFFER_PRICE = 499;

export type ManualPlanKey =
  | 'monthly'
  | 'pro'
  | 'quarterly'
  | '3_months'
  | '6_months'
  | '12_months'
  | '1_year'
  | 'free';

export interface CanonicalPlanConfig {
  key: 'monthly' | '3_months' | '6_months' | '12_months' | 'free';
  label: string;
  shortLabel: string;
  durationMonths: number;
  offerPrice: number; // Within 30 days of shop registration (Flat 50% Welcome Offer)
  regularPrice: number; // After 30 days of shop registration
  androidIntervalLabel: string;
}

/**
 * Authoritative Counter365 Lifetime Launch Offer pricing synced with mobile apps, Web, and Supabase:
 *   - 3 Months:  ₹1,499 (Previous ₹2,499) + 18% GST = ₹1,768.82
 *   - 6 Months:  ₹2,499 (Previous ₹5,499) + 18% GST = ₹2,948.82
 *   - 12 Months: ₹2,999 (Previous ₹5,999) + 18% GST = ₹3,538.82
 *   (No 30-day before/after eligibility split; applies lifetime to all shops.)
 */
export const COUNTER365_PLAN_CATALOG: Record<
  'monthly' | '3_months' | '6_months' | '12_months' | 'free',
  CanonicalPlanConfig
> = {
  monthly: {
    key: 'monthly',
    label: 'Monthly (1 Month)',
    shortLabel: 'Monthly (1 Month)',
    durationMonths: 1,
    offerPrice: 499,
    regularPrice: 999,
    androidIntervalLabel: '1 Month',
  },
  '3_months': {
    key: '3_months',
    label: 'Pro / Quarterly (3 Months)',
    shortLabel: '3 Months Pro',
    durationMonths: 3,
    offerPrice: 1499,
    regularPrice: 2499,
    androidIntervalLabel: '3 Months',
  },
  '6_months': {
    key: '6_months',
    label: 'Half Yearly (6 Months)',
    shortLabel: '6 Months Pro',
    durationMonths: 6,
    offerPrice: 2499,
    regularPrice: 5499,
    androidIntervalLabel: '6 Months',
  },
  '12_months': {
    key: '12_months',
    label: 'Annual (12 Months)',
    shortLabel: '12 Months Pro',
    durationMonths: 12,
    offerPrice: 2999,
    regularPrice: 5999,
    androidIntervalLabel: '12 Months',
  },
  free: {
    key: 'free',
    label: 'Free (Move back to Free — 100 Quota)',
    shortLabel: 'Free Plan',
    durationMonths: 0,
    offerPrice: 0,
    regularPrice: 0,
    androidIntervalLabel: 'lifetime',
  },
};

export function normalizeManualPlanKey(
  raw?: string | null
): 'monthly' | '3_months' | '6_months' | '12_months' | 'free' {
  const k = String(raw || '').trim().toLowerCase();
  if (k === 'free') return 'free';
  if (k === 'monthly' || k === '1_month' || k === '1m') return 'monthly';
  if (k === 'pro' || k === 'quarterly' || k === '3_months' || k === '3m') return '3_months';
  if (k === '6_months' || k === '6m' || k === 'half_yearly') return '6_months';
  if (k === '12_months' || k === '1_year' || k === '1y' || k === 'annual') return '12_months';
  return '3_months';
}

export function getPlanConfigByKey(planKey?: string | null): CanonicalPlanConfig {
  const normalized = normalizeManualPlanKey(planKey);
  return COUNTER365_PLAN_CATALOG[normalized];
}

export function isShopWithinLaunchOfferWindow(
  shopCreatedAt?: string | null,
  referenceNow: Date = new Date()
): {
  isEligible: boolean;
  daysSinceRegistration: number;
  daysRemaining: number;
  eligibleUntil: Date;
} {
  const createdTs = shopCreatedAt ? new Date(shopCreatedAt).getTime() : NaN;
  const elapsedMs = !isNaN(createdTs) ? Math.max(0, referenceNow.getTime() - createdTs) : 0;
  const daysSinceRegistration = Math.max(0, Math.floor(elapsedMs / 86400000));

  return {
    isEligible: true,
    daysSinceRegistration,
    daysRemaining: 0,
    eligibleUntil: new Date('2099-12-31T23:59:59.000Z'),
  };
}

export function getManualPlanAmount(planKey: string, _isOfferEligible: boolean = true): number {
  const cfg = getPlanConfigByKey(planKey);
  return cfg.offerPrice;
}

/**
 * Safely resolves INR rupee amount from either `amount` (rupees) or `amount_minor` (paise).
 */
export function resolveSubscriptionRupees(sub: any): number {
  if (!sub) return 0;
  if (typeof sub.amount === 'number' && !isNaN(sub.amount) && sub.amount >= 0) {
    if (sub.amount > 0) return Number(sub.amount);
  }
  const numericAmt = Number(sub.amount);
  if (!isNaN(numericAmt) && numericAmt > 0) {
    return numericAmt;
  }
  if (typeof sub.amount_minor === 'number' && !isNaN(sub.amount_minor) && sub.amount_minor > 0) {
    return Math.round(sub.amount_minor / 100);
  }
  return 0;
}
