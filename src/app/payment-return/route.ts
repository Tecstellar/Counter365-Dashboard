import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const PAYU_KEY = (process.env.PAYU_KEY || '').trim();
const PAYU_SALT = (process.env.PAYU_SALT || '').trim();
const PAYU_VERIFY_URL =
  (process.env.PAYU_ENV || 'PROD').toUpperCase() === 'TEST'
    ? 'https://test.payu.in/merchant/postservice?form=2'
    : 'https://info.payu.in/merchant/postservice?form=2';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function verifyPayUResponseHash(fields: Record<string, string>): boolean {
  if (!PAYU_KEY || !PAYU_SALT) return false;
  const receivedHash = String(fields.hash || '').trim().toLowerCase();
  if (!receivedHash || !fields.txnid || !fields.status) return false;

  const additionalCharges = fields.additionalCharges ? `${fields.additionalCharges}|` : '';
  const reverseStr = [
    PAYU_SALT,
    String(fields.status || ''),
    String(fields.udf10 || ''),
    String(fields.udf9 || ''),
    String(fields.udf8 || ''),
    String(fields.udf7 || ''),
    String(fields.udf6 || ''),
    String(fields.udf5 || ''),
    String(fields.udf4 || ''),
    String(fields.udf3 || ''),
    String(fields.udf2 || ''),
    String(fields.udf1 || ''),
    String(fields.email || ''),
    String(fields.firstname || ''),
    String(fields.productinfo || ''),
    String(fields.amount || ''),
    String(fields.txnid || ''),
    PAYU_KEY,
  ].join('|');

  const expected = crypto
    .createHash('sha512')
    .update(`${additionalCharges}${reverseStr}`)
    .digest('hex')
    .toLowerCase();

  if (expected.length !== receivedHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(receivedHash));
}

async function verifyPayUS2S(orderId: string, shopId: string): Promise<{
  isPaid: boolean;
  amount: number;
  mihpayid?: string;
  raw?: any;
}> {
  if (!orderId || !PAYU_KEY || !PAYU_SALT) return { isPaid: false, amount: 0 };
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
    if (!res.ok) return { isPaid: false, amount: 0 };
    const data = await res.json();
    const details = data?.transaction_details?.[orderId];
    if (!details) return { isPaid: false, amount: 0 };
    const ok =
      String(details.status || '').toLowerCase() === 'success' &&
      (!details.udf1 || String(details.udf1) === shopId);
    const amount = parseFloat(String(details.amt || details.amount || '0')) || 0;
    return {
      isPaid: ok,
      amount,
      mihpayid: details.mihpayid ? String(details.mihpayid) : undefined,
      raw: details,
    };
  } catch {
    return { isPaid: false, amount: 0 };
  }
}

function renderStatusHtml(orderId: string, isSuccess: boolean): NextResponse {
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${isSuccess ? 'Payment Successful' : 'Payment Verification Pending'} - Counter365</title>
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
      background: ${isSuccess ? '#10B981' : '#EF4444'};
      color: #FFFFFF;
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
  <div class="check-icon">${isSuccess ? '&#10003;' : '&#10007;'}</div>
  <h2 style="margin: 0 0 8px 0;">${isSuccess ? 'Payment Successful!' : 'Payment Not Verified'}</h2>
  <p style="color: #A3A3A3; margin: 0 0 16px 0;">
    ${isSuccess ? 'Your subscription is now active. Returning to Counter365 app...' : 'We could not verify this payment. Please check status inside the app.'}
  </p>
  <a id="app_link" class="btn" href="counter365://payment-return?order_id=${encodeURIComponent(orderId)}">Open Counter365 App</a>

  <script>
    setTimeout(function() {
      window.location.href = "counter365://payment-return?order_id=" + encodeURIComponent("${escapeHtml(orderId)}");
    }, 400);
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

// GET never activates or mutates subscriptions (prevents handmade query string bypasses)
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const orderId = (url.searchParams.get('order_id') || url.searchParams.get('txnid') || '').trim();
  let isSuccess = false;

  if (orderId) {
    try {
      const supabase = createServiceSupabase();
      const { data: processed } = await supabase
        .from('processed_payu_transactions')
        .select('txnid')
        .eq('txnid', orderId)
        .maybeSingle();
      isSuccess = Boolean(processed?.txnid);
    } catch {}
  }

  return renderStatusHtml(orderId, isSuccess);
}

// POST verifies PayU reverse hash + PayU S2S verify_payment + server payment_orders + atomic dedupe
export async function POST(request: NextRequest) {
  const fields: Record<string, string> = {};
  try {
    const formData = await request.formData();
    formData.forEach((value, key) => {
      fields[key] = typeof value === 'string' ? value : '';
    });
  } catch {
    const url = new URL(request.url);
    return renderStatusHtml(url.searchParams.get('order_id') || '', false);
  }

  const orderId = (fields.txnid || '').trim();
  const status = (fields.status || '').toLowerCase();
  const shopId = (fields.udf1 || '').trim();

  let isSuccess = false;
  if (status === 'success' && orderId && shopId && UUID_REGEX.test(shopId)) {
    const hashOk = verifyPayUResponseHash(fields);
    if (hashOk) {
      const s2s = await verifyPayUS2S(orderId, shopId);
      if (s2s.isPaid) {
        const supabase = createServiceSupabase();
        const { data: rpcData, error: rpcErr } = await supabase.rpc('process_payu_payment_atomic', {
          p_txnid: orderId,
          p_shop_id: shopId,
          p_paid_amount: s2s.amount,
          p_mihpayid: s2s.mihpayid || null,
          p_gateway_payload: s2s.raw || null,
        });
        isSuccess = Boolean(!rpcErr && rpcData?.success);
      }
    }
  }

  return renderStatusHtml(orderId, isSuccess);
}
