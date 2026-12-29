'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Sidebar } from '../components/Sidebar';
import { LoginView } from '../components/auth/LoginView';
import { ResetPasswordModal } from '../components/modals/ResetPasswordModal';
import { AddUserAccountModal } from '../components/modals/AddUserAccountModal';
import { ShopDetailDrawer } from '../components/modals/ShopDetailDrawer';

// Views
import { DashboardView } from '../components/views/DashboardView';
import { DailyBillsView } from '../components/views/DailyBillsView';
import { DailyUserMetricsView } from '../components/views/DailyUserMetricsView';
import { RevenueTrendView } from '../components/views/RevenueTrendView';
import { SpendOnAdsView } from '../components/views/SpendOnAdsView';
import { CustomerTrackingView } from '../components/views/CustomerTrackingView';
import { SubscriptionPlansView } from '../components/views/SubscriptionPlansView';
import { IncompleteSignupsView } from '../components/views/IncompleteSignupsView';
import { UserDetailsView } from '../components/views/UserDetailsView';
import { GeographyView } from '../components/views/GeographyView';
import { OverviewView } from '../components/views/OverviewView';
import { ShopsCombinedView } from '../components/views/ShopsCombinedView';
import { ShopStaffView } from '../components/views/ShopStaffView';
import { PurchasesView } from '../components/views/PurchasesView';
import { ReportsView } from '../components/views/ReportsView';
import { SupportMessagesView } from '../components/views/SupportMessagesView';
import { InAppPopupsView } from '../components/views/InAppPopupsView';
import { PushBroadcastView } from '../components/views/PushBroadcastView';
import { AppTelemetryCombinedView } from '../components/views/AppTelemetryCombinedView';
import { AuditTrailView } from '../components/views/AuditTrailView';
import { SystemHealthView } from '../components/views/SystemHealthView';
import { AccountDeletionsView } from '../components/views/AccountDeletionsView';
import { TestAccountsView } from '../components/views/TestAccountsView';
import { CrmAddedUsersView } from '../components/views/CrmAddedUsersView';
import { ProductAnalyticsView } from '../components/views/ProductAnalyticsView';
import { GAAnalyticsView } from '../components/views/GAAnalyticsView';
import { DeleteAccountView } from '../components/views/DeleteAccountView';
import { PrivacyPolicyView } from '../components/views/PrivacyPolicyView';
import { ShopDetailPage } from '../components/views/ShopDetailPage';

// Contexts & Services
import { DateFilterProvider, useDateFilter } from '../context/DateFilterContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { fetchShops } from '../services/shopsService';
import {
  fetchTestAccountState,
  isShopTestAccount,
  TestAccountEntry,
  TestPhoneEntry,
} from '../services/testAccountsService';
import { buildTestExclusionContext } from '../lib/testAccountFilter';
import { resolveShopOwnerName } from '../utils/subscriptionStatus';
import { fetchProfiles, fetchStaff, fetchCustomers, fetchShopMembers } from '../services/usersService';
import { fetchBills, fetchPayments, fetchSubscriptions, subscribeToSubscriptions } from '../services/billingService';
import { fetchAccountDeletions, subscribeToAccountDeletions } from '../services/deletionsService';
import { fetchSupportMessages, subscribeToSupportMessages } from '../services/supportService';
import {
  fetchTelemetryRecords,
  fetchSystemHealthRecords,
  fetchSystemLogs,
  subscribeToTelemetryAndHealth,
} from '../services/telemetryAndHealthService';

import {
  Shop,
  Profile,
  Staff,
  ShopMember,
  Customer,
  Bill,
  Payment,
  AccountDeletion,
  SupportMessage,
  TelemetryRecord,
  SystemHealthRecord,
  SystemLogRecord,
} from '../types/database';
import { NavView } from '../types/dashboard';

function checkIsPrivacyUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const search = window.location.search.toLowerCase();
  return (
    path === '/privacy' ||
    path === '/privacy-policy' ||
    path === '/privacy-policies' ||
    path.startsWith('/privacy') ||
    hash.includes('privacy') ||
    search.includes('privacy')
  );
}

function checkIsDeleteAccountUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const search = window.location.search.toLowerCase();
  return (
    path === '/delete-account' ||
    path === '/delete-account/' ||
    path === '/delete' ||
    path === '/delete/' ||
    path === '/account-deletion' ||
    path.startsWith('/delete-account') ||
    hash.includes('delete-account') ||
    search.includes('delete-account')
  );
}

