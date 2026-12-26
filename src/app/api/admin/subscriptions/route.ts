import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '../../../../lib/supabase';
import { getSessionFromRequest } from '../../../../lib/session';
import {
  getPlanConfigByKey,
  isShopWithinLaunchOfferWindow,
  normalizeManualPlanKey,
} from '../../../../constants/subscriptionPricing';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createServerSupabase() {
  return createServiceSupabase();
}

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const shopId = String(searchParams.get('shop_id') || '').trim();
    const supabase = createServerSupabase();

    if (shopId) {
      if (!UUID_REGEX.test(shopId)) {
        return NextResponse.json(
          { success: false, error: 'Valid shop_id UUID is required.' },
          { status: 400 }
        );
      }

      const [shopRes, subRes, rpcEligRes] = await Promise.allSettled([
        supabase.from('shops').select('id, name, created_at').eq('id', shopId).maybeSingle(),
        supabase.from('subscriptions').select('*').eq('shop_id', shopId).maybeSingle(),
        supabase.rpc('check_launch_offer_eligibility', { p_shop_id: shopId }),
      ]);

      const shop = shopRes.status === 'fulfilled' ? shopRes.value.data : null;
      const sub = subRes.status === 'fulfilled' ? subRes.value.data : null;
      const rpcElig =
        rpcEligRes.status === 'fulfilled' && !rpcEligRes.value.error ? rpcEligRes.value.data : null;

      const localElig = isShopWithinLaunchOfferWindow(shop?.created_at);
      const isLaunchOfferEligible =
        rpcElig && rpcElig.success ? Boolean(rpcElig.is_eligible) : localElig.isEligible;

      return NextResponse.json({
        success: true,
        shop,
        subscription: sub,
        eligibility: {
          isEligible: isLaunchOfferEligible,
          daysSinceRegistration: localElig.daysSinceRegistration,
          daysRemaining:
            rpcElig && rpcElig.success ? Number(rpcElig.days_remaining || 0) : localElig.daysRemaining,
          eligibleUntil:
            rpcElig && rpcElig.success && rpcElig.eligible_until
              ? rpcElig.eligible_until
              : localElig.eligibleUntil.toISOString(),
        },
      });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*, shop:shops(id, name, city, created_at)')
      .order('updated_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, subscriptions: data || [] });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load subscriptions.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const roleLower = String(session.role || '').trim().toLowerCase();
  if (roleLower !== 'super admin' && roleLower !== 'super_admin' && roleLower !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Forbidden: admin role required to modify subscriptions.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const shopId = String(body?.shop_id || '').trim();

    if (!shopId || !UUID_REGEX.test(shopId)) {
      return NextResponse.json(
        { success: false, error: 'Valid shop_id UUID is required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabase();

    // Fetch authoritative shop row for created_at 30-day check
    const { data: shopRow, error: shopErr } = await supabase
      .from('shops')
      .select('id, name, created_at')
      .eq('id', shopId)
      .maybeSingle();

    if (shopErr || !shopRow) {
      return NextResponse.json(
        { success: false, error: shopErr?.message || 'Shop not found in Supabase.' },
        { status: 404 }
      );
    }

    const elig = isShopWithinLaunchOfferWindow(shopRow.created_at);
    const normalizedKey = normalizeManualPlanKey(body?.plan_id || body?.plan);
    const planCfg = getPlanConfigByKey(normalizedKey);
    const isFree = normalizedKey === 'free';

    const useOfferPricing =
      typeof body?.is_launch_offer === 'boolean' ? body.is_launch_offer : elig.isEligible;

    // Resolve INR rupee amount cleanly (never confuse rupees with paise)
    let amountRupees = 0;
    if (!isFree) {
      if (typeof body?.amount === 'number' && !isNaN(body.amount) && body.amount >= 0) {
        amountRupees = Number(body.amount.toFixed(2));
      } else if (
        typeof body?.amount_minor === 'number' &&
        !isNaN(body.amount_minor) &&
        body.amount_minor >= 0
      ) {
        amountRupees = Number((body.amount_minor / 100).toFixed(2));
      } else {
        amountRupees = useOfferPricing ? planCfg.offerPrice : planCfg.regularPrice;
      }
    }

    const durationMonths =
      typeof body?.duration_months === 'number' && !isNaN(body.duration_months)
        ? Math.max(0, Math.round(body.duration_months))
        : planCfg.durationMonths;

    const nowIso = new Date().toISOString();
    const startIso = body?.subscription_start_date
      ? new Date(body.subscription_start_date).toISOString()
      : nowIso;

    let endIso: string;
    if (isFree) {
      const regMs = shopRow.created_at ? new Date(shopRow.created_at).getTime() : Date.now();
      endIso = new Date(regMs + 365 * 86400000).toISOString();
    } else if (body?.subscription_end_date) {
      endIso = new Date(body.subscription_end_date).toISOString();
    } else {
      const endDate = new Date(startIso);
      endDate.setMonth(endDate.getMonth() + (durationMonths || 1));
      endIso = endDate.toISOString();
    }

    // DB constraints on public.subscriptions:
    //   plan CHECK (plan IN ('free', 'pro'))
    //   status CHECK (status IN ('active', 'trialing', 'past_due', 'cancelled', 'expired'))
    const rawPayStatus = String(body?.payment_status || body?.status || 'Success').toLowerCase();
    let dbStatus: 'active' | 'trialing' | 'past_due' | 'cancelled' | 'expired' = 'active';
    if (!isFree) {
      if (rawPayStatus === 'pending' || rawPayStatus === 'past_due') dbStatus = 'past_due';
      else if (rawPayStatus === 'failed' || rawPayStatus === 'cancelled') dbStatus = 'cancelled';
      else if (rawPayStatus === 'expired') dbStatus = 'expired';
      else dbStatus = 'active';
    }

    const offerTag = !isFree && useOfferPricing ? ' (50% Offer)' : '';
    const computedInterval = isFree
      ? 'lifetime'
      : durationMonths === 1
      ? `1 Month${offerTag}`
      : `${durationMonths} Months${offerTag}`;

    const planNameDisplay = isFree
      ? 'Free Plan (100 Quota)'
      : String(body?.plan_name || `${planCfg.shortLabel}${offerTag}`).trim();

    const paymentType = String(body?.payment_type || 'MANUAL').trim();
    const paymentRef = String(
      body?.payment_reference ||
        body?.reference ||
        `${isFree ? 'FREE_RESET' : 'MANUAL_ADMIN'}_${Date.now()}`
    ).trim();
    const cashfreeOrderId = isFree
      ? null
      : String(body?.cashfree_order_id || `manual-admin-${paymentType.toLowerCase()}`).trim();

    const noteParts: string[] = [];
    if (body?.note) noteParts.push(String(body.note).trim());
    if (!isFree) {
      noteParts.push(
        `Tier: ${useOfferPricing ? '50% Welcome Offer (<=30d)' : 'Regular (>30d)'}`
      );
      if (body?.discount_type && body.discount_type !== 'None' && Number(body?.discount_value) > 0) {
        noteParts.push(`Discount: ${body.discount_type} ${body.discount_value}`);
      }
    }
    if (body?.updated_by) {
      noteParts.push(`By: ${String(body.updated_by).trim()}`);
    }
    const adminNotes = noteParts.join(' | ') || null;

    const upsertPayload: Record<string, any> = {
      shop_id: shopId,
      plan: isFree ? 'free' : 'pro',
      plan_name: planNameDisplay,
      status: dbStatus,
      amount: amountRupees,
      interval: computedInterval,
      current_period_start: startIso,
      current_period_end: endIso,
      subscription_start_at: isFree ? null : startIso,
      subscription_end_at: isFree ? null : endIso,
      trial_end_at: isFree ? endIso : endIso,
      duration_months: isFree ? 0 : durationMonths,
      currency: 'INR',
      payment_method: isFree ? 'manual_admin' : paymentType,
      payment_reference: paymentRef,
      cashfree_order_id: cashfreeOrderId,
      admin_notes: adminNotes,
      updated_at: nowIso,
    };

    let { data: savedRow, error: upsertErr } = await supabase
      .from('subscriptions')
      .upsert(upsertPayload, { onConflict: 'shop_id' })
      .select('*')
      .single();

    // Fallback to core baseline columns if any extended column differs on remote schema
    if (upsertErr) {
      const baselinePayload: Record<string, any> = {
        shop_id: shopId,
        plan: isFree ? 'free' : 'pro',
        status: dbStatus,
        amount: amountRupees,
        interval: computedInterval,
        current_period_start: startIso,
        current_period_end: endIso,
        updated_at: nowIso,
      };
      const retry = await supabase
        .from('subscriptions')
        .upsert(baselinePayload, { onConflict: 'shop_id' })
        .select('*')
        .single();
      savedRow = retry.data;
      upsertErr = retry.error;
    }

    if (upsertErr || !savedRow) {
      return NextResponse.json(
        {
          success: false,
          error: upsertErr?.message || 'Failed to save subscription in Supabase.',
        },
        { status: 500 }
      );
    }

    // Best-effort audit log (no-op if optional)
    try {
      await supabase.from('audit_logs').insert({
        shop_id: shopId,
        action: isFree ? 'subscription.downgraded_to_free' : 'subscription.manual_upgraded',
        entity_type: 'subscription',
        entity_id: String(savedRow.id || shopId),
        metadata: {
          plan_key: normalizedKey,
          plan_name: planNameDisplay,
          amount_inr: amountRupees,
          duration_months: durationMonths,
          is_launch_offer: useOfferPricing,
          payment_type: paymentType,
          payment_status: body?.payment_status || 'Success',
          discount_type: body?.discount_type || 'None',
          discount_value: Number(body?.discount_value || 0),
          discount_amount: Number(body?.discount_amount || 0),
          base_amount: Number(body?.base_amount || amountRupees),
          updated_by: body?.updated_by || 'Admin Console',
          note: body?.note || '',
        },
      });
    } catch {
      // Optional audit trail
    }

    const enrichedResponse = {
      ...savedRow,
      plan_id: normalizedKey,
      plan_name: savedRow.plan_name || planNameDisplay,
      amount: Number(savedRow.amount ?? amountRupees),
      amount_minor: Math.round(Number(savedRow.amount ?? amountRupees) * 100),
      subscription_start_date: savedRow.subscription_start_at || savedRow.current_period_start || startIso,
      subscription_end_date: savedRow.subscription_end_at || savedRow.current_period_end || endIso,
      discount_type: body?.discount_type || 'None',
      discount_value: Number(body?.discount_value || 0),
      discount_amount: Number(body?.discount_amount || 0),
      base_amount: Number(body?.base_amount ?? amountRupees),
      payment_type: paymentType,
      payment_status: body?.payment_status || 'Success',
      note: body?.note || '',
      is_launch_offer: useOfferPricing,
    };

    return NextResponse.json({
      success: true,
      subscription: enrichedResponse,
      eligibility: elig,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save manual subscription.' },
      { status: 500 }
    );
  }
}
