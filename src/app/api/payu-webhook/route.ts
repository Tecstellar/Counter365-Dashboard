import { NextRequest, NextResponse } from 'next/server';
import { parsePayUCallbackBody, verifyAndActivatePayUOrder } from '@/lib/payuVerify';

export const dynamic = 'force-dynamic';

/**
 * Server-to-Server PayU Webhook (receives PayU notify / S2S callback even if customer closes browser before redirect).
 * Uses identical reverse-hash + PayU verify_payment S2S + atomic idempotent transaction processing.
 */
export async function POST(request: NextRequest) {
  try {
    const fields = await parsePayUCallbackBody(request);
    const result = await verifyAndActivatePayUOrder(fields);

    if (!result.success) {
      return NextResponse.json(
        { success: false, orderId: result.orderId, error: 'Payment verification failed or pending' },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, orderId: result.orderId });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Webhook processing error' },
      { status: 500 }
    );
  }
}
