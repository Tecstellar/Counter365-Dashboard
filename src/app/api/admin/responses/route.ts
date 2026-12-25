import { NextRequest, NextResponse } from 'next/server';
import {
  deleteServerResponseById,
  getMergedServerResponses,
  persistServerResponse,
} from '../../../../lib/adminResponsesStore';
import { createServiceSupabase } from '../../../../lib/supabase';
import { getSessionFromRequest } from '../../../../lib/session';
import { readSafeJsonArray } from '../../../../lib/safeJsonStore';
import { isPermanentTestAccount, isShopTestAccount } from '../../../../services/testAccountsService';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = createServiceSupabase();
  const { searchParams } = new URL(req.url);
  const shopId = searchParams.get('shop_id');

  try {
    const mergedList = await getMergedServerResponses(shopId);
    if (shopId) {
      return NextResponse.json({ success: true, responses: mergedList });
    }

    const [shopsRes, testAccountsRes, testAuditRes] = await Promise.allSettled([
      supabase.from('shops').select('id, name, owner_name, is_test_account'),
      supabase.from('test_accounts').select('shop_id'),
      supabase
        .from('audit_logs')
        .select('action, shop_id, metadata')
        .in('action', ['test_account.added', 'test_account.removed'])
        .order('created_at', { ascending: true }),
    ]);

    const testIds = new Set<string>();
    readSafeJsonArray<any>('test-accounts.json').forEach((t) => {
      if (t?.shop_id) testIds.add(t.shop_id);
    });
    if (testAccountsRes.status === 'fulfilled' && !testAccountsRes.value.error && testAccountsRes.value.data) {
      testAccountsRes.value.data.forEach((r: any) => {
        if (r?.shop_id) testIds.add(r.shop_id);
      });
    }
    if (testAuditRes.status === 'fulfilled' && !testAuditRes.value.error && testAuditRes.value.data) {
      testAuditRes.value.data.forEach((row: any) => {
        const sid = row.shop_id || row.metadata?.shop_id;
        if (!sid) return;
        if (row.action === 'test_account.removed') testIds.delete(sid);
        else testIds.add(sid);
      });
    }
    if (shopsRes.status === 'fulfilled' && !shopsRes.value.error && shopsRes.value.data) {
      shopsRes.value.data.forEach((s: any) => {
        if (isShopTestAccount(s, testIds, s.owner_name)) {
          testIds.add(s.id);
        }
      });
    }

    const filtered = mergedList.filter((r: any) => {
      const sid = String(r?.shop_id || '');
      if (sid && testIds.has(sid)) return false;
      if (
        isPermanentTestAccount({
          id: sid,
          name: r?.shop_name || '',
          owner_name: r?.contact_person || '',
          created_at: r?.created_at || '',
        })
      ) {
        return false;
      }
      return true;
    });

    return NextResponse.json({ success: true, responses: filtered });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    if (!body?.shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }
    const newResponse = await persistServerResponse(body);
    return NextResponse.json({ success: true, response: newResponse });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const r = String(session.role || '').trim().toLowerCase();
  if (r !== 'super admin' && r !== 'super_admin' && r !== 'admin') {
    return NextResponse.json({ success: false, error: 'Forbidden: admin role required.' }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'id parameter is required' }, { status: 400 });
    }

    await deleteServerResponseById(id);
    return NextResponse.json({ success: true, message: 'Response deleted' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
