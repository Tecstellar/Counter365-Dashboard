import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase';
import { readSafeJsonArray } from '../../../../lib/safeJsonStore';
import {
  getMergedServerResponses,
  persistServerResponse,
} from '../../../../lib/adminResponsesStore';
import {
  buildCustomerTrackingRoster,
  computeCustomerTrackingSummary,
  doesDateKeyMatchCallsWindow,
  getLocalDateKey,
} from '../../../../services/customerTrackingService';
import { buildTestExclusionContext } from '../../../../lib/testAccountFilter';
import { isPermanentTestAccount } from '../../../../services/testAccountsService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const callsWindow = searchParams.get('callsWindow') || 'all';
    const customFrom = searchParams.get('from') || '';
    const customTo = searchParams.get('to') || '';

    const [
      shopsRes,
      profilesRes,
      membersRes,
      billsRes,
      customersRes,
      subsRes,
      paymentsRes,
      deletionsRes,
      responses,
      testAccountsRes,
      testAuditRes,
    ] = await Promise.allSettled([
      supabase.from('shops').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*'),
      supabase.from('shop_members').select('*'),
      supabase
        .from('bills')
        .select('*'),
      supabase.from('customers').select('id, shop_id'),
      supabase.from('subscriptions').select('*'),
      supabase.from('payments').select('id, shop_id, status, amount, amount_minor, created_at'),
      supabase.from('account_deletions').select('*').order('deleted_at', { ascending: false }),
      getMergedServerResponses(),
      supabase.from('test_accounts').select('shop_id'),
      supabase
        .from('audit_logs')
        .select('*')
        .in('action', ['test_account.added', 'test_account.removed'])
        .order('created_at', { ascending: true }),
    ]);

    const shops =
      shopsRes.status === 'fulfilled' && !shopsRes.value.error ? shopsRes.value.data || [] : [];
    const profiles =
      profilesRes.status === 'fulfilled' && !profilesRes.value.error
        ? profilesRes.value.data || []
        : [];
    const shopMembers =
      membersRes.status === 'fulfilled' && !membersRes.value.error ? membersRes.value.data || [] : [];
    const bills =
      billsRes.status === 'fulfilled' && !billsRes.value.error ? billsRes.value.data || [] : [];
    const customers =
      customersRes.status === 'fulfilled' && !customersRes.value.error
        ? customersRes.value.data || []
        : [];
    const subscriptions =
      subsRes.status === 'fulfilled' && !subsRes.value.error ? subsRes.value.data || [] : [];
    const payments =
      paymentsRes.status === 'fulfilled' && !paymentsRes.value.error
        ? paymentsRes.value.data || []
        : [];
    const deletions =
      deletionsRes.status === 'fulfilled' && !deletionsRes.value.error
        ? deletionsRes.value.data || []
        : [];
    const mergedResponses = responses.status === 'fulfilled' ? responses.value || [] : [];

    // Resolve test account IDs from file + audit_logs replay
    const testAccountIds = new Set<string>();
    const localTests = readSafeJsonArray<any>('test-accounts.json');
    localTests.forEach((t) => {
      if (t?.shop_id) testAccountIds.add(t.shop_id);
    });
    if (testAccountsRes.status === 'fulfilled' && !testAccountsRes.value.error && testAccountsRes.value.data) {
      testAccountsRes.value.data.forEach((row: any) => {
        if (row?.shop_id) testAccountIds.add(row.shop_id);
      });
    }
    if (testAuditRes.status === 'fulfilled' && !testAuditRes.value.error && testAuditRes.value.data) {
      testAuditRes.value.data.forEach((row: any) => {
        const sid = row.shop_id || row.metadata?.shop_id;
        if (!sid) return;
        if (row.action === 'test_account.removed') testAccountIds.delete(sid);
        else testAccountIds.add(sid);
      });
    }

    const testExclusion = buildTestExclusionContext({
      shops,
      profiles,
      shopMembers,
      bills,
      testAccountIds,
    });

    const productionResponses = mergedResponses.filter((r: any) => {
      const sid = String(r?.shop_id || '');
      if (sid && testExclusion.testShopIds.has(sid)) return false;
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

    const roster = buildCustomerTrackingRoster({
      shops,
      profiles,
      shopMembers,
      bills,
      customers,
      subscriptions,
      payments,
      deletions,
      responses: productionResponses,
      testAccountIds,
    });

    const summary = computeCustomerTrackingSummary(roster, callsWindow, customFrom, customTo);

    // Optionally return filtered call logs for the requested window
    const todayKey = getLocalDateKey(new Date());
    const filteredCalls =
      callsWindow === 'all'
        ? productionResponses
        : productionResponses.filter((r: any) =>
            doesDateKeyMatchCallsWindow(
              getLocalDateKey(r.created_at),
              callsWindow,
              customFrom,
              customTo,
              todayKey
            )
          );

    return NextResponse.json({
      success: true,
      roster,
      responses: filteredCalls,
      allResponsesCount: productionResponses.length,
      summary,
      updatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load customer tracking' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }
    const saved = await persistServerResponse(body);
    return NextResponse.json({ success: true, response: saved });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save customer tracking response' },
      { status: 500 }
    );
  }
}
