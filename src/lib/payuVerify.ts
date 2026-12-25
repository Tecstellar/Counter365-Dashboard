import crypto from 'crypto';
import { createServiceSupabase } from './supabase';

const PAYU_KEY = (process.env.PAYU_KEY || '').trim();
const PAYU_SALT = (process.env.PAYU_SALT || '').trim();
const PAYU_VERIFY_URL =
  (process.env.PAYU_ENV || 'PROD').toUpperCase() === 'TEST'
    ? 'https://test.payu.in/merchant/postservice?form=2'
    : 'https://info.payu.in/merchant/postservice?form=2';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function verifyPayUResponseHash(fields: Record<string, string>): boolean {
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

export async function verifyPayUS2S(orderId: string, shopId: string): Promise<{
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

export async function parsePayUCallbackBody(request: Request): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};
  const contentType = String(request.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('application/json')) {
    const json = await request.json();
    if (json && typeof json === 'object') {
      Object.entries(json).forEach(([k, v]) => {
        fields[k] = v == null ? '' : String(v);
      });
    }
    return fields;
  }

  try {
    const formData = await request.formData();
    formData.forEach((value, key) => {
      fields[key] = typeof value === 'string' ? value : '';
    });
  } catch {
    const text = await request.text();
    const params = new URLSearchParams(text);
    params.forEach((value, key) => {
      fields[key] = value;
    });
  }
  return fields;
}

export async function verifyAndActivatePayUOrder(fields: Record<string, string>): Promise<{
  success: boolean;
  orderId: string;
}> {
  const orderId = (fields.txnid || '').trim();
  const status = (fields.status || '').toLowerCase();
  const shopId = (fields.udf1 || '').trim();

  if (status !== 'success' || !orderId || !shopId || !UUID_REGEX.test(shopId)) {
    return { success: false, orderId };
  }
  if (!verifyPayUResponseHash(fields)) {
    return { success: false, orderId };
  }

  const s2s = await verifyPayUS2S(orderId, shopId);
  if (!s2s.isPaid) {
    return { success: false, orderId };
  }

  const supabase = createServiceSupabase();
  const { data: rpcData, error: rpcErr } = await supabase.rpc('process_payu_payment_atomic', {
    p_txnid: orderId,
    p_shop_id: shopId,
    p_paid_amount: s2s.amount,
    p_mihpayid: s2s.mihpayid || null,
    p_gateway_payload: s2s.raw || null,
  });

  return {
    success: Boolean(!rpcErr && rpcData?.success),
    orderId,
  };
}
