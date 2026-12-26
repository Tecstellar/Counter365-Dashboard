import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const PAYU_KEY = (process.env.PAYU_KEY || '').trim();
const PAYU_SALT = (process.env.PAYU_SALT || '').trim();
const PAYU_BASE_URL =
  (process.env.PAYU_ENV || 'PROD').toUpperCase() === 'TEST'
    ? 'https://test.payu.in/_payment'
    : 'https://secure.payu.in/_payment';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLAN_PRICES: Record<string, { price: number; offerPrice: number; name: string }> = {
  '1_month': { price: 1178.82, offerPrice: 588.82, name: '1Month' },
  '3_months': { price: 3538.82, offerPrice: 1768.82, name: '3Months' },
  '6_months': { price: 6488.82, offerPrice: 3538.82, name: '6Months' },
  '1_year': { price: 11798.82, offerPrice: 5898.82, name: '12Months' },
};

function calculateSha512(text: string): string {
  return crypto.createHash('sha512').update(text).digest('hex').toLowerCase();
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function extractParamsFromSearch(url: URL): Record<string, string> {
  return {
    planId: url.searchParams.get('planId') || url.searchParams.get('plan') || '1_year',
    shopId: (url.searchParams.get('shopId') || '').trim(),
    shopName: url.searchParams.get('shopName') || 'Counter365',
    phone: url.searchParams.get('phone') || '9999999999',
    email: url.searchParams.get('email') || 'billing@counterpro.app',
    offer: url.searchParams.get('offer') || '',
  };
}

async function handleCreatePayUCheckout(request: NextRequest, input: Record<string, string>) {
  if (!PAYU_KEY || !PAYU_SALT) {
    return NextResponse.json(
      { success: false, error: 'PAYU_KEY and PAYU_SALT must be configured in server environment.' },
      { status: 500 }
    );
  }

  const url = new URL(request.url);
  const rawPlanId = input.planId || '1_year';
  const planId = PLAN_PRICES[rawPlanId] ? rawPlanId : '1_year';
  const shopId = (input.shopId || '').trim();
  const shopName = input.shopName || 'Counter365';
  const customerPhone = input.phone || '9999999999';
  const customerEmail = input.email || 'billing@counterpro.app';
  const offerParam = input.offer || '';

  if (!shopId || !UUID_REGEX.test(shopId)) {
    return NextResponse.json(
      { success: false, error: 'A valid shopId UUID is required.' },
      { status: 400 }
    );
  }

  // Authoritative server-side shop validation & 30-day launch offer check (NEVER trust URL amount!)
  const supabase = createServiceSupabase();
  const { data: shopRow, error: shopErr } = await supabase
    .from('shops')
    .select('id, name, created_at')
    .eq('id', shopId)
    .maybeSingle();

  if (shopErr || !shopRow?.id) {
    return NextResponse.json(
      { success: false, error: 'Shop not found.' },
      { status: 404 }
    );
  }

  // Rate limit order creation per shop (max 5 pending orders within 60 seconds)
  const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
  const { count: recentCount } = await supabase
    .from('payment_orders')
    .select('txnid', { count: 'exact', head: true })
    .eq('shop_id', shopId)
    .gte('created_at', oneMinuteAgo);

  if ((recentCount ?? 0) >= 5) {
    return NextResponse.json(
      { success: false, error: 'Too many payment attempts. Please wait a minute before trying again.' },
      { status: 429 }
    );
  }

  const plan = PLAN_PRICES[planId];
  const regMs = shopRow.created_at ? new Date(shopRow.created_at).getTime() : NaN;
  const isOfferEligible = !isNaN(regMs) && Date.now() < regMs + 30 * 24 * 60 * 60 * 1000;
  const useOffer = isOfferEligible && offerParam !== 'false';
  const authoritativePrice = Number((useOffer ? plan.offerPrice : plan.price).toFixed(2));
  const formattedAmount = authoritativePrice.toFixed(2);

  const randHex = crypto.randomBytes(3).toString('hex');
  const safeTxnId = `cpro_${shopId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}_${Date.now()}_${randHex}`;

  const { error: orderInsertErr } = await supabase.from('payment_orders').insert({
    txnid: safeTxnId,
    shop_id: shopId,
    plan_id: planId,
    expected_amount: authoritativePrice,
    is_launch_offer: useOffer,
    currency: 'INR',
    status: 'created',
    source: 'dashboard_pay',
  });

  if (orderInsertErr) {
    return NextResponse.json(
      { success: false, error: 'Failed to create payment order.' },
      { status: 500 }
    );
  }

  const cleanPhone = customerPhone.replace(/[^0-9]/g, '').slice(-10) || '9999999999';
  const email = customerEmail.includes('@') ? customerEmail.trim() : 'billing@counterpro.app';
  const cleanName = (shopRow.name || shopName || 'Counter365')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .slice(0, 50) || 'Counter365 Customer';
  const productInfo = `Counter365_${plan.name}_Subscription`;
  const returnUrl = `${url.origin}/payment-return?order_id=${encodeURIComponent(safeTxnId)}`;

  const udf1 = shopId;
  const udf2 = planId;
  const udf3 = 'subscription';
  const udf4 = 'Counter365';
  const udf5 = '';

  const hashString = [
    PAYU_KEY,
    safeTxnId,
    formattedAmount,
    productInfo,
    cleanName,
    email,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    '', '', '', '', '',
    PAYU_SALT,
  ].join('|');

  const hash = calculateSha512(hashString);

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PayU Checkout - Counter365</title>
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
    .spinner {
      width: 50px;
      height: 50px;
      border: 4px solid rgba(255, 255, 255, 0.2);
      border-top-color: #FFFFFF;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin-bottom: 20px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .btn {
      margin-top: 20px;
      background: #FFFFFF;
      color: #0A0A0A;
      font-size: 15px;
      font-weight: 700;
      padding: 12px 24px;
      border-radius: 8px;
      border: none;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="spinner"></div>
  <h2 style="margin: 0 0 8px 0;">Connecting to PayU...</h2>
  <p style="color: #A3A3A3; margin: 0 0 16px 0;">Opening secure checkout for &#8377;${escapeHtml(formattedAmount)}</p>

  <form id="payu_checkout_form" method="POST" action="${escapeHtml(PAYU_BASE_URL)}">
    <input type="hidden" name="key" value="${escapeHtml(PAYU_KEY)}" />
    <input type="hidden" name="txnid" value="${escapeHtml(safeTxnId)}" />
    <input type="hidden" name="amount" value="${escapeHtml(formattedAmount)}" />
    <input type="hidden" name="productinfo" value="${escapeHtml(productInfo)}" />
    <input type="hidden" name="firstname" value="${escapeHtml(cleanName)}" />
    <input type="hidden" name="email" value="${escapeHtml(email)}" />
    <input type="hidden" name="phone" value="${escapeHtml(cleanPhone)}" />
    <input type="hidden" name="surl" value="${escapeHtml(returnUrl)}" />
    <input type="hidden" name="furl" value="${escapeHtml(returnUrl)}" />
    <input type="hidden" name="service_provider" value="payu_paisa" />
    <input type="hidden" name="hash" value="${escapeHtml(hash)}" />
    <input type="hidden" name="udf1" value="${escapeHtml(udf1)}" />
    <input type="hidden" name="udf2" value="${escapeHtml(udf2)}" />
    <input type="hidden" name="udf3" value="${escapeHtml(udf3)}" />
    <input type="hidden" name="udf4" value="${escapeHtml(udf4)}" />
    <input type="hidden" name="udf5" value="${escapeHtml(udf5)}" />
    <noscript>
      <button type="submit" class="btn">Proceed to Pay</button>
    </noscript>
  </form>

  <script>
    document.getElementById('payu_checkout_form').submit();
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}

export async function GET(request: NextRequest) {
  return handleCreatePayUCheckout(request, extractParamsFromSearch(new URL(request.url)));
}

export async function POST(request: NextRequest) {
  let body: Record<string, string> = {};
  try {
    const contentType = String(request.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const json = await request.json();
      body = {
        planId: String(json?.planId || json?.plan || '1_year'),
        shopId: String(json?.shopId || '').trim(),
        shopName: String(json?.shopName || 'Counter365'),
        phone: String(json?.phone || '9999999999'),
        email: String(json?.email || 'billing@counterpro.app'),
        offer: String(json?.offer ?? ''),
      };
    } else {
      const formData = await request.formData();
      body = {
        planId: String(formData.get('planId') || formData.get('plan') || '1_year'),
        shopId: String(formData.get('shopId') || '').trim(),
        shopName: String(formData.get('shopName') || 'Counter365'),
        phone: String(formData.get('phone') || '9999999999'),
        email: String(formData.get('email') || 'billing@counterpro.app'),
        offer: String(formData.get('offer') ?? ''),
      };
    }
  } catch {
    body = extractParamsFromSearch(new URL(request.url));
  }
  return handleCreatePayUCheckout(request, body);
}