function convertToCSV(data: Record<string, any>[]): string {
  if (!data || data.length === 0) return '';
  const headers = Object.keys(data[0]);
  const rows = data.map((row) =>
    headers
      .map((header) => {
        const val = row[header] === null || row[header] === undefined ? '' : String(row[header]);
        const escaped = val.replace(/"/g, '""');
        return `"${escaped}"`;
      })
      .join(',')
  );
  return [headers.join(','), ...rows].join('\r\n');
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function MainDashboardContent() {
  const { user, logout, canAccessModule, isAdminOrSuperAdmin } = useAuth();
  const { selectedOption, setSelectedOption } = useDateFilter();

  // Remembered per tab, so a reload returns to the same page instead of Overview
  const [currentView, setCurrentView] = useState<NavView>(
    () => (typeof window !== 'undefined' && (sessionStorage.getItem('counter365_view') as NavView)) || 'overview'
  );
  useEffect(() => {
    sessionStorage.setItem('counter365_view', currentView);
  }, [currentView]);
  const [salonsTab, setSalonsTab] = useState<'directory' | 'staff'>('directory');
  const [viewingShopDetail, setViewingShopDetail] = useState<Shop | null>(null);
  const [popupShopDetail, setPopupShopDetail] = useState<Shop | null>(null);
  const [originViewBeforeDetail, setOriginViewBeforeDetail] = useState<NavView | null>(null);

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [isPrivacyRoute, setIsPrivacyRoute] = useState(() => checkIsPrivacyUrl());
  const [isDeleteAccountRoute, setIsDeleteAccountRoute] = useState(() => checkIsDeleteAccountUrl());
  const [toastMessage, setToastMessage] = useState<string>('');

  // Real Database Entities
  const [shops, setShops] = useState<Shop[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [shopMembers, setShopMembers] = useState<ShopMember[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [deletions, setDeletions] = useState<AccountDeletion[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [telemetryRecords, setTelemetryRecords] = useState<TelemetryRecord[]>([]);
  const [systemHealthRecords, setSystemHealthRecords] = useState<SystemHealthRecord[]>([]);
  const [systemLogs, setSystemLogs] = useState<SystemLogRecord[]>([]);
  const [testAccounts, setTestAccounts] = useState<TestAccountEntry[]>([]);
  const [testPhones, setTestPhones] = useState<TestPhoneEntry[]>([]);

  const testAccountIds = useMemo(
    () => new Set(testAccounts.map((t) => t.shop_id)),
    [testAccounts]
  );

  const testPhoneSet = useMemo(
    () => new Set(testPhones.map((t) => t.phone)),
    [testPhones]
  );

  const testExclusion = useMemo(
    () =>
      buildTestExclusionContext({
        shops,
        profiles,
        shopMembers,
        bills,
        testAccountIds,
        testPhoneNumbers: testPhoneSet,
      }),
    [shops, profiles, shopMembers, bills, testAccountIds, testPhoneSet]
  );

  const effectiveTestAccountsCount = useMemo(() => {
    const matchedShopsCount = shops.filter((s) =>
      isShopTestAccount(
        s,
        testAccountIds,
        resolveShopOwnerName(s, profiles, shopMembers, bills),
        testPhoneSet
      )
    ).length;
    const matchedPhoneSet = new Set<string>();
    shops.forEach((s) => {
      if (!testExclusion.isShopExcluded(s)) return;
      const digits = String(s.phone || '').replace(/\D/g, '').slice(-10);
      if (digits.length === 10) matchedPhoneSet.add(digits);
    });
    const pendingPhonesCount = testPhones.filter((p) => !matchedPhoneSet.has(p.phone)).length;
    return matchedShopsCount + pendingPhonesCount;
  }, [shops, testAccountIds, testPhoneSet, testPhones, testExclusion, profiles, shopMembers, bills]);

  // Strict production-only datasets so test accounts never appear outside Test Access page
  const productionShops = useMemo(
    () => shops.filter((s) => !testExclusion.isShopExcluded(s)),
    [shops, testExclusion]
  );
  const productionProfiles = useMemo(
    () => profiles.filter((p) => !testExclusion.isProfileExcluded(p)),
    [profiles, testExclusion]
  );
  const productionShopMembers = useMemo(
    () => shopMembers.filter((m) => !testExclusion.testShopIds.has(m.shop_id)),
    [shopMembers, testExclusion]
  );
  const productionStaff = useMemo(
    () => staff.filter((st) => !testExclusion.testShopIds.has(st.shop_id)),
    [staff, testExclusion]
  );
  const productionCustomers = useMemo(
    () => customers.filter((c) => !testExclusion.testShopIds.has(c.shop_id)),
    [customers, testExclusion]
  );
  const productionBills = useMemo(
    () => bills.filter((b) => !testExclusion.testShopIds.has(b.shop_id)),
    [bills, testExclusion]
  );
  const productionPayments = useMemo(
    () => payments.filter((p) => !testExclusion.testShopIds.has(p.shop_id)),
    [payments, testExclusion]
  );
  const productionSubscriptions = useMemo(
    () => subscriptions.filter((sub) => !testExclusion.testShopIds.has(sub.shop_id)),
    [subscriptions, testExclusion]
  );
  const productionDeletions = useMemo(
    () => deletions.filter((d) => !testExclusion.isDeletionExcluded(d)),
    [deletions, testExclusion]
  );
  const productionSupportMessages = useMemo(
    () => supportMessages.filter((m) => !testExclusion.isSupportMessageExcluded(m)),
    [supportMessages, testExclusion]
  );
  const productionTelemetryRecords = useMemo(
    () => telemetryRecords.filter((t) => !t?.shop_id || !testExclusion.testShopIds.has(t.shop_id)),
    [telemetryRecords, testExclusion]
  );
  const productionSystemHealthRecords = useMemo(
    () => systemHealthRecords.filter((h) => !h?.shop_id || !testExclusion.testShopIds.has(h.shop_id)),
    [systemHealthRecords, testExclusion]
  );
  const productionSystemLogs = useMemo(
    () => systemLogs.filter((l) => !l?.shop_id || !testExclusion.testShopIds.has(l.shop_id)),
    [systemLogs, testExclusion]
  );

  // Only show Support indicator dot when there is at least one new/unreplied support message
  const hasUnreadSupportMessages = useMemo(
    () =>
      productionSupportMessages.some(
        (m) =>
          (!Array.isArray(m.answers) || m.answers.length === 0) &&
          m.status !== 'resolved' &&
          (m.status as string) !== 'closed'
      ),
    [productionSupportMessages]
  );

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage('');
    }, 2800);
  }, []);

  const loadAllData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const [
        shopsRes,
        profilesRes,
        staffRes,
        shopMembersRes,
        customersRes,
        billsRes,
        paymentsRes,
        deletionsRes,
        supportRes,
        subsRes,
        telemetryRes,
        healthRes,
        logsRes,
        testAccountsRes,
      ] = await Promise.all([
        fetchShops(),
        fetchProfiles(),
        fetchStaff(),
        fetchShopMembers(),
        fetchCustomers(),
        fetchBills(),
        fetchPayments(),
        fetchAccountDeletions(),
        fetchSupportMessages(),
        fetchSubscriptions(),
        fetchTelemetryRecords(),
        fetchSystemHealthRecords(),
        fetchSystemLogs(),
        fetchTestAccountState(),
      ]);

      setShops(shopsRes.data || []);
      setProfiles(profilesRes.data || []);
      setStaff(staffRes.data || []);
      setShopMembers(shopMembersRes.data || []);
      setCustomers(customersRes.data || []);
      setBills(billsRes.data || []);
      setPayments(paymentsRes.data || []);
      setDeletions(deletionsRes.data || []);
      setSupportMessages(supportRes.data || []);
      setSubscriptions(subsRes.data || []);
      setTelemetryRecords(telemetryRes.data || []);
      setSystemHealthRecords(healthRes.data || []);
      setSystemLogs(logsRes.data || []);
      setTestAccounts(testAccountsRes?.testAccounts || []);
      setTestPhones(testAccountsRes?.testPhones || []);
    } catch (err: any) {
      console.error('Data sync error:', err);
      showToast('Error syncing with Supabase');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAllData();
    const interval = setInterval(() => {
      loadAllData(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [loadAllData]);

  // Realtime subscriptions
  useEffect(() => {
    const unsubDeletions = subscribeToAccountDeletions(() => {
      fetchAccountDeletions().then((res) => {
        if (res.data) setDeletions(res.data);
      });
    });

    const unsubSubscriptions = subscribeToSubscriptions(() => {
      fetchSubscriptions().then((res) => {
        if (res.data) setSubscriptions(res.data);
      });
    });

    const handleTestAccountsUpdated = () => {
      fetchTestAccountState().then((state) => {
        setTestAccounts(state.testAccounts);
        setTestPhones(state.testPhones);
      });
    };
    window.addEventListener('counterpro_test_accounts_updated', handleTestAccountsUpdated);

    return () => {
      unsubDeletions();
      unsubSubscriptions();
      window.removeEventListener('counterpro_test_accounts_updated', handleTestAccountsUpdated);
    };
  }, []);

  useEffect(() => {
    if (
      user?.access_type === 'strict' &&
      Array.isArray(user.allowed_modules) &&
      user.allowed_modules.length > 0 &&
      currentView !== 'privacy' &&
      !canAccessModule(currentView)
    ) {
      setCurrentView(user.allowed_modules[0] as NavView);
    }
  }, [user, currentView, canAccessModule]);

  // Listen to popstate for public privacy/deletion URLs
  useEffect(() => {
    const handleUrlChange = () => {
      setIsPrivacyRoute(checkIsPrivacyUrl());
      setIsDeleteAccountRoute(checkIsDeleteAccountUrl());
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  const openPrivacyPage = () => {
    setIsPrivacyRoute(true);
    setIsDeleteAccountRoute(false);
    if (!window.location.pathname.includes('privacy')) {
      window.history.pushState({}, '', '/privacy');
    }
  };

  const closePrivacyPage = () => {
    setIsPrivacyRoute(false);
    window.history.pushState({}, '', '/');
  };

  const openDeleteAccountPage = () => {
    setIsDeleteAccountRoute(true);
    setIsPrivacyRoute(false);
    if (!window.location.pathname.includes('delete-account')) {
      window.history.pushState({}, '', '/delete-account');
    }
  };

  const closeDeleteAccountPage = () => {
    setIsDeleteAccountRoute(false);
    window.history.pushState({}, '', '/');
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    loadAllData();
    showToast('Refreshed data from Supabase');
  };

  // Canonical drilldown: Clicking any shop anywhere opens ShopDetailPage
  const handleSelectSalonDrilldown = (shop: Shop) => {
    setOriginViewBeforeDetail(currentView);
    setViewingShopDetail(shop);
  };

  const handleExportCurrentView = (format: 'csv' | 'excel' | 'json' | 'print') => {
    if (!isAdminOrSuperAdmin) {
      showToast('Export is restricted to Admin and Super Admin accounts.');
      return;
    }
    let exportItems: Record<string, any>[] = [];
    let name = 'counterpro';

    if (currentView === 'dashboard' || currentView === 'daily_bills') {
      exportItems = productionBills.map((b) => ({
        'Invoice Number': b.invoice_number || b.bill_number,
        'Shop': b.shop?.name || b.shop_id,
        'Customer': b.customer?.name || b.customer_name || 'Walk-in',
        'Customer Phone': b.customer?.phone || b.customer_phone || 'None',
        'Issued Date': b.issued_at || b.created_at,
        'Subtotal (INR)': (b.subtotal_minor || 0) / 100,
        'Total (INR)': (b.total_minor || 0) / 100,
        'Due Amount (INR)': (b.due_amount_minor || 0) / 100,
        'Payment Mode': b.payment_mode || 'CASH',
        'Status': b.status,
      }));
      name = 'counterpro-sales-report';
    } else if (currentView === 'salons_360') {
      exportItems = productionShops.map((s) => ({
        'Shop ID': s.id,
        'Shop Name': s.name,
        'Phone': s.phone || '—',
        'City': s.city || 'Tamil Nadu',
        'Registered Date': s.created_at,
        'Free Quota Limit': s.free_sales_limit || 100,
        'Orders Count': s.bill_count || 0,
      }));
      name = 'counterpro-shops-directory';
    } else if (currentView === 'daily_user_metrics') {
      exportItems = productionShops.map((s) => ({
        'Shop Name': s.name,
        'Phone': s.phone || '—',
        'City': s.city || 'Tamil Nadu',
        'Registered Date': s.created_at ? new Date(s.created_at).toLocaleDateString('en-IN') : '—',
        'Status': s.is_active ? 'Active' : 'Inactive',
      }));
      name = 'counterpro-daily-user-metrics';
    } else if (currentView === 'account_deletions') {
      exportItems = productionDeletions.map((d) => ({
        'Shop Name': d.shop_name || '—',
        'Phone': d.phone || '—',
        'Reason': d.reason || '—',
        'Deleted Date': d.deleted_at ? new Date(d.deleted_at).toLocaleDateString('en-IN') : '—',
      }));
      name = 'counterpro-deleted-users';
    } else {
      exportItems = productionShops.map((s) => ({
        'Shop Name': s.name,
        'Phone': s.phone || '—',
        'City': s.city || 'Tamil Nadu',
        'Status': s.is_active ? 'Active' : 'Inactive',
      }));
      name = `counterpro-${currentView}`;
    }

    const dateStamp = new Date().toISOString().split('T')[0];
    const fileName = `${name}-${dateStamp}`;

    if (format === 'json') {
      downloadBlob(JSON.stringify(exportItems, null, 2), `${fileName}.json`, 'application/json;charset=utf-8;');
      showToast(`Exported ${exportItems.length} records to JSON`);
    } else if (format === 'excel') {
      const csvStr = convertToCSV(exportItems);
      downloadBlob('\uFEFF' + csvStr, `${fileName}.csv`, 'text/csv;charset=utf-8;');
      showToast(`Exported ${exportItems.length} records to Excel`);
    } else {
      const csvStr = convertToCSV(exportItems);
      downloadBlob('\uFEFF' + csvStr, `${fileName}.csv`, 'text/csv;charset=utf-8;');
      showToast(`Exported ${exportItems.length} records to CSV`);
    }
  };

  // Public Routes
  if (isDeleteAccountRoute) {
    return (
      <DeleteAccountView
        isPublic={!user}
        onNavigateToLogin={() => closeDeleteAccountPage()}
        onBackToDashboard={() => closeDeleteAccountPage()}
        onOpenPrivacyPolicy={openPrivacyPage}
      />
    );
  }

  if (isPrivacyRoute) {
    return (
      <PrivacyPolicyView
        isPublic={!user}
        onNavigateToLogin={() => closePrivacyPage()}
        onBackToDashboard={() => closePrivacyPage()}
        onOpenDeleteAccount={openDeleteAccountPage}
      />
    );
  }

  // Dynamic View Titles & Subtitles matching Counter365 hierarchy
  const viewMeta: { [key: string]: [string, string] } = {
    dashboard: [
      'Founder Dashboard',
      `Live executive KPIs, today's sales & real merchant metrics`,
    ],
    daily_user_metrics: [
      'Daily User Metrics',
      'Daily signups, active users, premium conversions, churn, and totals',
    ],
    daily_bills: [
      'Daily Order Metrics',
      `${bills.length} completed transactions recorded in live database`,
    ],
    orders: [
      'Daily Order Metrics',
      `${bills.length} completed transactions recorded in live database`,
    ],
    revenue_trend: [
      'Revenue Growth',
      'Company subscription revenue trend & monthly growth breakdown',
    ],
    spend_on_ads: [
      'Spent on Ads',
      'Daily signups next to ad spend, CPR & regional split',
    ],
    geography: [
      'Geographic & Territory Intelligence',
      `Regional footprint across ${shops.length} merchant POS counters in South India`,
    ],
    overview: [
      'Platform Overview',
      `Executive 360 platform summary and performance metrics`,
    ],
    incomplete_signups: [
      'Incomplete signups',
      `Shop onboarding completeness, hardware readiness & missing setup audit`,
    ],
    account_deletions: [
      'Deleted users',
      `${deletions.length} account deletion requests & regulatory audit records`,
    ],
    app_telemetry: [
      'Touch Heatmap & Telemetry',
      'Device performance, battery, hardware pairing & sync queues',
    ],
    salons_360: [
      'Shops Directory',
      `${shops.length} merchant stores — All on Free Plan (100 Sales Limit)`,
    ],
    shops: [
      'Shops Directory',
      `${shops.length} merchant stores — All on Free Plan (100 Sales Limit)`,
    ],
    subscription_plans: [
      'Subscription & 100 Quotas',
      `Quota tracking, free sales allowance (100 limit) & Pro upgrade status`,
    ],
    staff_access: [
      'Shops',
      `Manage shop staff members, roles (Supervisor, Builder, Cashier), and permissions`,
    ],
    purchases: [
      'Payment History',
      `${payments.length} payment transactions recorded in live database`,
    ],
    system_health: [
      'System & Shop Health',
      'PostgreSQL multi-tenant RLS status, database latency & storage metrics',
    ],
    reports_bi: [
      'Analytics & Business Intelligence',
      'Downloadable intelligence logs, tax records, invoice summaries & churn audits',
    ],
    support_messages: [
      'Support Outreach',
      'Direct merchant communications, onboarding greetings & support tickets',
    ],
    broadcasts: [
      'In-App Pop-ups',
      'Publish targeted full-screen (75%) or banner (25%) promotions with single image or carousel slides',
    ],
    promo_popups: [
      'In-App Pop-ups',
      'Publish targeted full-screen (75%) or banner (25%) promotions with single image or carousel slides',
    ],
    product_analytics: [
      'Product Analytics',
      'Funnel conversion, drop-off alerts, feature adoption & CS opportunities',
    ],
    ga_analytics: [
      'GA Analytics',
      'Website traffic, visitors, locations, sources & GTM-TFR7DBFF telemetry',
    ],
    crm_users: [
      'CRM Added Users',
      'Manage internal Admin & Staff team accounts and strict page permissions',
    ],
    push_notifications: [
      'Push Notifications Dispatcher',
      'Instant mobile notifications reach and delivery ledger',
    ],
    scheduled_pushes: [
      'Scheduled Push Notifications',
      'Server-scheduled push campaigns and automated queue status',
    ],
    platform_audit: [
      'Activity Logs',
      'Tamper-proof event logs across bills, updates & admin operations',
    ],
    user_details: [
      'User Details',
      `${productionProfiles.length} registered profiles authenticated via Supabase`,
    ],
    privacy: [
      'Privacy Policy Documentation',
      'Official legal disclosure & statutory compliance information',
    ],
    test_accounts: [
      'Test Accounts Sandbox',
      `${effectiveTestAccountsCount} Counter365 test account(s) isolated from Overview metrics`,
    ],
  };

  const currentMeta = viewMeta[currentView] || ['Overview', 'Counter365 Platform'];

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] text-[#0A0A0A]">
      {/* Sticky Left Sidebar */}
      <Sidebar
        currentView={currentView}
        onSelectView={(v) => {
          setCurrentView(v as NavView);
          setViewingShopDetail(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        shopCount={productionShops.length}
        staffCount={productionStaff.length}
        billsCount={productionBills.length}
        deletionsCount={productionDeletions.length}
        testAccountsCount={effectiveTestAccountsCount}
        lastUpdated={new Date()}
        hasSupportAlert={hasUnreadSupportMessages}
        adminUser={
          user
            ? {
                email: user.email,
                role: user.role,
                name: user.name,
                access_type: user.access_type,
                allowed_modules: user.allowed_modules,
              }
            : null
        }
        onLogout={logout}
        onOpenPrivacy={openPrivacyPage}
        onOpenDeleteAccount={openDeleteAccountPage}
        onAddUserAccount={() => setIsAddUserModalOpen(true)}
        onOpenResetModal={() => setIsResetModalOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Viewport */}
        <div className="flex-1 p-[22px_24px_40px] flex flex-col gap-[20px]">
          {viewingShopDetail && (
            <ShopDetailPage
              shop={viewingShopDetail}
              profiles={profiles}
              staff={staff}
              customers={customers}
              bills={bills}
              appointments={[]}
              payments={payments}
              subscriptions={subscriptions}
              onBack={() => {
                setViewingShopDetail(null);
                if (originViewBeforeDetail) {
                  setCurrentView(originViewBeforeDetail);
                  setOriginViewBeforeDetail(null);
                }
              }}
              onRefresh={handleManualRefresh}
            />
          )}
            {/* Kept mounted behind the shop page, so Back returns with filters and tabs intact */}
            <div className={viewingShopDetail ? 'hidden' : 'contents'}>
              {/* 1. Founder Dashboard */}
              {currentView === 'dashboard' && (
                <DashboardView
                  shops={productionShops}
                  profiles={productionProfiles}
                  staff={productionStaff}
                  customers={productionCustomers}
                  bills={productionBills}
                  payments={productionPayments}
                  subscriptions={productionSubscriptions}
                  deletions={productionDeletions}
                  supportMessages={productionSupportMessages}
                  loading={loading || isRefreshing}
                  onRefresh={handleManualRefresh}
                  initialTab="daily_ledger"
                  onNavigate={(v) => setCurrentView(v)}
                  onSelectSalon={handleSelectSalonDrilldown}
                  onNavigateToStaff={() => setCurrentView('staff_access')}
                  onOpenPrivacyPolicy={openPrivacyPage}
                  onOpenDeleteAccount={openDeleteAccountPage}
                />
              )}

              {/* 1b. Product Analytics */}
              {currentView === 'product_analytics' && (
                <ProductAnalyticsView
                  onShowToast={showToast}
                  onNavigateToPush={() => setCurrentView('push_notifications')}
                />
              )}

              {/* 1c. GA Analytics */}
              {currentView === 'ga_analytics' && (
                <GAAnalyticsView onShowToast={showToast} />
              )}

              {/* 2. Daily User Metrics */}
              {currentView === 'daily_user_metrics' && (
                <DailyUserMetricsView
                  shops={productionShops}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  subscriptions={productionSubscriptions}
                  bills={productionBills}
                  accountDeletions={productionDeletions}
                  telemetryRecords={productionTelemetryRecords}
                  lastFetched={new Date()}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 3. Daily Order Metrics */}
              {currentView === 'daily_bills' && (
                <DailyBillsView
                  bills={productionBills}
                  shops={productionShops}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  payments={productionPayments}
                  customers={productionCustomers}
                  subscriptions={productionSubscriptions}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 4. Revenue Trend */}
              {currentView === 'revenue_trend' && (
                <RevenueTrendView
                  subscriptions={productionSubscriptions}
                  shops={productionShops}
                  onShowToast={showToast}
                />
              )}

              {/* 4b. Spend on Ads */}
              {currentView === 'spend_on_ads' && (
                <SpendOnAdsView
                  shops={productionShops}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  bills={productionBills}
                  testAccountIds={testAccountIds}
                  testPhoneNumbers={testPhoneSet}
                  currentUserLabel={user?.name || user?.email || 'Super Admin'}
                  onShowToast={showToast}
                />
              )}

              {/* 5. Overview */}
              {currentView === 'overview' && (
                <OverviewView
                  shops={productionShops}
                  bills={productionBills}
                  billItems={[]}
                  subscriptions={productionSubscriptions}
                  payments={productionPayments}
                  customers={productionCustomers}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  staff={productionStaff}
                  supportMessages={productionSupportMessages}
                  deletions={productionDeletions}
                  period="Month"
                  loading={loading || isRefreshing}
                  testAccountIds={testAccountIds}
                  testPhoneNumbers={testPhoneSet}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                  onNavigate={(v) => setCurrentView(v as NavView)}
                  currentUserLabel={user?.name || user?.email || 'Founder'}
                />
              )}

              {/* 6. Subscription Plans & 100 Quotas Hub */}
              {currentView === 'subscription_plans' && (
                <SubscriptionPlansView
                  shops={productionShops}
                  bills={productionBills}
                  payments={productionPayments}
                  subscriptions={productionSubscriptions}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onShowToast={showToast}
                />
              )}

              {/* 7. Shops Directory & Combined */}
              {currentView === 'salons_360' && (
                <ShopsCombinedView
                  shops={productionShops}
                  profiles={productionProfiles}
                  staff={productionStaff}
                  customers={productionCustomers}
                  bills={productionBills}
                  payments={productionPayments}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                  onSelectSalon={handleSelectSalonDrilldown}
                  initialTab={salonsTab}
                />
              )}

              {/* 8. User Details */}
              {currentView === 'user_details' && (
                <UserDetailsView
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  shops={productionShops}
                  bills={productionBills}
                  subscriptions={productionSubscriptions}
                  currentUserLabel={user?.name || user?.email || 'Admin'}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 9. Customer Tracking */}
              {currentView === 'customer_tracking' && (
                <CustomerTrackingView
                  shops={productionShops}
                  staff={productionStaff}
                  bills={productionBills}
                  customers={productionCustomers}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  subscriptions={productionSubscriptions}
                  payments={productionPayments}
                  deletions={productionDeletions}
                  testAccountIds={testAccountIds}
                  testPhoneNumbers={testPhoneSet}
                  loading={loading || isRefreshing}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 10. Incomplete Signups Drop-off Recovery */}
              {currentView === 'incomplete_signups' && (
                <IncompleteSignupsView
                  shops={productionShops}
                  profiles={productionProfiles}
                  shopMembers={productionShopMembers}
                  staff={productionStaff}
                  customers={productionCustomers}
                  bills={productionBills}
                  payments={productionPayments}
                  subscriptions={productionSubscriptions}
                  accountDeletions={productionDeletions}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 11. Shops (Staff & Roles) */}
              {currentView === 'staff_access' && (
                <ShopStaffView
                  staff={productionStaff}
                  shops={productionShops}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                  onSelectShop={handleSelectSalonDrilldown}
                />
              )}

              {/* 12. Payment History */}
              {currentView === 'purchases' && (
                <PurchasesView
                  payments={productionPayments}
                  shops={productionShops}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onSelectSalon={handleSelectSalonDrilldown}
                />
              )}

              {/* 13. Reports & BI */}
              {currentView === 'reports_bi' && (
                <ReportsView
                  shops={productionShops}
                  profiles={productionProfiles}
                  bills={productionBills}
                  appointments={[]}
                  deletions={productionDeletions}
                  subscriptions={productionSubscriptions}
                />
              )}

              {/* 14. Support Messages */}
              {currentView === 'support_messages' && (
                <SupportMessagesView
                  messages={productionSupportMessages}
                  shops={productionShops}
                  profiles={productionProfiles}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                  onShowToast={showToast}
                />
              )}

              {/* 14.1 In-App Pop-ups */}
              {currentView === 'broadcasts' && (
                <InAppPopupsView onShowToast={showToast} />
              )}

              {/* 14.1b Promo Popups */}
              {currentView === 'promo_popups' && (
                <InAppPopupsView onShowToast={showToast} />
              )}

              {/* 14.2 Push Notifications Dispatcher */}
              {currentView === 'push_notifications' && (
                <PushBroadcastView initialMode="compose" defaultFilter="all" onShowToast={showToast} />
              )}

              {/* 14.3 Scheduled Push Notifications */}
              {currentView === 'scheduled_pushes' && (
                <PushBroadcastView initialMode="scheduled_dashboard" defaultFilter="scheduled" onShowToast={showToast} />
              )}

              {/* 15. Touch Heatmap & App Telemetry */}
              {currentView === 'app_telemetry' && (
                <AppTelemetryCombinedView
                  records={productionTelemetryRecords}
                  shops={productionShops}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                />
              )}

              {/* 16. Activity Logs */}
              {currentView === 'platform_audit' && (
                <AuditTrailView
                  payments={productionPayments}
                  bills={productionBills}
                  appointments={[]}
                  deletions={productionDeletions}
                  shops={productionShops}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                />
              )}

              {/* 17. Shop & System Health */}
              {(currentView === 'system_health' || currentView === 'diagnostic_logs') && (
                <SystemHealthView
                  healthRecords={productionSystemHealthRecords}
                  logs={productionSystemLogs}
                  shops={productionShops}
                  bills={productionBills}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                  onSelectShop={handleSelectSalonDrilldown}
                  initialTab={currentView === 'diagnostic_logs' ? 'logs' : 'shop_health'}
                />
              )}

              {/* 18. Account Deletions */}
              {currentView === 'account_deletions' && (
                <AccountDeletionsView
                  deletions={productionDeletions}
                  shops={productionShops}
                  subscriptions={productionSubscriptions}
                  loading={loading}
                  onRefresh={handleManualRefresh}
                  onOpenDeleteAccountInstructions={openDeleteAccountPage}
                />
              )}

              {/* 18b. Test Accounts */}
              {currentView === 'test_accounts' && (
                <TestAccountsView
                  shops={shops}
                  bills={bills}
                  profiles={profiles}
                  shopMembers={shopMembers}
                  payments={payments}
                  subscriptions={subscriptions}
                  testAccounts={testAccounts}
                  testPhones={testPhones}
                  onRefreshTestAccounts={handleManualRefresh}
                  onOpenShopDrawer={(shop) => setPopupShopDetail(shop)}
                  onShowToast={showToast}
                  currentUserLabel={user?.name || user?.email || 'Founder'}
                />
              )}

              {/* 18c. CRM Added Users */}
              {currentView === 'crm_users' && (
                <CrmAddedUsersView
                  onOpenAddModal={() => setIsAddUserModalOpen(true)}
                  onShowToast={showToast}
                />
              )}

              {/* 19. Privacy Policy in-app */}
              {currentView === 'privacy' && (
                <PrivacyPolicyView
                  isPublic={false}
                  onBackToDashboard={() => setCurrentView('dashboard')}
                  onOpenDeleteAccount={openDeleteAccountPage}
                />
              )}
            </div>
        </div>
      </main>

      {/* In-Page Shop Detail Pop-up (from Overview) */}
      <ShopDetailDrawer
        shop={popupShopDetail}
        profiles={profiles}
        staff={staff}
        customers={customers}
        bills={bills}
        payments={payments}
        subscriptions={subscriptions}
        onClose={() => setPopupShopDetail(null)}
        onRefresh={handleManualRefresh}
      />

      {/* Reset Account Password Modal */}
      <ResetPasswordModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
      />

      {/* Add User Account Modal */}
      <AddUserAccountModal
        isOpen={isAddUserModalOpen}
        onClose={() => setIsAddUserModalOpen(false)}
        currentUserEmail={user?.email || 'info@tecstellar.com'}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[26px] bg-[#0A0A0A] text-white px-5 py-3 text-[13px] font-semibold rounded-[8px] shadow-xl z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 border border-neutral-800">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

function AuthGate() {
  const { isAuthenticated, isAuthLoading } = useAuth();
  const [isPrivacyRoute, setIsPrivacyRoute] = useState(false);
  const [isDeleteAccountRoute, setIsDeleteAccountRoute] = useState(false);

  useEffect(() => {
    setIsPrivacyRoute(checkIsPrivacyUrl());
    setIsDeleteAccountRoute(checkIsDeleteAccountUrl());
  }, []);

  if (isDeleteAccountRoute) {
    return (
      <DeleteAccountView
        isPublic={!isAuthenticated}
        onNavigateToLogin={() => setIsDeleteAccountRoute(false)}
        onBackToDashboard={() => setIsDeleteAccountRoute(false)}
        onOpenPrivacyPolicy={() => {
          setIsDeleteAccountRoute(false);
          setIsPrivacyRoute(true);
        }}
      />
    );
  }

  if (isPrivacyRoute) {
    return (
      <PrivacyPolicyView
        isPublic={!isAuthenticated}
        onNavigateToLogin={() => setIsPrivacyRoute(false)}
        onBackToDashboard={() => setIsPrivacyRoute(false)}
        onOpenDeleteAccount={() => {
          setIsPrivacyRoute(false);
          setIsDeleteAccountRoute(true);
        }}
      />
    );
  }

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] text-[#0A0A0A] text-xs font-medium">
        Loading Counter365 Admin...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginView
        onOpenPrivacyPolicy={() => setIsPrivacyRoute(true)}
        onOpenDeleteAccount={() => setIsDeleteAccountRoute(true)}
      />
    );
  }

  return <MainDashboardContent />;
}

export default function AdminConsolePage() {
  return (
    <AuthProvider>
      <DateFilterProvider>
        <AuthGate />
      </DateFilterProvider>
    </AuthProvider>
  );
}
