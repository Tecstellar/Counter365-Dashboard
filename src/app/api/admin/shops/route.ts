import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '../../../../lib/supabase';
import { getSessionFromRequest } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createServerSupabase() {
  return createServiceSupabase();
}

function isAdminRole(role?: string | null): boolean {
  const r = String(role || '').trim().toLowerCase();
  return r === 'super admin' || r === 'super_admin' || r === 'admin';
}

async function bestEffortDeleteEq(
  supabase: ReturnType<typeof createServerSupabase>,
  table: string,
  column: string,
  value: string
) {
  try {
    await supabase.from(table).delete().eq(column, value);
  } catch {
    // Ignore missing tables or optional relations
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isAdminRole(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden: admin role required.' }, { status: 403 });
  }
  try {
    const supabase = createServerSupabase();
    const body = await req.json();
    const shopId = String(body?.shopId || body?.id || '').trim();
    const name = String(body?.name || '').trim();
    const ownerName = body?.owner_name !== undefined ? String(body.owner_name).trim() : undefined;
    const phone = body?.phone !== undefined ? String(body.phone).trim() : undefined;
    const city = body?.city !== undefined ? String(body.city).trim() : undefined;
    const state = body?.state !== undefined ? String(body.state).trim() : undefined;
    const businessType =
      body?.business_type !== undefined ? String(body.business_type).trim() : undefined;
    const updatedBy = String(body?.updatedBy || 'Admin Console').trim();

    if (!shopId || !UUID_REGEX.test(shopId)) {
      return NextResponse.json(
        { success: false, error: 'Valid shop UUID id is required.' },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Shop name cannot be empty.' },
        { status: 400 }
      );
    }

    const { data: existingShop } = await supabase
      .from('shops')
      .select('id, owner_id')
      .eq('id', shopId)
      .maybeSingle();

    const patchPayload: Record<string, any> = { name };
    if (ownerName !== undefined) patchPayload.owner_name = ownerName;
    if (phone !== undefined) patchPayload.phone = phone;
    if (city !== undefined) patchPayload.city = city;
    if (state !== undefined) patchPayload.state = state;
    if (businessType !== undefined) patchPayload.business_type = businessType;

    let { data: updatedShop, error: updateErr } = await supabase
      .from('shops')
      .update(patchPayload)
      .eq('id', shopId)
      .select('*')
      .single();

    // Retry without optional columns if schema omits e.g. owner_name or business_type
    if (updateErr && (ownerName !== undefined || businessType !== undefined)) {
      const safePatch: Record<string, any> = { name };
      if (phone !== undefined) safePatch.phone = phone;
      if (city !== undefined) safePatch.city = city;
      if (state !== undefined) safePatch.state = state;
      const retry = await supabase
        .from('shops')
        .update(safePatch)
        .eq('id', shopId)
        .select('*')
        .single();
      updatedShop = retry.data;
      updateErr = retry.error;
    }

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message || 'Failed to update shop in Supabase.' },
        { status: 500 }
      );
    }

    // Best-effort sync owner profile if owner_id exists
    if (existingShop?.owner_id && (ownerName !== undefined || phone !== undefined)) {
      const profilePatch: Record<string, any> = {};
      if (ownerName !== undefined && ownerName) profilePatch.full_name = ownerName;
      if (phone !== undefined && phone) profilePatch.phone = phone;
      if (Object.keys(profilePatch).length > 0) {
        try {
          await supabase.from('profiles').update(profilePatch).eq('id', existingShop.owner_id);
        } catch {
          // ignore optional profile sync errors
        }
      }
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'shop.updated',
          entity_type: 'shop',
          entity_id: shopId,
          actor_name: updatedBy,
          metadata: { shop_id: shopId, ...patchPayload },
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true, shop: updatedShop });
  } catch (err: any) {
    console.error('PATCH /api/admin/shops error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update shop.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isAdminRole(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden: admin role required.' }, { status: 403 });
  }
  try {
    const supabase = createServerSupabase();
    const { searchParams } = new URL(req.url);
    let shopId = String(searchParams.get('id') || searchParams.get('shopId') || '').trim();
    let deletedBy = String(searchParams.get('deletedBy') || 'Admin Console').trim();
    let reason = String(searchParams.get('reason') || 'Deleted from User Details').trim();

    if (!shopId) {
      try {
        const body = await req.json();
        shopId = String(body?.shopId || body?.id || '').trim();
        if (body?.deletedBy) deletedBy = String(body.deletedBy).trim();
        if (body?.reason) reason = String(body.reason).trim();
      } catch {
        // Query param was expected if body absent
      }
    }

    if (!shopId || !UUID_REGEX.test(shopId)) {
      return NextResponse.json(
        { success: false, error: 'Valid shop UUID id is required.' },
        { status: 400 }
      );
    }

    // 1. Fetch shop + linked members BEFORE deletion so we know owner/profile IDs and audit info
    const [shopRes, membersRes, billsRes] = await Promise.all([
      supabase.from('shops').select('*').eq('id', shopId).maybeSingle(),
      supabase.from('shop_members').select('id, user_id, profile_id').eq('shop_id', shopId),
      supabase.from('bills').select('id').eq('shop_id', shopId),
    ]);

    const shop = shopRes.data || null;
    const members = Array.isArray(membersRes.data) ? membersRes.data : [];
    const billIds = (Array.isArray(billsRes.data) ? billsRes.data : [])
      .map((b: any) => b.id)
      .filter(Boolean);

    // 2. Delete bill_items first (child of bills/shops)
    if (billIds.length > 0) {
      for (let i = 0; i < billIds.length; i += 100) {
        const chunk = billIds.slice(i, i + 100);
        try {
          await supabase.from('bill_items').delete().in('bill_id', chunk);
        } catch {
          // ignore
        }
      }
    }
    await bestEffortDeleteEq(supabase, 'bill_items', 'shop_id', shopId);

    // 3. Delete all shop child records in FK-safe order
    const shopScopedTables = [
      'payments',
      'bills',
      'expenses',
      'customers',
      'menu_items',
      'menu_categories',
      'subscriptions',
      'device_push_tokens',
      'broadcast_interactions',
      'admin_responses',
      'support_messages',
      'otp_sessions',
      'test_accounts',
      'shop_members',
    ];

    for (const table of shopScopedTables) {
      await bestEffortDeleteEq(supabase, table, 'shop_id', shopId);
    }

    await bestEffortDeleteEq(supabase, 'app_broadcasts', 'target_shop_id', shopId);

    // 4. Delete the shop record itself from Supabase
    const { data: deletedShopRows, error: deleteShopErr } = await supabase
      .from('shops')
      .delete()
      .eq('id', shopId)
      .select('id, name');

    if (deleteShopErr) {
      return NextResponse.json(
        {
          success: false,
          error: deleteShopErr.message || 'Supabase refused to delete shop due to foreign key or policy.',
        },
        { status: 500 }
      );
    }

    // 5. Delete orphaned owner/member profile accounts when no other shops reference them
    const candidateProfileIds = new Set<string>();
    if (shop?.owner_id && UUID_REGEX.test(shop.owner_id)) {
      candidateProfileIds.add(shop.owner_id);
    }
    members.forEach((m: any) => {
      if (m.profile_id && UUID_REGEX.test(m.profile_id)) candidateProfileIds.add(m.profile_id);
      if (m.user_id && UUID_REGEX.test(m.user_id)) candidateProfileIds.add(m.user_id);
    });

    const deletedProfiles: string[] = [];
    for (const profileId of Array.from(candidateProfileIds)) {
      try {
        const [otherShopsRes, otherMembersRes] = await Promise.all([
          supabase.from('shops').select('id').eq('owner_id', profileId).limit(1),
          supabase
            .from('shop_members')
            .select('id')
            .or(`profile_id.eq.${profileId},user_id.eq.${profileId}`)
            .limit(1),
        ]);

        const hasOtherShop = (otherShopsRes.data?.length || 0) > 0;
        const hasOtherMembership = (otherMembersRes.data?.length || 0) > 0;

        if (!hasOtherShop && !hasOtherMembership) {
          const { error: profErr } = await supabase
            .from('profiles')
            .delete()
            .eq('id', profileId);
          if (!profErr) {
            deletedProfiles.push(profileId);
          }
        }
      } catch {
        // ignore profile cleanup issues
      }
    }

    // 6. Record audit trail & deletion log so Deleted Users / Activity Logs reflect the removal
    if (shop) {
      try {
        await supabase.from('account_deletions').insert([
          {
            user_id: shop.owner_id || crypto.randomUUID(),
            shop_id: null,
            shop_name: shop.name || 'Deleted Shop',
            owner_name: shop.owner_name || 'Shop Owner',
            phone: shop.phone || '',
            reason,
            deleted_at: new Date().toISOString(),
            metadata: {
              deleted_shop_id: shopId,
              deleted_by: deletedBy,
              deleted_via: 'user_details_admin_delete',
            },
          },
        ]);
      } catch {
        // ignore optional deletion log failure
      }

      try {
        await supabase.from('audit_logs').insert([
          {
            action: 'shop.deleted',
            entity_type: 'shop',
            entity_id: shopId,
            actor_name: deletedBy,
            metadata: {
              shop_id: shopId,
              shop_name: shop.name,
              phone: shop.phone || null,
              deleted_profiles: deletedProfiles,
            },
          },
        ]);
      } catch {
        // ignore
      }
    }

    return NextResponse.json({
      success: true,
      deletedShopId: shopId,
      deletedShopName: deletedShopRows?.[0]?.name || shop?.name || shopId,
      deletedProfileIds: deletedProfiles,
    });
  } catch (err: any) {
    console.error('DELETE /api/admin/shops error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete account from Supabase.' },
      { status: 500 }
    );
  }
}
