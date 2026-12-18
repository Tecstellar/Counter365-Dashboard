import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase';
import { readSafeJsonArray, writeSafeJsonArray } from '../../../../lib/safeJsonStore';
import { isExcludedDemoShopName } from '../../../../services/shopsService';
import { buildTestExclusionContext, isDummyOrAuditAccount } from '../../../../lib/testAccountFilter';

export const dynamic = 'force-dynamic';

const OTP_SESSIONS_FILE = 'otp-sessions.json';
const DISMISSED_SIGNUPS_FILE = 'dismissed-incomplete-signups.json';

function normalizePhone10(phone?: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '').slice(-10);
}

function formatIndianPhone(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return raw || '—';
}

function isWithinPeriod(isoDate: string | null | undefined, period: string): boolean {
  if (!isoDate || period === 'all') return true;
  const ts = new Date(isoDate).getTime();
  if (isNaN(ts)) return true;
  const days = period === '7days' ? 7 : period === '90days' ? 90 : 30;
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || '30days';

    const [
      shopsRes,
      profilesRes,
      membersRes,
      deletionsRes,
      otpTableRes,
      auditRes,
      testAccountsRes,
    ] = await Promise.allSettled([
      supabase.from('shops').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('shop_members').select('*'),
      supabase.from('account_deletions').select('*'),
      supabase.from('otp_sessions').select('*').order('created_at', { ascending: false }).limit(2000),
      supabase
        .from('audit_logs')
        .select('*')
        .in('action', ['otp_session.logged', 'incomplete_signup.dismissed', 'test_account.added', 'test_account.removed'])
        .order('created_at', { ascending: true }),
      supabase.from('test_accounts').select('*'),
    ]);

    const shops: any[] =
      shopsRes.status === 'fulfilled' && !shopsRes.value.error ? shopsRes.value.data || [] : [];
    const profiles: any[] =
      profilesRes.status === 'fulfilled' && !profilesRes.value.error
        ? profilesRes.value.data || []
        : [];
    const shopMembers: any[] =
      membersRes.status === 'fulfilled' && !membersRes.value.error ? membersRes.value.data || [] : [];
    const deletions: any[] =
      deletionsRes.status === 'fulfilled' && !deletionsRes.value.error
        ? deletionsRes.value.data || []
        : [];

    const testAccountIdSet = new Set<string>();
    readSafeJsonArray<any>('test-accounts.json').forEach((t) => {
      if (t?.shop_id) testAccountIdSet.add(t.shop_id);
    });
    if (testAccountsRes.status === 'fulfilled' && !testAccountsRes.value.error && Array.isArray(testAccountsRes.value.data)) {
      testAccountsRes.value.data.forEach((t: any) => {
        if (t?.shop_id) testAccountIdSet.add(t.shop_id);
      });
    }
    if (auditRes.status === 'fulfilled' && !auditRes.value.error && auditRes.value.data) {
      auditRes.value.data.forEach((log: any) => {
        if (log.action === 'test_account.added' && log.metadata?.shop_id) {
          testAccountIdSet.add(log.metadata.shop_id);
        } else if (log.action === 'test_account.removed' && log.metadata?.shop_id) {
          testAccountIdSet.delete(log.metadata.shop_id);
        }
      });
    }
    const testExclusion = buildTestExclusionContext({
      shops,
      profiles,
      shopMembers,
      testAccountIds: testAccountIdSet,
    });

    // Dismissed phone / session IDs (never touches profiles table)
    const dismissedKeys = new Set<string>();
    readSafeJsonArray<any>(DISMISSED_SIGNUPS_FILE).forEach((d) => {
      if (d?.phone) dismissedKeys.add(`p:${normalizePhone10(d.phone)}`);
      if (d?.id) dismissedKeys.add(`id:${d.id}`);
    });
    if (auditRes.status === 'fulfilled' && !auditRes.value.error && auditRes.value.data) {
      auditRes.value.data.forEach((log: any) => {
        if (log.action === 'incomplete_signup.dismissed') {
          const meta = log.metadata || {};
          if (meta.phone) dismissedKeys.add(`p:${normalizePhone10(meta.phone)}`);
          if (meta.id) dismissedKeys.add(`id:${meta.id}`);
        }
      });
    }

    const activeShopPhones = new Set<string>();
    const activeShopIds = new Set<string>();
    shops.forEach((s) => {
      if (isExcludedDemoShopName(s.name)) return;
      if (testExclusion.isShopExcluded(s)) return;
      activeShopIds.add(s.id);
      const p10 = normalizePhone10(s.phone);
      if (p10) activeShopPhones.add(p10);
    });

    const memberProfileIds = new Set<string>();
    shopMembers.forEach((m) => {
      if (m.user_id && activeShopIds.has(m.shop_id)) memberProfileIds.add(m.user_id);
      if (m.profile_id && activeShopIds.has(m.shop_id)) memberProfileIds.add(m.profile_id);
    });

    const deletedUserIds = new Set(deletions.map((d) => d.user_id).filter(Boolean));
    const deletedPhones = new Set(deletions.map((d) => normalizePhone10(d.phone)).filter(Boolean));

    // 1. INCOMPLETE PROFILES (Matches IronDrobe: logged-in accounts / shops missing complete business profile details)
    const incompleteProfiles: any[] = [];
    const seenUids = new Set<string>();

    // Check registered shops missing owner/name/phone/location
    shops.forEach((s, idx) => {
      if (!s?.id || testExclusion.isShopExcluded(s)) return;
      const n = String(s.name || '').trim();
      const owner = String(s.owner_name || '').trim();
      const city = String(s.city || '').trim();
      const state = String(s.state || '').trim();
      const phone10 = normalizePhone10(s.phone);
      const isPlaceholderName = !n || /^(ts|cs)\d{6,}$/i.test(n);
      const hasMissingCore = isPlaceholderName || !phone10 || (!city && !state) || (!owner && isPlaceholderName);

      if (hasMissingCore) {
        const dt = new Date(s.created_at || Date.now());
        const shopCode = `CS${!isNaN(dt.getTime()) ? dt.getFullYear() : 2026}${
          !isNaN(dt.getTime()) ? String(dt.getMonth() + 1).padStart(2, '0') : '01'
        }${String(idx + 1).padStart(4, '0')}`;
        const uid = s.owner_profile_id || s.id;
        seenUids.add(uid);
        const cleanShopName = !isPlaceholderName ? n : '';
        const cleanOwnerName =
          owner && owner.toLowerCase() !== 'shop owner' && owner.toLowerCase() !== 'owner'
            ? owner
            : '';
        incompleteProfiles.push({
          uid,
          ownerName: cleanShopName || cleanOwnerName || '',
          phone: phone10 ? formatIndianPhone(phone10) : '—',
          email: s.email || '—',
          shopId: s.id,
          shopCode,
          status: 'Incomplete profile',
          createdAt: s.created_at || null,
          lastSignInAt: s.updated_at || s.created_at || null,
          platform: 'Android',
          webOrApp: 'App',
          shopObj: s,
        });
      }
    });

    // Check profiles who authenticated in Supabase (`profiles`) but have not created/joined a shop yet
    profiles.forEach((p, idx) => {
      if (!p?.id || seenUids.has(p.id)) return;
      if (testExclusion.isProfileExcluded(p)) return;
      if (memberProfileIds.has(p.id) || deletedUserIds.has(p.id)) return;
      const p10 = normalizePhone10(p.phone);
      if (p10 && (activeShopPhones.has(p10) || deletedPhones.has(p10))) return;

      const dt = new Date(p.created_at || Date.now());
      const fallbackCode = `CS${!isNaN(dt.getTime()) ? dt.getFullYear() : 2026}${
        !isNaN(dt.getTime()) ? String(dt.getMonth() + 1).padStart(2, '0') : '01'
      }${String(idx + 1).padStart(4, '0')}`;

      const rawProfName = String(p.full_name || (p as any).name || '').trim();
      const cleanProfName =
        rawProfName &&
        rawProfName.toLowerCase() !== 'shop owner' &&
        rawProfName.toLowerCase() !== 'owner'
          ? rawProfName
          : '';

      incompleteProfiles.push({
        uid: p.id,
        ownerName: cleanProfName,
        phone: p10 ? formatIndianPhone(p10) : '—',
        email: (p as any).email || '—',
        shopId: null,
        shopCode: fallbackCode,
        status: 'Incomplete profile',
        createdAt: p.created_at || null,
        lastSignInAt: p.updated_at || p.created_at || null,
        platform: (p as any).platform || 'Android',
        webOrApp: (p as any).web_or_app || 'App',
        profileObj: p,
      });
    });

    // 2. OTP DROP-OFFS (Real sessions from `otp_sessions` + local/audit fallback, latest session per phone)
    const rawOtpSessions: any[] = [];
    if (otpTableRes.status === 'fulfilled' && !otpTableRes.value.error && Array.isArray(otpTableRes.value.data)) {
      rawOtpSessions.push(...otpTableRes.value.data);
    }
    readSafeJsonArray<any>(OTP_SESSIONS_FILE).forEach((row) => rawOtpSessions.push(row));
    if (auditRes.status === 'fulfilled' && !auditRes.value.error && auditRes.value.data) {
      auditRes.value.data.forEach((log: any) => {
        if (log.action === 'otp_session.logged' && log.metadata) {
          rawOtpSessions.push({ id: log.id, created_at: log.created_at, ...log.metadata });
        }
      });
    }

    const totalScanned = rawOtpSessions.length;
    const groupedByPhone = new Map<string, any[]>();

    rawOtpSessions.forEach((sess) => {
      const p10 = normalizePhone10(sess.phone);
      if (!p10) return;
      if (testExclusion.testPhones.has(p10) || isDummyOrAuditAccount(null, p10)) return;
      if (activeShopPhones.has(p10) || deletedPhones.has(p10)) return;
      if (dismissedKeys.has(`p:${p10}`) || (sess.id && dismissedKeys.has(`id:${sess.id}`))) return;
      if (!isWithinPeriod(sess.otp_sent_at || sess.created_at, period)) return;
      if (!groupedByPhone.has(p10)) groupedByPhone.set(p10, []);
      groupedByPhone.get(p10)!.push(sess);
    });

    const otpDropoffs: any[] = [];
    groupedByPhone.forEach((list, p10) => {
      list.sort(
        (a, b) =>
          new Date(b.otp_sent_at || b.created_at || 0).getTime() -
          new Date(a.otp_sent_at || a.created_at || 0).getTime()
      );
      const latest = list[0];
      const rawStatus = String(latest.status || 'expired').toLowerCase();
      if (rawStatus === 'verified') return;

      const expTs = latest.expires_at ? new Date(latest.expires_at).getTime() : 0;
      let status: 'Pending OTP' | 'OTP expired' | 'Wrong OTP' | 'Too many attempts' = 'OTP expired';
      let statusBucket: 'pending' | 'expired' | 'wrong' | 'blocked' = 'expired';

      if (rawStatus === 'blocked' || rawStatus === 'too_many_attempts') {
        status = 'Too many attempts';
        statusBucket = 'blocked';
      } else if (rawStatus === 'wrong' || rawStatus === 'wrong_otp') {
        status = 'Wrong OTP';
        statusBucket = 'wrong';
      } else if (rawStatus === 'pending' && (!expTs || expTs > Date.now())) {
        status = 'Pending OTP';
        statusBucket = 'pending';
      } else {
        status = 'OTP expired';
        statusBucket = 'expired';
      }

      const sendTotal = list.reduce((sum, item) => sum + Math.max(1, Number(item.send_count || 1)), 0);
      const rawSessionId = String(latest.session_id || latest.id || '');
      const shortSessionId = rawSessionId ? `…${rawSessionId.replace(/-/g, '').slice(-6)}` : '—';

      otpDropoffs.push({
        id: latest.id || `otp_${p10}`,
        phone: formatIndianPhone(p10),
        rawPhone: p10,
        status,
        statusBucket,
        otpSent: latest.otp_sent_at || latest.created_at,
        expires: latest.expires_at || null,
        attempts: Number(latest.attempts || 0),
        otpSendsCount: sendTotal,
        sessionId: shortSessionId,
      });
    });

    otpDropoffs.sort(
      (a, b) => new Date(b.otpSent || 0).getTime() - new Date(a.otpSent || 0).getTime()
    );

    const summary = {
      incomplete: otpDropoffs.length,
      pending: otpDropoffs.filter((s) => s.statusBucket === 'pending').length,
      expired: otpDropoffs.filter((s) => s.statusBucket === 'expired').length,
      wrongOtp: otpDropoffs.filter((s) => s.statusBucket === 'wrong').length,
      blocked: otpDropoffs.filter((s) => s.statusBucket === 'blocked').length,
      incompleteProfiles: incompleteProfiles.length,
      totalScanned,
    };

    return NextResponse.json({
      success: true,
      period,
      summary,
      incompleteProfiles,
      otpDropoffs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load incomplete signups' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = normalizePhone10(body.phone);
    if (!phone) {
      return NextResponse.json({ success: false, error: 'Valid phone number is required' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const record = {
      id: body.id || `otp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      phone,
      status: body.status || 'pending',
      otp_sent_at: body.otp_sent_at || now,
      expires_at: body.expires_at || new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      attempts: Number(body.attempts || 0),
      send_count: Number(body.send_count || 1),
      session_id: body.session_id || `sess_${Date.now().toString(36)}`,
      platform: body.platform || 'Android',
      created_at: now,
    };

    try {
      await supabase.from('otp_sessions').insert([record]);
    } catch {
      // ignore if table not migrated yet
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'otp_session.logged',
          entity_type: 'otp_session',
          entity_id: record.id,
          metadata: record,
        },
      ]);
    } catch {
      // ignore
    }

    const local = readSafeJsonArray<any>(OTP_SESSIONS_FILE);
    local.unshift(record);
    writeSafeJsonArray(OTP_SESSIONS_FILE, local);

    return NextResponse.json({ success: true, session: record });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id') || '';
    const phone = normalizePhone10(searchParams.get('phone'));

    if (!id && !phone) {
      return NextResponse.json({ success: false, error: 'phone or id is required' }, { status: 400 });
    }

    // Safely remove ONLY OTP session / rate-limit state — NEVER deletes user `profiles`
    const currentOtp = readSafeJsonArray<any>(OTP_SESSIONS_FILE);
    writeSafeJsonArray(
      OTP_SESSIONS_FILE,
      currentOtp.filter((item) => !(phone && normalizePhone10(item.phone) === phone) && !(id && item.id === id))
    );

    const dismissed = readSafeJsonArray<any>(DISMISSED_SIGNUPS_FILE);
    dismissed.unshift({ id, phone, dismissed_at: new Date().toISOString() });
    writeSafeJsonArray(DISMISSED_SIGNUPS_FILE, dismissed);

    try {
      if (phone) await supabase.from('otp_sessions').delete().ilike('phone', `%${phone}%`);
      if (id) await supabase.from('otp_sessions').delete().eq('id', id);
    } catch {
      // ignore if table missing
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'incomplete_signup.dismissed',
          entity_type: 'otp_session',
          entity_id: id || phone,
          metadata: { id, phone, dismissed_at: new Date().toISOString() },
        },
      ]);
    } catch {
      // ignore
    }

    return NextResponse.json({
      success: true,
      message: 'Cleared OTP session and rate-limit records without affecting user accounts.',
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Delete failed' }, { status: 500 });
  }
}
