import { AccountDeletion, Bill, Customer, Payment, Profile, Shop, ShopMember } from '../types/database';
import {
  AdminResponse,
  createResponse,
  extractDealTier,
  extractWhatsappDemoSchedule,
  normalizeResponseCategory,
  resolveEffectiveCallResponse,
} from './responseService';
import { isExcludedDemoShopName } from './shopsService';
import { isShopTestAccount } from './testAccountsService';
import { buildTestExclusionContext } from '../lib/testAccountFilter';
import {
  getShopSubscriptionState,
  resolveShopOwnerName,
  SubscriptionBadgeState,
} from '../utils/subscriptionStatus';

export type ResponseStatusBadge =
  | 'Positive'
  | 'Negative'
  | 'No answer'
  | 'Not reachable'
  | 'No response'
  | 'Yet to call';

export interface CustomerTrackingRow {
  shop: Shop;
  shopId: string;
  customerCode: string;
  shopName: string;
  ownerName: string;
  phone: string;
  state: string;
  city: string;
  createdAt: string;
  dateJoinedTimestamp: number;
  dateJoinedFormatted: string;
  profileSetup: boolean;
  photoUrl: string | null;
  ordersCount: number;
  customersCount: number;
  isActive: boolean;
  isPremium: boolean;
  subscriptionState: SubscriptionBadgeState;
  isDeleted: boolean;
  deletedAt?: string | null;
  responses: AdminResponse[];
  latestResponse: AdminResponse | null;
  responseCategory: 'Positive' | 'Negative' | 'No Response' | null;
  responseStatusBadge: ResponseStatusBadge;
  dealTier: 'Hot Deal' | 'Average' | 'Okay' | '';
  whatsappDemoSchedule: string;
  hasFollowUp: boolean;
  callsCount: number;
  lastCalledAt: string | null;
  lastCalledDateKey: string;
}

export interface CustomerTrackingSummary {
  totalShops: number;
  followups: number;
  active: number;
  deleted: number;
  responded: number;
  positive: number;
  positivePct: string;
  negative: number;
  negativePct: string;
  noResponse: number;
  yetToCall: number;
}

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';

function normalizePhone10(phone?: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '').slice(-10);
}

