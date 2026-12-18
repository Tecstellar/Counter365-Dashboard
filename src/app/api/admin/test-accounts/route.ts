import { NextRequest, NextResponse } from 'next/server';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';
import {
  createServerSupabase,
  loadServerTestAccountRegistry,
  normalizeTestPhone10,
  ServerTestAccountRecord,
  ServerTestPhoneRecord,
  TEST_ACCOUNTS_FILE,
  TEST_PHONES_FILE,
} from '../../../../lib/serverTestAccounts';

export const dynamic = 'force-dynamic';

export type TestAccountRecord = ServerTestAccountRecord;
export type TestPhoneRecord = ServerTestPhoneRecord;

export async function GET() {
  try {
    const supabase = createServerSupabase();
    const { testAccounts, testPhones } = await loadServerTestAccountRegistry(supabase, {
      persistSync: true,
    });
    return NextResponse.json({ success: true, testAccounts, testPhones });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = createServerSupabase();
    const body = await req.json();

    const rawPhone = body?.phone !== undefined ? String(body.phone).trim() : '';
    const rawShopId = body?.shop_id !== undefined ? String(body.shop_id).trim() : '';
    const marked_by = String(body?.marked_by || 'Super Admin').trim();

    // Case 1: Mobile number-based designation (supports both existing and future users)
    if (rawPhone && !rawShopId) {
      const phone10 = normalizeTestPhone10(rawPhone);
      if (!phone10) {
        return NextResponse.json(
          {
            success: false,
            error: 'Please enter a valid 10-digit mobile number (e.g., 9876543210 or +91 9876543210).',
          },
          { status: 400 }
        );
      }

      const reason = String(body?.reason || 'Designated test mobile number').trim();
      const [registry, shopsRes, profilesRes, membersRes] = await Promise.all([
        loadServerTestAccountRegistry(supabase),
        supabase.from('shops').select('*'),
        supabase.from('profiles').select('id, phone, full_name'),
        supabase.from('shop_members').select('shop_id, user_id, profile_id'),
      ]);

      // Reject duplicate entries if this number is already designated
      if (registry.testPhoneSet.has(phone10)) {
        return NextResponse.json(
          {
            success: false,
            duplicate: true,
            error: `Mobile number +91 ${phone10.slice(0, 5)} ${phone10.slice(5)} is already marked as a test account.`,
          },
          { status: 409 }
        );
      }

      const shops: any[] = shopsRes.data || [];
      const profiles: any[] = profilesRes.data || [];
      const members: any[] = membersRes.data || [];

      const matchingProfileIds = new Set<string>();
      profiles.forEach((p) => {
        if (p?.id && normalizeTestPhone10(p.phone) === phone10) {
          matchingProfileIds.add(p.id);
        }
      });

      const memberShopIds = new Set<string>();
      members.forEach((m) => {
        const pid = m?.profile_id || m?.user_id;
        if (pid && matchingProfileIds.has(pid) && m?.shop_id) {
          memberShopIds.add(m.shop_id);
        }
      });

      const matchedShops = shops.filter((s) => {
        if (!s?.id) return false;
        if (normalizeTestPhone10(s.phone) === phone10) return true;
        if (s.owner_profile_id && matchingProfileIds.has(s.owner_profile_id)) return true;
        if (s.owner_id && matchingProfileIds.has(s.owner_id)) return true;
        if (memberShopIds.has(s.id)) return true;
        return false;
      });

      // Also avoid duplicate if an existing shop with this number was already explicitly flagged
      const allMatchedAlreadyFlagged =
        matchedShops.length > 0 && matchedShops.every((s) => registry.testAccountIdSet.has(s.id));

      const nowIso = new Date().toISOString();
      const phoneEntry: ServerTestPhoneRecord = {
        phone: phone10,
        reason,
        marked_by,
        created_at: nowIso,
      };

      const existingPhones = readSafeJsonArray<ServerTestPhoneRecord>(TEST_PHONES_FILE).filter(
        (p) => normalizeTestPhone10(p?.phone) !== phone10
      );
      writeSafeJsonArray(TEST_PHONES_FILE, [phoneEntry, ...existingPhones]);

      // Persist designated phone in Supabase `audit_logs` (durable backend source of truth)
      await supabase.from('audit_logs').insert([
        {
          action: 'test_phone.added',
          entity_type: 'test_phone',
          entity_id: phone10,
          actor_name: marked_by,
          metadata: {
            ...phoneEntry,
            matched_shop_ids: matchedShops.map((s) => s.id),
          },
        },
      ]);

      // Immediately classify any matching registered shops/users as test accounts
      const newAccountRecords: ServerTestAccountRecord[] = [];
      if (matchedShops.length > 0) {
        const localAccounts = readSafeJsonArray<ServerTestAccountRecord>(TEST_ACCOUNTS_FILE).filter(
          (r) => !matchedShops.some((m) => m.id === r?.shop_id)
        );

        for (const s of matchedShops) {
          const rec: ServerTestAccountRecord = {
            shop_id: s.id,
            shop_name: s.name || '',
            phone: normalizeTestPhone10(s.phone) || phone10,
            reason,
            marked_by,
            created_at: nowIso,
          };
          newAccountRecords.push(rec);

          try {
            await supabase
              .from('test_accounts')
              .upsert([rec], { onConflict: 'shop_id' });
          } catch {
            // ignore optional table error
          }
          try {
            await supabase.from('shops').update({ is_test_account: true }).eq('id', s.id);
          } catch {
            // ignore optional column error
          }
          try {
            await supabase.from('audit_logs').insert([
              {
                shop_id: s.id,
                action: 'test_account.added',
                entity_type: 'shop',
                entity_id: s.id,
                actor_name: marked_by,
                metadata: rec,
              },
            ]);
          } catch {
            // ignore
          }
        }

        writeSafeJsonArray(TEST_ACCOUNTS_FILE, [...newAccountRecords, ...localAccounts]);
      }

      const formattedPhone = `+91 ${phone10.slice(0, 5)} ${phone10.slice(5)}`;
      const message =
        matchedShops.length > 0
          ? `Marked ${formattedPhone} (${matchedShops.map((s) => s.name || 'Shop').join(', ')}) as Test Account${allMatchedAlreadyFlagged ? ' and linked mobile rule' : ''}.`
          : matchingProfileIds.size > 0
          ? `Marked registered profile ${formattedPhone} as Test Account. Any shop linked to this number will automatically stay isolated.`
          : `Saved ${formattedPhone} as a designated test number. Any future registration or login with this number will automatically be classified as a test account.`;

      return NextResponse.json({
        success: true,
        phoneEntry,
        matchedShops: newAccountRecords,
        matchedProfileCount: matchingProfileIds.size,
        message,
      });
    }

    // Case 2: Shop ID-based designation (legacy / direct sync)
    if (!rawShopId) {
      return NextResponse.json(
        { success: false, error: 'Either phone number or shop_id is required.' },
        { status: 400 }
      );
    }

    const shop_name = String(body.shop_name || '').trim();
    const phone = normalizeTestPhone10(rawPhone) || rawPhone;
    const reason = String(body.reason || 'Internal Counter365 test account').trim();

    const record: ServerTestAccountRecord = {
      shop_id: rawShopId,
      shop_name,
      phone,
      reason,
      marked_by,
      created_at: new Date().toISOString(),
    };

    const current = readSafeJsonArray<ServerTestAccountRecord>(TEST_ACCOUNTS_FILE).filter(
      (r) => r.shop_id !== rawShopId
    );
    writeSafeJsonArray(TEST_ACCOUNTS_FILE, [record, ...current]);

    try {
      await supabase
        .from('test_accounts')
        .upsert([{ shop_id: rawShopId, shop_name, phone, reason, marked_by }], {
          onConflict: 'shop_id',
        });
    } catch {
      // ignore if table not created yet
    }

    try {
      await supabase.from('shops').update({ is_test_account: true }).eq('id', rawShopId);
    } catch {
      // ignore if column doesn't exist
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          shop_id: rawShopId,
          action: 'test_account.added',
          entity_type: 'shop',
          entity_id: rawShopId,
          actor_name: marked_by,
          metadata: record,
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true, record });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = createServerSupabase();
    const { searchParams } = new URL(req.url);
    const shop_id = searchParams.get('shop_id');
    const rawPhone = searchParams.get('phone');
    const phone10 = normalizeTestPhone10(rawPhone);

    if (!shop_id && !phone10) {
      return NextResponse.json(
        { success: false, error: 'shop_id or valid phone is required' },
        { status: 400 }
      );
    }

    // Remove by designated mobile number (+ unlink any matching shops)
    if (phone10) {
      const remainingPhones = readSafeJsonArray<ServerTestPhoneRecord>(TEST_PHONES_FILE).filter(
        (r) => normalizeTestPhone10(r?.phone) !== phone10
      );
      writeSafeJsonArray(TEST_PHONES_FILE, remainingPhones);

      try {
        await supabase.from('audit_logs').insert([
          {
            action: 'test_phone.removed',
            entity_type: 'test_phone',
            entity_id: phone10,
            metadata: { phone: phone10 },
          },
        ]);
      } catch {
        // ignore
      }

      const existingAccounts = readSafeJsonArray<ServerTestAccountRecord>(TEST_ACCOUNTS_FILE);
      const matchingShopIds = new Set<string>(
        existingAccounts
          .filter((r) => normalizeTestPhone10(r?.phone) === phone10)
          .map((r) => r.shop_id)
      );

      try {
        const { data: shopsWithPhone } = await supabase.from('shops').select('id, phone');
        (shopsWithPhone || []).forEach((s: any) => {
          if (s?.id && normalizeTestPhone10(s.phone) === phone10) {
            matchingShopIds.add(s.id);
          }
        });
      } catch {
        // ignore
      }

      writeSafeJsonArray(
        TEST_ACCOUNTS_FILE,
        existingAccounts.filter((r) => !matchingShopIds.has(r.shop_id))
      );

      for (const sid of Array.from(matchingShopIds)) {
        try {
          await supabase.from('test_accounts').delete().eq('shop_id', sid);
        } catch {
          // ignore
        }
        try {
          await supabase.from('shops').update({ is_test_account: false }).eq('id', sid);
        } catch {
          // ignore
        }
        try {
          await supabase.from('audit_logs').insert([
            {
              shop_id: sid,
              action: 'test_account.removed',
              entity_type: 'shop',
              entity_id: sid,
              metadata: { shop_id: sid, removed_via_phone: phone10 },
            },
          ]);
        } catch {
          // ignore
        }
      }

      return NextResponse.json({
        success: true,
        removedPhone: phone10,
        unmarkedShopIds: Array.from(matchingShopIds),
      });
    }

    // Remove by explicit shop_id
    const targetShopId = String(shop_id);
    const remaining = readSafeJsonArray<ServerTestAccountRecord>(TEST_ACCOUNTS_FILE).filter(
      (r) => r.shop_id !== targetShopId
    );
    writeSafeJsonArray(TEST_ACCOUNTS_FILE, remaining);

    try {
      await supabase.from('test_accounts').delete().eq('shop_id', targetShopId);
    } catch {
      // ignore
    }

    try {
      await supabase.from('shops').update({ is_test_account: false }).eq('id', targetShopId);
    } catch {
      // ignore
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          shop_id: targetShopId,
          action: 'test_account.removed',
          entity_type: 'shop',
          entity_id: targetShopId,
          metadata: { shop_id: targetShopId },
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
