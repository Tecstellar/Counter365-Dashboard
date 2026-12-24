import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function timingSafeEqualToken(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const rawId = params?.id ? decodeURIComponent(params.id).trim() : '';
  const cleanId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const token = (
    request.nextUrl.searchParams.get('t') ||
    request.nextUrl.searchParams.get('token') ||
    ''
  ).trim();

  if (!cleanId) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // Enforce link token presence before looking up or serving any receipt
  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Receipt link token is required.' },
      { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const supabase = createServiceSupabase();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);

  let query = supabase
    .from('bills')
    .select('id, shop_id, receipt_path, receipt_token, status, is_deleted');

  if (isUuid) {
    query = query.eq('id', cleanId);
  } else {
    const formattedNo = cleanId.startsWith('#') ? cleanId : `#${cleanId}`;
    query = query
      .or(`bill_number.eq.${formattedNo},bill_number.eq.${cleanId}`)
      .order('created_at', { ascending: false });
  }

  const { data: bill, error: billErr } = await query.limit(1).maybeSingle();
  if (billErr || !bill || bill.is_deleted || bill.status === 'cancelled') {
    return NextResponse.json(
      { success: false, error: 'Receipt not found.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  if (!bill.receipt_token || !timingSafeEqualToken(token, String(bill.receipt_token))) {
    return NextResponse.json(
      { success: false, error: 'Invalid receipt link token.' },
      { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  // Serve PDF via short-lived (5 min) signed URL from private 'receipts' bucket
  if (bill.receipt_path) {
    try {
      const { data: signedData, error: signErr } = await supabase.storage
        .from('receipts')
        .createSignedUrl(bill.receipt_path, 300);

      if (!signErr && signedData?.signedUrl) {
        return NextResponse.redirect(signedData.signedUrl, {
          status: 302,
          headers: {
            'Cache-Control': 'private, no-store, no-cache, must-revalidate',
          },
        });
      }
    } catch (err) {
      console.warn('Signed receipt URL generation notice:', err);
    }
  }

  // Fallback to token-verified interactive digital web bill viewer (/bill/[id]?t=...)
  const webBillUrl = new URL(`/bill/${bill.id}`, request.url);
  webBillUrl.searchParams.set('t', token);
  return NextResponse.redirect(webBillUrl, {
    status: 307,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
