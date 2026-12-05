import { Shop, Profile, ShopMember, Bill, Payment } from '../types/database';

export type SubscriptionBadgeState = 'active' | 'inactive' | 'never';

/**
 * Determines whether a subscription record represents a paid/Pro plan
 * (as opposed to the default Free tier with 0 paid amount).
 */
export function isPaidSubscriptionRecord(sub: any): boolean {
  if (!sub) return false;
  const plan = String(sub.plan || sub.plan_name || sub.plan_id || '').toLowerCase().trim();
  const planId = String(sub.plan_id || '').toLowerCase().trim();
  const amt = Number(sub.amount || 0);
  const amtMinor = Number(sub.amount_minor || 0);

  const isNamedPaidPlan =
    plan !== '' &&
    plan !== 'free' &&
    (plan.includes('pro') ||
      plan.includes('premium') ||
      plan.includes('monthly') ||
      plan.includes('annual') ||
      plan.includes('quarterly') ||
      plan.includes('half') ||
      plan.includes('year') ||
      plan.includes('3m') ||
      plan.includes('6m') ||
      plan.includes('1y') ||
      plan.includes('month') ||
      plan.includes('custom'));

  const isPaidPlanId = planId !== '' && planId !== 'free';
  return isNamedPaidPlan || isPaidPlanId || amt > 0 || amtMinor > 0;
}

/**
 * Determines whether a single subscription record is currently active and unexpired.
 */
export function isActiveSubscriptionRecord(sub: any): boolean {
  if (!isPaidSubscriptionRecord(sub)) return false;
  const status = String(sub.status || '').toLowerCase().trim();
  if (status !== 'active' && status !== 'paid' && status !== 'trialing') {
    return false;
  }
  const endStr =
    sub.subscription_end_date ||
    sub.current_period_end ||
    sub.subscription_end_at ||
    sub.expires_at;

  if (endStr) {
    const endTime = new Date(endStr).getTime();
    if (!isNaN(endTime) && endTime <= Date.now()) {
      return false;
    }
  }
  return true;
}

/**
 * Computes a shop's canonical subscription state:
 * - 'active': Has an active, non-expired paid subscription -> Green tick
 * - 'inactive': Had a paid subscription before (or expired/cancelled/churned sub) that is no longer active -> Red cross
 * - 'never': Free tier / never subscribed -> No icon
 */
export function getShopSubscriptionState(
  shopId: string | undefined | null,
  subscriptions: any[] = [],
  shop?: Shop | null,
  payments: Payment[] = []
): SubscriptionBadgeState {
  const idSet = new Set<string>();
  if (shopId) idSet.add(shopId);
  if (shop?.id) idSet.add(shop.id);
  if (shop?.duplicate_ids && Array.isArray(shop.duplicate_ids)) {
    shop.duplicate_ids.forEach((id) => {
      if (id) idSet.add(id);
    });
  }

  if (idSet.size === 0) return 'never';

  const matchingSubs = (subscriptions || []).filter((s: any) => s && idSet.has(s.shop_id));

  // 1. Check for any currently active paid subscription
  if (matchingSubs.some(isActiveSubscriptionRecord)) {
    return 'active';
  }

  // 2. Check for any historical or explicitly inactive/expired subscription
  const hasInactivePaidSub = matchingSubs.some((sub: any) => {
    const status = String(sub.status || '').toLowerCase().trim();
    const isStoppedStatus =
      status === 'expired' ||
      status === 'cancelled' ||
      status === 'canceled' ||
      status === 'past_due' ||
      status === 'inactive';

    if (isPaidSubscriptionRecord(sub)) {
      // It is a paid record, and didn't pass isActiveSubscriptionRecord => inactive/expired
      return true;
    }

    // Even if plan_id was overwritten to 'free' during downgrade/revocation, an expired row signals prior subscription
    if (isStoppedStatus) {
      return true;
    }

    return false;
  });

  if (hasInactivePaidSub) {
    return 'inactive';
  }

  // 3. Fallback check on gateway payments if provided
  if (payments && payments.length > 0) {
    const hasSubPayment = payments.some((p) => {
      if (!idSet.has(p.shop_id)) return false;
      const status = String(p.status || '').toLowerCase();
      if (status !== 'completed' && status !== 'success' && status !== 'successful') return false;
      const amt = Math.round(Number(p.amount_minor ? p.amount_minor / 100 : p.amount || 0));
      const ref = String(p.reference || '').toLowerCase();
      return !p.bill_id && (amt >= 499 || ref.includes('sub'));
    });
    if (hasSubPayment) {
      return 'inactive';
    }
  }

  return 'never';
}

/**
 * Resolves the real customer / owner profile name for a shop from profiles,
 * shop_members, and bill metadata.
 */
export function resolveShopOwnerName(
  shop?: Shop | null,
  profiles: Profile[] = [],
  shopMembers: ShopMember[] = [],
  bills: Bill[] = []
): string {
  if (!shop) return 'Shop Owner';

  if (shop.owner_profile?.full_name && shop.owner_profile.full_name.trim()) {
    return shop.owner_profile.full_name.trim();
  }

  const members = shopMembers.filter((m) => m.shop_id === shop.id);
  const ownerMember =
    members.find((m) => (m.role || '').toLowerCase() === 'owner') || members[0];

  if (ownerMember) {
    if (ownerMember.profile?.full_name && ownerMember.profile.full_name.trim()) {
      return ownerMember.profile.full_name.trim();
    }
    const matchedProfile = profiles.find(
      (p) => p.id === ownerMember.profile_id || p.id === ownerMember.user_id
    );
    if (matchedProfile?.full_name && matchedProfile.full_name.trim()) {
      return matchedProfile.full_name.trim();
    }
  }

  if (shop.owner_profile_id) {
    const matchedById = profiles.find((p) => p.id === shop.owner_profile_id);
    if (matchedById?.full_name && matchedById.full_name.trim()) {
      return matchedById.full_name.trim();
    }
  }

  const rawOwner = (shop as any).owner_name;
  if (rawOwner && typeof rawOwner === 'string' && rawOwner.trim()) {
    return rawOwner.trim();
  }

  const cleanPhone = shop.phone ? shop.phone.replace(/[^0-9]/g, '').slice(-10) : '';
  if (cleanPhone) {
    const phoneProfile = profiles.find(
      (p) => p.phone && p.phone.replace(/[^0-9]/g, '').slice(-10) === cleanPhone
    );
    if (
      phoneProfile?.full_name &&
      phoneProfile.full_name.trim() &&
      phoneProfile.full_name !== 'Supabase Audit Shop Owner'
    ) {
      return phoneProfile.full_name.trim();
    }
  }

  if (bills && bills.length > 0) {
    const billOwner = bills.find(
      (b) =>
        b.shop_id === shop.id &&
        b.created_by_name &&
        b.created_by_name.toLowerCase() !== 'owner' &&
        b.created_by_name.toLowerCase() !== 'shop owner'
    )?.created_by_name;
    if (billOwner && billOwner.trim()) {
      return billOwner.trim();
    }
  }

  return 'Shop Owner';
}
