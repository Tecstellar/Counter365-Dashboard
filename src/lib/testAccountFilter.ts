import { Profile, Shop, ShopMember, Bill } from '../types/database';
import { isShopTestAccount, PERMANENT_TEST_ACCOUNT_RULES } from '../services/testAccountsService';
import { isExcludedDemoShopName } from '../services/shopsService';
import { resolveShopOwnerName } from '../utils/subscriptionStatus';

function normalizePhone10(phone?: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '').slice(-10);
}

const DUMMY_SEED_PHONES = new Set<string>([
  '9876543210',
  '9876543211',
  '9876543299',
  '9840188888',
  '9840155555',
]);

const DUMMY_SEED_NAMES = new Set<string>([
  'kumar biller',
  'anand supervisor',
  'supabase audit shop owner',
  'supabase audit',
  'supabase ad shop',
  'supabase ad',
]);

export function isDummyOrAuditAccount(name?: string | null, phone?: string | null): boolean {
  const n = String(name || '').trim().toLowerCase();
  if (n) {
    if (isExcludedDemoShopName(n)) return true;
    if (DUMMY_SEED_NAMES.has(n)) return true;
  }
  const p10 = normalizePhone10(phone);
  if (p10) {
    if (DUMMY_SEED_PHONES.has(p10)) return true;
    if (/^98765432\d{2}$/.test(p10)) return true;
    if (/(\d)\1{4,}$/.test(p10)) return true;
  }
  return false;
}

export interface TestExclusionContext {
  testShopIds: Set<string>;
  testProfileIds: Set<string>;
  testPhones: Set<string>;
  isShopExcluded: (shop?: Partial<Shop> | null, ownerName?: string | null) => boolean;
  isProfileExcluded: (profile?: Partial<Profile> | null) => boolean;
  isDeletionExcluded: (del: any) => boolean;
  isSupportMessageExcluded: (msg: any) => boolean;
}

