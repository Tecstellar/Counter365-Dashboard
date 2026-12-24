import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const PLAN_MONTHS: Record<string, number> = {
  '1_month': 1,
  '3_months': 3,
  '6_months': 6,
  '1_year': 12,
};

const PAYU_KEY = process.env.PAYU_KEY || 'pb2hmj';
const PAYU_SALT = process.env.PAYU_SALT || 'VDuaf8T1VyvlXyrn63BTsIKsJKuCZev7';
const PAYU_VERIFY_URL =
  (process.env.PAYU_ENV || 'PROD').toUpperCase() === 'TEST'
    ? 'https://test.payu.in/merchant/postservice?form=2'
    : 'https://info.payu.in/merchant/postservice?form=2';

async function verifyPayUS2S(orderId: string, shopId: string): Promise<boolean> {
  if (!orderId) return false;
  try {
    const hash = crypto
      .createHash('sha512')
      .update(`${PAYU_KEY}|verify_payment|${orderId}|${PAYU_SALT}`)
      .digest('hex')
      .toLowerCase();
    const res = await fetch(PAYU_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key: PAYU_KEY, command: 'verify_payment', var1: orderId, hash }).toString(),
    });
    if (!res.ok) return false;
    const data = await res.json();
    const details = data?.transaction_details?.[orderId];
    if (!details) return false;
    return String(details.status || '').toLowerCase() === 'success' && (!details.udf1 || String(details.udf1) === shopId);
  } catch {
    return false;
  }
}

async function activateSubscriptionInDb(shopId: string, planId: string, orderId: string, amount?: number) {
  try {
    if (!shopId || !orderId) return;
    const verified = await verifyPayUS2S(orderId, shopId);
    if (!verified) {
      console.warn(`[PayU Return] Rejected unverified activation for shop ${shopId}, order ${orderId}`);
      return;
    }

    const months = PLAN_MONTHS[planId] || 12;
    const now = new Date();
    const startDate = now.toISOString();
    const endDate = new Date(now.getTime() + months * 30 * 24 * 60 * 60 * 1000).toISOString();

    const payload = {
      shop_id: shopId,
      plan: 'pro',
      status: 'active',
      amount: amount || 0,
      interval: `${months} Months`,
      current_period_start: startDate,
      current_period_end: endDate,
      subscription_start_at: startDate,
      subscription_end_at: endDate,
      payment_reference: orderId,
      cashfree_order_id: orderId,
      currency: 'INR',
      duration_months: months,
      updated_at: startDate,
    };

    const supabase = createServiceSupabase();
    await (supabase.from('subscriptions') as any).upsert(payload, { onConflict: 'shop_id' });
    console.log(`[PayU Return] Successfully activated ${months} months subscription for shop ${shopId}`);
  } catch (err) {
    console.error('[PayU Return] Failed to activate subscription in DB:', err);
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get('order_id') || url.searchParams.get('txnid') || '';
  const shopId = url.searchParams.get('udf1') || '';
  const planId = url.searchParams.get('udf2') || '1_year';
  const status = (url.searchParams.get('status') || '').toLowerCase();

  if (status === 'success' && shopId) {
    await activateSubscriptionInDb(shopId, planId, orderId);
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Payment Successful - Counter365</title>
  <style>
    body {
      background-color: #0A0A0A;
      color: #FFFFFF;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      text-align: center;
      padding: 24px;
    }
    .check-icon {
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: #FFFFFF;
      color: #0A0A0A;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 36px;
      margin-bottom: 20px;
    }
    .btn {
      margin-top: 24px;
      background: #FFFFFF;
      color: #0A0A0A;
      font-size: 16px;
      font-weight: 700;
      padding: 14px 28px;
      border-radius: 10px;
      text-decoration: none;
      display: inline-block;
    }
  </style>
</head>
<body>
  <div class="check-icon">&#10003;</div>
  <h2 style="margin: 0 0 8px 0;">Payment Successful!</h2>
  <p style="color: #A3A3A3; margin: 0 0 16px 0;">Your subscription is now active. Returning to Counter365 app...</p>
  <a id="app_link" class="btn" href="counter365://payment-return?order_id=${encodeURIComponent(orderId)}">Open Counter365 App</a>

  <script>
    setTimeout(function() {
      window.location.href = "counter365://payment-return?order_id=" + encodeURIComponent("${orderId}");
    }, 400);
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
    },
  });
}

export async function POST(request: NextRequest) {
  let orderId = '';
  let status = '';
  let shopId = '';
  let planId = '';
  let amount = 0;

  try {
    const formData = await request.formData();
    orderId = (formData.get('txnid') as string) || '';
    status = ((formData.get('status') as string) || '').toLowerCase();
    shopId = (formData.get('udf1') as string) || '';
    planId = (formData.get('udf2') as string) || '1_year';
    amount = parseFloat((formData.get('amount') as string) || '0');
  } catch (_) {
    const url = new URL(request.url);
    orderId = url.searchParams.get('order_id') || url.searchParams.get('txnid') || '';
    status = (url.searchParams.get('status') || '').toLowerCase();
    shopId = url.searchParams.get('udf1') || '';
    planId = url.searchParams.get('udf2') || '1_year';
  }

  if (status === 'success' && shopId) {
    await activateSubscriptionInDb(shopId, planId, orderId, amount);
  }

  return GET(
    new NextRequest(
      new URL(
        `https://counter365.tecstellar.com/payment-return?order_id=${encodeURIComponent(orderId)}&status=${encodeURIComponent(status)}&udf1=${encodeURIComponent(shopId)}&udf2=${encodeURIComponent(planId)}`
      )
    )
  );
}
