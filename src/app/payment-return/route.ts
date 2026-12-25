import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '@/lib/supabase';
import { parsePayUCallbackBody, verifyAndActivatePayUOrder } from '@/lib/payuVerify';

export const dynamic = 'force-dynamic';

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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
  let orderId = '';
  let isSuccess = false;
  try {
    const fields = await parsePayUCallbackBody(request);
    const result = await verifyAndActivatePayUOrder(fields);
    orderId = result.orderId;
    isSuccess = result.success;
  } catch {
    const url = new URL(request.url);
    orderId = url.searchParams.get('order_id') || '';
  }

  return renderStatusHtml(orderId, isSuccess);
}