export function getLocalDateKey(input?: string | Date | null): string {
  if (!input) return '';
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatJoinedDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${datePart}, ${timePart}`;
}

export function resolveShopPhotoUrl(shop: Shop, ownerProfile?: Profile | null): string | null {
  const raw =
    shop.logo_url ||
    shop.logo_path ||
    ownerProfile?.avatar_url ||
    ownerProfile?.avatar_path ||
    '';
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const cleanPath = trimmed.replace(/^\/+/, '');
  if (cleanPath.startsWith('shop-logos/')) {
    return `${SUPABASE_URL}/storage/v1/object/public/${cleanPath}`;
  }
  return `${SUPABASE_URL}/storage/v1/object/public/shop-logos/${cleanPath}`;
}

function normalizeStateName(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return 'Tamil Nadu';
  const lower = s.toLowerCase();
  if (lower === 'tn' || lower === 'tamilnadu' || lower === 'tamil nadu') return 'Tamil Nadu';
  if (lower === 'kl' || lower === 'kerala') return 'Kerala';
  if (lower === 'ka' || lower === 'karnataka') return 'Karnataka';
  if (lower === 'ap' || lower.includes('andhra')) return 'Andhra Pradesh';
  if (lower === 'ts' || lower === 'tg' || lower === 'telangana') return 'Telangana';
  return s;
}

function deriveResponseStatusBadge(
  effective: AdminResponse | null,
  category: 'Positive' | 'Negative' | 'No Response' | null
): ResponseStatusBadge {
  if (!effective || !category) return 'Yet to call';
  const callType = (effective.response_type || '').trim().toLowerCase();
  if (category === 'Positive') return 'Positive';
  if (category === 'Negative') return 'Negative';
  if (category === 'No Response') {
    if (callType.includes('not reachable')) return 'Not reachable';
    if (callType.includes('no answer')) return 'No answer';
    return 'No response';
  }
  return 'Yet to call';
}

export function buildCustomerTrackingRoster(params: {
  shops?: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  bills?: Bill[];
  customers?: Array<Pick<Customer, 'id' | 'shop_id'>>;
  subscriptions?: any[];
  payments?: Payment[];
  deletions?: AccountDeletion[];
  responses?: AdminResponse[];
  testAccountIds?: Set<string>;
  testPhoneNumbers?: Iterable<string>;
}): CustomerTrackingRow[] {
  const {
    shops = [],
    profiles = [],
    shopMembers = [],
    bills = [],
    customers = [],
    subscriptions = [],
    payments = [],
    deletions = [],
    responses = [],
    testAccountIds = new Set<string>(),
    testPhoneNumbers = [],
  } = params;

  // Group responses by shop_id
  const responsesByShop = new Map<string, AdminResponse[]>();
  responses.forEach((r) => {
    if (!r?.shop_id) return;
    if (!responsesByShop.has(r.shop_id)) responsesByShop.set(r.shop_id, []);
    responsesByShop.get(r.shop_id)!.push(r);
  });

  // Build complete test-account exclusion sets (shops, member profiles, phones)
  const testExclusion = buildTestExclusionContext({
    shops,
    profiles,
    shopMembers,
    bills,
    testAccountIds,
    testPhoneNumbers,
  });

  // Deduplicate real deletion records (ignoring synthetic test/demo entries)
  const deletedByShopId = new Map<string, AccountDeletion>();
  const deletedByPhone = new Map<string, AccountDeletion>();
  const uniqueDeletions: AccountDeletion[] = [];
  const seenDelKeys = new Set<string>();

  deletions.forEach((d) => {
    const cleanName = (d.shop_name || '').trim().toLowerCase();
    if (cleanName === 'test shop' || d.shop_id === '11111111-2222-3333-4444-555555555555') {
      return;
    }
    if (testExclusion.isDeletionExcluded(d)) return;
    const p10 = normalizePhone10(d.phone);
    const day = (d.deleted_at || d.created_at || '').slice(0, 10);
    const dedupKey = d.shop_id ? `id:${d.shop_id}` : `${cleanName}_${p10}_${day}`;
    if (seenDelKeys.has(dedupKey)) return;
    seenDelKeys.add(dedupKey);
    uniqueDeletions.push(d);
    if (d.shop_id) deletedByShopId.set(d.shop_id, d);
    if (p10) deletedByPhone.set(p10, d);
  });

  // Production shops (exclude test accounts & demo seeds)
  const workingShops: Array<{ shop: Shop; deletionRecord: AccountDeletion | null }> = [];
  const matchedDeletionIds = new Set<string>();
  const activeShopIds = new Set<string>();
  const activeShopPhones = new Set<string>();
  const linkedProfileIds = new Set<string>();

  shops.forEach((s) => {
    if (!s?.id) return;
    const resolvedOwner = resolveShopOwnerName(s, profiles, shopMembers, bills);
    if (testExclusion.isShopExcluded(s, resolvedOwner)) return;
    activeShopIds.add(s.id);
    if ((s as any).owner_id) linkedProfileIds.add((s as any).owner_id);
    if (s.owner_profile_id) linkedProfileIds.add(s.owner_profile_id);

    const p10 = normalizePhone10(s.phone);
    if (p10) activeShopPhones.add(p10);
    const idCandidates = [s.id, ...(s.duplicate_ids || [])];
    let matchedDel: AccountDeletion | null = null;
    for (const cid of idCandidates) {
      if (deletedByShopId.has(cid)) {
        matchedDel = deletedByShopId.get(cid)!;
        break;
      }
    }
    if (!matchedDel && p10 && deletedByPhone.has(p10)) {
      matchedDel = deletedByPhone.get(p10)!;
    }
    if (matchedDel) {
      matchedDeletionIds.add(matchedDel.id);
    }

    workingShops.push({ shop: s, deletionRecord: matchedDel });
  });

  shopMembers.forEach((m) => {
    if (m.profile_id) linkedProfileIds.add(m.profile_id);
    if (m.user_id) linkedProfileIds.add(m.user_id);
  });

  // Include incomplete-registration profiles (authenticated users who have not finished creating a shop yet)
  profiles.forEach((p) => {
    if (!p?.id || linkedProfileIds.has(p.id)) return;
    if (testExclusion.isProfileExcluded(p)) return;
    const p10 = normalizePhone10(p.phone);
    if (p10 && activeShopPhones.has(p10)) return;
    const isDel =
      deletedByShopId.has(p.id) ||
      (Boolean(p10) && deletedByPhone.has(p10));
    if (isDel) return;

    const rawProfName = (p.full_name || (p as any).name || '').trim();
    const realProfileName =
      rawProfName.toLowerCase() === 'shop owner' || rawProfName.toLowerCase() === 'owner'
        ? ''
        : rawProfName;

    const synthIncompleteShop: Shop = {
      id: p.id,
      name: '',
      phone: p.phone || '',
      owner_profile_id: p.id,
      owner_name: realProfileName || undefined,
      city: (p as any).city || '',
      state: (p as any).state || 'Tamil Nadu',
      is_active: true,
      created_at: p.created_at || new Date().toISOString(),
    };
    if (testExclusion.isShopExcluded(synthIncompleteShop, synthIncompleteShop.owner_name || undefined)) return;
    workingShops.push({ shop: synthIncompleteShop, deletionRecord: null });
  });

  // Include deleted accounts whose shop row was removed from `shops`
  uniqueDeletions.forEach((d) => {
    if (matchedDeletionIds.has(d.id)) return;
    const rawDelOwner = (d.owner_name || '').trim();
    const cleanDelOwner = rawDelOwner.toLowerCase() === 'shop owner' ? '' : rawDelOwner;
    const synthShop: Shop = {
      id: d.shop_id || `del_${d.id}`,
      name: d.shop_name || '',
      phone: d.phone || '',
      owner_name: cleanDelOwner || undefined,
      city: 'Tamil Nadu',
      state: 'Tamil Nadu',
      is_active: false,
      created_at: d.created_at || d.deleted_at || new Date().toISOString(),
    };
    if (testExclusion.isShopExcluded(synthShop, cleanDelOwner || undefined)) return;
    workingShops.push({ shop: synthShop, deletionRecord: d });
  });

  // Sort oldest -> newest momentarily solely to assign deterministic sequential Customer IDs (e.g. CS2026120001)
  const chronological = [...workingShops].sort(
    (a, b) =>
      new Date(a.shop.created_at || 0).getTime() - new Date(b.shop.created_at || 0).getTime()
  );
  const codeByShopId = new Map<string, string>();
  chronological.forEach((item, idx) => {
    const dt = new Date(item.shop.created_at || Date.now());
    const yyyy = !isNaN(dt.getTime()) ? dt.getFullYear() : 2026;
    const mm = !isNaN(dt.getTime()) ? String(dt.getMonth() + 1).padStart(2, '0') : '01';
    const seq = String(idx + 1).padStart(4, '0');
    codeByShopId.set(item.shop.id, `CS${yyyy}${mm}${seq}`);
  });

  const rows: CustomerTrackingRow[] = workingShops.map(({ shop, deletionRecord }) => {
    const idSet = new Set<string>([shop.id, ...(shop.duplicate_ids || [])]);
    const members = shopMembers.filter((m) => idSet.has(m.shop_id));
    const ownerMember =
      members.find((m) => (m.role || '').toLowerCase() === 'owner') || members[0];
    const ownerProfile = ownerMember
      ? profiles.find((p) => p.id === ownerMember.profile_id || p.id === ownerMember.user_id) ||
        ownerMember.profile ||
        null
      : shop.owner_profile_id
      ? profiles.find((p) => p.id === shop.owner_profile_id) || null
      : null;

    const rawResolvedOwner = resolveShopOwnerName(shop, profiles, shopMembers, bills).trim();
    const ownerName =
      rawResolvedOwner.toLowerCase() === 'shop owner' || rawResolvedOwner.toLowerCase() === 'owner'
        ? ''
        : rawResolvedOwner;
    const phone = normalizePhone10(shop.phone || ownerProfile?.phone) || shop.phone || '';

    // Orders & Customers
    const shopBills = bills.filter((b) => idSet.has(b.shop_id));
    const validBills = shopBills.filter(
      (b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
    );
    const ordersCount = validBills.length;

    const shopCustomers = customers.filter((c) => idSet.has(c.shop_id));
    const walkins = new Set(validBills.map((b) => b.customer_phone || b.customer_name).filter(Boolean)).size;
    const customersCount = Math.max(shopCustomers.length, walkins, shop.customer_count || 0);

    // Profile Setup check: shop belongs to `shops` with a real business name & owner/location/activity
    const isRealShopRecord = activeShopIds.has(shop.id);
    const trimmedName = (shop.name || '').trim();
    const isPlaceholderName = /^(ts|cs)\d{6,}$/i.test(trimmedName) || trimmedName.length === 0;
    const hasOwnerInfo = Boolean(ownerName);
    const profileSetup =
      isRealShopRecord &&
      !isPlaceholderName &&
      Boolean(hasOwnerInfo || shop.city || shop.address || ordersCount > 0);
    const displayShopName = isPlaceholderName ? '' : trimmedName;

    // Responses for this shop (newest first)
    const collectedResponses: AdminResponse[] = [];
    idSet.forEach((idVal) => {
      const list = responsesByShop.get(idVal);
      if (list) collectedResponses.push(...list);
    });
    const dedupedResponsesMap = new Map<string, AdminResponse>();
    collectedResponses.forEach((r) => {
      if (r?.id && !dedupedResponsesMap.has(r.id)) dedupedResponsesMap.set(r.id, r);
    });
    const shopResponses = Array.from(dedupedResponsesMap.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    const resolution = resolveEffectiveCallResponse(shopResponses);
    const latestResponse = resolution.effectiveResponse;
    const responseCategory = resolution.category;
    const responseStatusBadge = deriveResponseStatusBadge(latestResponse, responseCategory);
    const dealTier = extractDealTier(latestResponse);
    const whatsappDemoSchedule = extractWhatsappDemoSchedule(latestResponse);
    const hasFollowUp = shopResponses.some(
      (r) => Boolean(r.follow_up_date) || Boolean(r.whatsapp_demo_date)
    );
    const lastCalledAt = resolution.latestChronological?.created_at || null;
    const lastCalledDateKey = getLocalDateKey(lastCalledAt);

    const isDeleted = Boolean(deletionRecord);
    const subscriptionState = getShopSubscriptionState(shop.id, subscriptions, shop, payments);
    const isPremium = subscriptionState === 'active';
    const isActive = !isDeleted && shop.is_active !== false;

    const createdAt = shop.created_at || new Date().toISOString();
    const createdTs = new Date(createdAt).getTime();

    return {
      shop,
      shopId: shop.id,
      customerCode: codeByShopId.get(shop.id) || `CS${shop.id.slice(0, 8).toUpperCase()}`,
      shopName: displayShopName,
      ownerName,
      phone,
      state: normalizeStateName(shop.state),
      city: (shop.city || '').trim() || (isRealShopRecord ? 'Coimbatore' : ''),
      createdAt,
      dateJoinedTimestamp: isNaN(createdTs) ? 0 : createdTs,
      dateJoinedFormatted: formatJoinedDateTime(createdAt),
      profileSetup,
      photoUrl: resolveShopPhotoUrl(shop, ownerProfile),
      ordersCount,
      customersCount,
      isActive,
      isPremium,
      subscriptionState,
      isDeleted,
      deletedAt: deletionRecord?.deleted_at || null,
      responses: shopResponses,
      latestResponse,
      responseCategory,
      responseStatusBadge,
      dealTier,
      whatsappDemoSchedule,
      hasFollowUp,
      callsCount: shopResponses.length,
      lastCalledAt,
      lastCalledDateKey,
    };
  });

  // Sort newest joined first by default
  rows.sort((a, b) => b.dateJoinedTimestamp - a.dateJoinedTimestamp);
  return rows;
}

export function doesDateKeyMatchCallsWindow(
  dateKey: string,
  callsWindow: string,
  customFrom?: string,
  customTo?: string,
  todayKey?: string
): boolean {
  if (callsWindow === 'all') return true;
  if (!dateKey) return false;
  const today = todayKey || getLocalDateKey(new Date());
  if (callsWindow === 'today') return dateKey === today;
  if (callsWindow === 'custom') {
    if (customFrom && dateKey < customFrom) return false;
    if (customTo && dateKey > customTo) return false;
    return true;
  }
  // YYYY-MM month filter
  return dateKey.startsWith(callsWindow);
}

export type CountBucketFilter =
  | 'all'
  | 'lt_10'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6-10'
  | '11-15'
  | '16-20'
  | '21-100'
  | 'gt_100';

export function matchesCountBucket(count: number, bucket: CountBucketFilter): boolean {
  if (bucket === 'all') return true;
  if (bucket === 'lt_10') return count < 10;
  if (bucket === '0') return count === 0;
  if (bucket === '1') return count === 1;
  if (bucket === '2') return count === 2;
  if (bucket === '3') return count === 3;
  if (bucket === '4') return count === 4;
  if (bucket === '5') return count === 5;
  if (bucket === '6-10') return count >= 6 && count <= 10;
  if (bucket === '11-15') return count >= 11 && count <= 15;
  if (bucket === '16-20') return count >= 16 && count <= 20;
  if (bucket === '21-100') return count >= 21 && count <= 100;
  if (bucket === 'gt_100') return count > 100;
  return true;
}

export function computeCustomerTrackingSummary(
  roster: CustomerTrackingRow[],
  callsWindow = 'all',
  customFrom = '',
  customTo = ''
): CustomerTrackingSummary {
  const todayKey = getLocalDateKey(new Date());
  const nonDeleted = roster.filter((r) => !r.isDeleted);
  const deletedCount = roster.filter((r) => r.isDeleted).length;
  const activeCount = nonDeleted.filter((r) => r.isActive).length;

  let followups = 0;
  let responded = 0;
  let positive = 0;
  let negative = 0;
  let noResponse = 0;
  let yetToCall = 0;

  roster.forEach((row) => {
    const matchingResponses =
      callsWindow === 'all'
        ? row.responses
        : row.responses.filter((resp) =>
            doesDateKeyMatchCallsWindow(
              getLocalDateKey(resp.created_at),
              callsWindow,
              customFrom,
              customTo,
              todayKey
            )
          );

    if (matchingResponses.length === 0) {
      if (!row.isDeleted) {
        yetToCall += 1;
      }
      return;
    }

    const resolution = resolveEffectiveCallResponse(matchingResponses);
    const cat = resolution.category;
    responded += 1;
    if (
      matchingResponses.some((r) => Boolean(r.follow_up_date) || Boolean(r.whatsapp_demo_date))
    ) {
      followups += 1;
    }
    if (cat === 'Positive') positive += 1;
    else if (cat === 'Negative') negative += 1;
    else if (cat === 'No Response') noResponse += 1;
  });

  const denom = Math.max(roster.length, 1);
  const positivePct = ((positive / denom) * 100).toFixed(1);
  const negativePct = ((negative / denom) * 100).toFixed(1);

  return {
    totalShops: roster.length,
    followups,
    active: activeCount,
    deleted: deletedCount,
    responded,
    positive,
    positivePct,
    negative,
    negativePct,
    noResponse,
    yetToCall,
  };
}

export async function fetchCustomerTrackingSnapshot(): Promise<{
  success: boolean;
  roster?: CustomerTrackingRow[];
  responses?: AdminResponse[];
  summary?: CustomerTrackingSummary;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/customer-tracking', { cache: 'no-store' });
    if (!res.ok) {
      return { success: false, error: `HTTP ${res.status}` };
    }
    const json = await res.json();
    return json;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load customer tracking snapshot' };
  }
}

export async function submitCustomerTrackingResponse(
  payload: Omit<AdminResponse, 'id' | 'created_at'> & { created_at?: string }
): Promise<AdminResponse> {
  // Primary persistence through unified createResponse (which hits /api/admin/responses, supabase, and local cache)
  return createResponse(payload);
}