export function buildTestExclusionContext(params: {
  shops?: Shop[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  bills?: Bill[];
  testAccountIds?: Set<string>;
  testPhoneNumbers?: Iterable<string>;
}): TestExclusionContext {
  const {
    shops = [],
    profiles = [],
    shopMembers = [],
    bills = [],
    testAccountIds = new Set<string>(),
    testPhoneNumbers = [],
  } = params;

  const testShopIds = new Set<string>(testAccountIds);
  const testPhones = new Set<string>();
  Array.from(testPhoneNumbers).forEach((rawPhone) => {
    const p10 = normalizePhone10(rawPhone);
    if (p10) testPhones.add(p10);
  });
  const rawTestOwnerIds = new Set<string>();
  const rawProdOwnerIds = new Set<string>();

  // Pre-collect profile phone map so owner profiles matching designated test phones flag their shops
  const profilePhoneById = new Map<string, string>();
  profiles.forEach((p) => {
    const p10 = normalizePhone10(p?.phone);
    if (p?.id && p10) profilePhoneById.set(p.id, p10);
  });

  // First identify all test shops and production shops
  shops.forEach((shop) => {
    if (!shop?.id) return;
    const ownerName = resolveShopOwnerName(shop, profiles, shopMembers, bills);
    const p10 = normalizePhone10(shop.phone);
    const ownerIds = [shop.owner_profile_id, (shop as any).owner_id].filter(Boolean) as string[];
    const ownerMatchesTestPhone = ownerIds.some((oid) => {
      const op = profilePhoneById.get(oid);
      return Boolean(op && testPhones.has(op));
    });
    const isTest =
      isExcludedDemoShopName(shop.name) ||
      isDummyOrAuditAccount(shop.name, shop.phone) ||
      isDummyOrAuditAccount(ownerName, shop.phone) ||
      (Boolean(p10) && testPhones.has(p10)) ||
      ownerMatchesTestPhone ||
      isShopTestAccount(shop, testAccountIds, ownerName, testPhones);

    if (isTest) {
      testShopIds.add(shop.id);
      if (Array.isArray(shop.duplicate_ids)) {
        shop.duplicate_ids.forEach((d) => {
          if (d) testShopIds.add(d);
        });
      }
      if (p10) testPhones.add(p10);
      ownerIds.forEach((oid) => rawTestOwnerIds.add(oid));
    } else {
      ownerIds.forEach((oid) => rawProdOwnerIds.add(oid));
    }
  });

  // Propagate test status if a shop_member belongs to a designated test phone or test shop
  shopMembers.forEach((m) => {
    const pid = m.profile_id || m.user_id;
    if (!pid) return;
    const memberPhone = profilePhoneById.get(pid);
    if (memberPhone && testPhones.has(memberPhone) && m.shop_id) {
      testShopIds.add(m.shop_id);
    }
    if (testShopIds.has(m.shop_id)) {
      rawTestOwnerIds.add(pid);
    } else {
      rawProdOwnerIds.add(pid);
    }
  });

  // Only exclude profiles that are tied to test shops and NOT shared with a real production shop
  const testProfileIds = new Set<string>();
  rawTestOwnerIds.forEach((pid) => {
    if (!rawProdOwnerIds.has(pid)) testProfileIds.add(pid);
  });

  const permanentNameSet = new Set(
    PERMANENT_TEST_ACCOUNT_RULES.flatMap((r) => [
      r.shop.toLowerCase(),
      r.owner.toLowerCase(),
    ])
  );

  const isShopExcluded = (shop?: Partial<Shop> | null, ownerName?: string | null): boolean => {
    if (!shop) return false;
    if (shop.id && testShopIds.has(shop.id)) return true;
    if ((shop as any).is_test_account === true) return true;
    if (shop.name && isExcludedDemoShopName(shop.name)) return true;
    if (isDummyOrAuditAccount(shop.name, shop.phone)) return true;
    if (isDummyOrAuditAccount(ownerName || (shop as any).owner_name, shop.phone)) return true;
    if (
      isShopTestAccount(
        shop as Shop,
        testShopIds,
        ownerName || (shop as any).owner_name || undefined,
        testPhones
      )
    ) {
      return true;
    }
    const p10 = normalizePhone10(shop.phone);
    if (p10 && testPhones.has(p10)) return true;
    return false;
  };

  const isProfileExcluded = (profile?: Partial<Profile> | null): boolean => {
    if (!profile) return false;
    if (profile.id && testProfileIds.has(profile.id)) return true;
    const p10 = normalizePhone10(profile.phone);
    if (p10 && testPhones.has(p10)) return true;
    const rawFullName = String(profile.full_name || (profile as any).name || '').trim();
    const fullName = rawFullName.toLowerCase();
    if (isDummyOrAuditAccount(rawFullName, profile.phone)) return true;
    if (fullName && permanentNameSet.has(fullName)) return true;
    if (
      fullName &&
      isShopTestAccount(
        { id: profile.id || '', name: fullName, is_active: true, created_at: '' } as Shop,
        testShopIds,
        fullName,
        testPhones
      )
    ) {
      return true;
    }
    return false;
  };

  const isDeletionExcluded = (del: any): boolean => {
    if (!del) return false;
    if (del.shop_id && testShopIds.has(del.shop_id)) return true;
    if (del.user_id && testProfileIds.has(del.user_id)) return true;
    const p10 = normalizePhone10(del.phone);
    if (p10 && testPhones.has(p10)) return true;
    if (del.shop_name && isExcludedDemoShopName(del.shop_name)) return true;
    if (
      isShopTestAccount(
        {
          id: del.shop_id || '',
          name: del.shop_name || '',
          phone: del.phone || '',
          is_active: false,
          created_at: '',
        } as Shop,
        testShopIds,
        del.owner_name || undefined
      )
    ) {
      return true;
    }
    return false;
  };

  const isSupportMessageExcluded = (msg: any): boolean => {
    if (!msg) return false;
    if (msg.shop_id && testShopIds.has(msg.shop_id)) return true;
    if (msg.user_id && testProfileIds.has(msg.user_id)) return true;
    const p10 = normalizePhone10(msg.contact_info || msg.phone);
    if (p10 && testPhones.has(p10)) return true;
    if (
      msg.shop_name &&
      isShopTestAccount(
        { id: msg.shop_id || '', name: msg.shop_name, is_active: true, created_at: '' } as Shop,
        testShopIds,
        msg.owner_name || undefined
      )
    ) {
      return true;
    }
    return false;
  };

  return {
    testShopIds,
    testProfileIds,
    testPhones,
    isShopExcluded,
    isProfileExcluded,
    isDeletionExcluded,
    isSupportMessageExcluded,
  };
}
