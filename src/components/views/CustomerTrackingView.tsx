'use client';

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Phone,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  User,
  Clock,
  Check,
  X,
  MessageCircle,
  RotateCcw,
  Image as ImageIcon,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  AccountDeletion,
  Bill,
  Customer,
  Payment,
  Profile,
  Shop,
  ShopMember,
  Staff,
} from '../../types/database';
import { fetchCrmUserAccounts, CrmUserAccount } from '../../services/crmUserService';
import { fetchDeviceMetaByShop, ShopDeviceMeta } from '../../utils/shopDeviceMeta';
import {
  AdminResponse,
  extractDealTier,
  extractWhatsappDemoSchedule,
  fetchAllResponses,
  uploadStrandedResponses,
  formatDealTierBadge,
  normalizeResponseCategory,
  resolveEffectiveCallResponse,
} from '../../services/responseService';
import {
  buildCustomerTrackingRoster,
  computeCustomerTrackingSummary,
  CountBucketFilter,
  CustomerTrackingRow,
  doesDateKeyMatchCallsWindow,
  fetchCustomerTrackingSnapshot,
  getLocalDateKey,
  matchesCountBucket,
  ResponseStatusBadge,
  submitCustomerTrackingResponse,
} from '../../services/customerTrackingService';
import { getShopSubscriptionState } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { ShopDetailDrawer } from '../modals/ShopDetailDrawer';
import { useAuth } from '../../context/AuthContext';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, SortDir, TableSortState } from '../../utils/tableSort';
import { isPermanentTestAccount } from '../../services/testAccountsService';
import { Button, Input, Modal, Select, Tag } from 'antd';
import { CustomerResponseModal } from '../modals/CustomerResponseModal';

interface CustomerTrackingViewProps {
  customers?: Customer[];
  shops?: Shop[];
  staff?: Staff[];
  bills?: Bill[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  subscriptions?: any[];
  payments?: Payment[];
  deletions?: AccountDeletion[];
  testAccountIds?: Set<string>;
  testPhoneNumbers?: Iterable<string>;
  loading?: boolean;
  onOpenShopDrawer?: (shop: Shop) => void;
  onSelectSalon?: (shop: Shop) => void;
  onRefresh?: () => void;
  onShowToast?: (msg: string) => void;
}

type RosterTabKey =
  | 'all'
  | 'followups'
  | 'responded'
  | 'no_response'
  | 'yet_to_call'
  | 'positive'
  | 'negative'
  | 'daily_report';

type CallDetailsSubTab =
  | 'all'
  | 'followups'
  | 'responded'
  | 'no_response'
  | 'positive'
  | 'negative'
  | 'hot_lead'
  | 'wa_followup'
  | 'yet_to_call';

export interface CallLog {
  id: string;
  shopId?: string;
  dateStr: string;
  dateDisplay: string;
  timeDisplay: string;
  employee: string;
  employeeEmail: string;
  customer: string;
  phone: string;
  callStatus: string;
  response: 'Positive' | 'Negative' | 'No Response' | '—';
  dealTier?: string;
  positiveLevelBadge: string;
  demo: string;
  whatsappDemoSchedule?: string;
  source: string;
  duration: string;
  durationSeconds: number;
  feedback: string;
  notes: string;
  reporter: string;
  hasFollowUp: boolean;
  quickCloseStatus?: string;
  rawDate: string;
}

export interface EmployeeStat {
  name: string;
  email: string;
  totalCalls: number;
  positive: number;
  negative: number;
  noResponse: number;
  answered: number;
  noAnswer: number;
  notReachable: number;
  totalDurationSeconds: number;
  avgDuration: string;
  totalDurationFormatted: string;
}

const ROWS_PER_PAGE = 50;

const SOURCE_OPTIONS = [
  'WhatsApp',
  'Google Search',
  'Instagram / Social Media',
  'Friend / Referral',
  'Cold Call / Direct Outreach',
  'Walk-in / Flyer',
  'Other',
];

const BUSINESS_TYPES = [
  'Tea Shop',
  'Bakery',
  'Cafe',
  'Fast Food',
  'Restaurant',
  'Retail / Grocery',
  'Other',
];

const QUICK_CLOSE_OPTIONS = [
  'Demo completed',
  'Demo completed, moving to Hot Lead',
  'Not interested',
  'No response on WhatsApp',
];

const COUNT_BUCKET_OPTIONS: Array<{ value: CountBucketFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'lt_10', label: 'Less than 10 (< 10)' },
  { value: '0', label: '0' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: '5', label: '5' },
  { value: '6-10', label: '6-10' },
  { value: '11-15', label: '11-15' },
  { value: '16-20', label: '16-20' },
  { value: '21-100', label: '21-100' },
  { value: 'gt_100', label: 'Above 100' },
];

function formatLocalDateTimeInput(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function formatLocalDisplayDateTime(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr.replace('T', ' ');
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function parseDurationToSeconds(str: string): number {
  if (!str || str === '—') return 0;
  const parts = str.split(':').map((p) => parseInt(p.trim(), 10) || 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function formatDurationSeconds(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '00m 00s';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function formatAvgDuration(totalSeconds: number, count: number): string {
  if (!count || count <= 0 || !totalSeconds || totalSeconds <= 0) return '—';
  const avg = Math.round(totalSeconds / count);
  const m = Math.floor(avg / 60);
  const s = avg % 60;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function CustomerTrackingView({
  shops = [],
  staff = [],
  bills = [],
  customers = [],
  profiles = [],
  shopMembers = [],
  subscriptions = [],
  payments = [],
  deletions = [],
  testAccountIds = new Set<string>(),
  testPhoneNumbers = [],
  loading: externalLoading = false,
  onRefresh,
  onShowToast,
}: CustomerTrackingViewProps) {
  const { user, isAdminOrSuperAdmin } = useAuth();

  // Server-backed responses & optional live server roster
  const [responses, setResponses] = useState<AdminResponse[]>([]);
  const [serverRoster, setServerRoster] = useState<CustomerTrackingRow[] | null>(null);
  const [crmUsers, setCrmUsers] = useState<CrmUserAccount[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  // Roster View Filters (persisted per tab in sessionStorage so refresh stays on the same tab)
  const [activeTab, setActiveTab] = useState<RosterTabKey>(() => {
    if (typeof window === 'undefined') return 'all';
    return (sessionStorage.getItem('counter365_ct_tab') as RosterTabKey) || 'all';
  });
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('counter365_ct_tab', activeTab);
    }
  }, [activeTab]);
  const [callsWindow, setCallsWindow] = useState<string>('all'); // 'all' | 'today' | 'YYYY-MM' | 'custom'
  const [customFromDate, setCustomFromDate] = useState<string>('');
  const [customToDate, setCustomToDate] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive' | 'paid' | 'free'>('all');
  const [premiumFilter, setPremiumFilter] = useState<'all' | 'premium' | 'free'>('all');
  const [profileSetupFilter, setProfileSetupFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [ordersFilter, setOrdersFilter] = useState<CountBucketFilter>('all');
  const [customersFilter, setCustomersFilter] = useState<CountBucketFilter>('all');
  const [rosterSort, setRosterSort] = useState<TableSortState<string>>({
    key: 'dateJoined',
    dir: 'desc',
  });
  const [empSort, setEmpSort] = useState<TableSortState<string>>({
    key: 'totalCalls',
    dir: 'desc',
  });
  const [callSort, setCallSort] = useState<TableSortState<string>>({
    key: 'date',
    dir: 'desc',
  });
  const [rosterPage, setRosterPage] = useState<number>(1);

  // Daily Call Report Filters & Pagination
  const [reportDateFilter, setReportDateFilter] = useState<string>('');
  const [reportEmployeeFilter, setReportEmployeeFilter] = useState<string>('all');
  const [reportSubTab, setReportSubTab] = useState<CallDetailsSubTab>('all');
  const [reportPage, setReportPage] = useState<number>(1);
  const [closingCallId, setClosingCallId] = useState<string | null>(null);

  // In-Page Shop Detail Drawer (preserves Customer Tracking filters & pagination)
  const [drawerShop, setDrawerShop] = useState<Shop | null>(null);

  // Photo Lightbox Modal
  const [previewPhoto, setPreviewPhoto] = useState<{ name: string; url: string } | null>(null);

  // Inline Add Response Modal State (delegated to Ant Design two-pane CustomerResponseModal)
  const [activeResponseRow, setActiveResponseRow] = useState<CustomerTrackingRow | null>(null);
  const [deviceMetaByShop, setDeviceMetaByShop] = useState<Map<string, ShopDeviceMeta>>(() => new Map());

  useEffect(() => {
    let mounted = true;
    fetchDeviceMetaByShop().then((map) => {
      if (mounted) setDeviceMetaByShop(map);
    });
    return () => {
      mounted = false;
    };
  }, [shops.length]);

  const loggedInEmployeeName = useMemo(() => {
    if (user?.name && user.name.trim()) return user.name.trim();
    if (user?.email) {
      const matched = crmUsers.find((u) => u.email.toLowerCase() === user.email.toLowerCase());
      if (matched?.name) return matched.name;
      return user.email.split('@')[0];
    }
    return 'Super Admin';
  }, [user, crmUsers]);

  const loggedInEmployeeEmail = user?.email || 'support@tecstellar.com';

  // Reset pagination whenever roster filters change
  useEffect(() => {
    setRosterPage(1);
  }, [
    activeTab,
    callsWindow,
    customFromDate,
    customToDate,
    searchQuery,
    stateFilter,
    cityFilter,
    activeFilter,
    premiumFilter,
    profileSetupFilter,
    ordersFilter,
    customersFilter,
  ]);

  useEffect(() => {
    setReportPage(1);
  }, [callsWindow, customFromDate, customToDate, reportDateFilter, reportEmployeeFilter, reportSubTab]);

  const openAddResponseModal = (row: CustomerTrackingRow) => {
    setActiveResponseRow(row);
  };

  // Load CRM Users + Backend Customer Tracking Snapshot & Responses
  useEffect(() => {
    let isMounted = true;
    async function loadUsers() {
      try {
        const users = await fetchCrmUserAccounts();
        if (isMounted) setCrmUsers(users);
      } catch (e) {
        console.warn('Failed to load CRM users:', e);
      }
    }
    loadUsers();

    const onUsersUpdate = () => loadUsers();
    const onRespAdded = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.id) {
        setResponses((prev) => [detail, ...prev.filter((r) => r.id !== detail.id)]);
      }
      setRefreshKey((k) => k + 1);
    };

    window.addEventListener('counterpro_crm_users_updated', onUsersUpdate);
    window.addEventListener('counterpro_call_response_added', onRespAdded);
    return () => {
      isMounted = false;
      window.removeEventListener('counterpro_crm_users_updated', onUsersUpdate);
      window.removeEventListener('counterpro_call_response_added', onRespAdded);
    };
  }, []);

  const loadBackendData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [snapshotRes, directResponses] = await Promise.all([
        fetchCustomerTrackingSnapshot().catch(() => ({ success: false as const })),
        fetchAllResponses().catch(() => [] as AdminResponse[]),
      ]);

      const byId = new Map<string, AdminResponse>();
      if (snapshotRes?.success && Array.isArray(snapshotRes.responses)) {
        snapshotRes.responses.forEach((r) => {
          if (r?.id) byId.set(r.id, r);
        });
      }
      directResponses.forEach((r) => {
        if (r?.id) byId.set(r.id, r);
      });
      const mergedResponses = Array.from(byId.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      setResponses(mergedResponses);

      if (snapshotRes?.success && Array.isArray(snapshotRes.roster) && snapshotRes.roster.length > 0) {
        setServerRoster(snapshotRes.roster.filter((r) => !r.isDeleted));
        uploadStrandedResponses(new Set(snapshotRes.roster.map((r) => r.shopId)))
          .then((n) => {
            if (!n) return;
            onShowToast?.(`Saved ${n} responses that were only on this computer`);
            setRefreshKey((k) => k + 1);
          })
          .catch(() => onShowToast?.('Some responses on this computer could not be saved. Refresh to retry.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBackendData();
  }, [refreshKey, loadBackendData]);

  // Unified live roster (strictly excluding deleted customers)
  const roster = useMemo(() => {
    if (shops.length > 0) {
      return buildCustomerTrackingRoster({
        shops,
        profiles,
        shopMembers,
        bills,
        customers,
        subscriptions,
        payments,
        deletions,
        responses,
        testAccountIds,
        testPhoneNumbers,
      }).filter((row) => !row.isDeleted);
    }
    if (serverRoster && serverRoster.length > 0) {
      const byShop = new Map<string, AdminResponse[]>();
      responses.forEach((r) => {
        if (!r?.shop_id) return;
        if (!byShop.has(r.shop_id)) byShop.set(r.shop_id, []);
        byShop.get(r.shop_id)!.push(r);
      });
      return serverRoster
        .filter((row) => !row.isDeleted)
        .map((row) => {
          const latestList = byShop.get(row.shopId);
          if (!latestList || latestList.length === 0) return row;
          return (
            buildCustomerTrackingRoster({
              shops: [row.shop],
              profiles,
              shopMembers,
              bills,
              customers,
              subscriptions,
              payments,
              deletions,
              responses: latestList,
              testAccountIds,
              testPhoneNumbers,
            })[0] || row
          );
        })
        .filter((row) => !row.isDeleted);
    }
    return [];
  }, [
    shops,
    profiles,
    shopMembers,
    bills,
    customers,
    subscriptions,
    payments,
    deletions,
    responses,
    testAccountIds,
    testPhoneNumbers,
    serverRoster,
  ]);

  const rosterByShopId = useMemo(() => {
    const map = new Map<string, CustomerTrackingRow>();
    roster.forEach((r) => map.set(r.shopId, r));
    return map;
  }, [roster]);

  // Month quick pills (current month + last 3 months)
  const callMonthPills = useMemo(() => {
    const now = new Date();
    const list: Array<{ key: string; label: string }> = [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      list.push({ key, label });
    }
    return list;
  }, []);

  const todayKey = useMemo(() => getLocalDateKey(new Date()), []);

  // Compute each shop's status inside the active "Calls made:" window (IronDrobe logic)
  const getRowWindowMetrics = useCallback(
    (row: CustomerTrackingRow) => {
      if (callsWindow === 'all') {
        return {
          inWindowResponses: row.responses,
          latestInWindow: row.latestResponse,
          categoryInWindow: row.responseCategory,
          statusBadgeInWindow: row.responseStatusBadge,
          dealTierInWindow: row.dealTier,
          hasFollowUpInWindow: row.hasFollowUp,
        };
      }
      const inWindowResponses = row.responses.filter((resp) =>
        doesDateKeyMatchCallsWindow(
          getLocalDateKey(resp.created_at),
          callsWindow,
          customFromDate,
          customToDate,
          todayKey
        )
      );
      const resolution = resolveEffectiveCallResponse(inWindowResponses);
      const latestInWindow = resolution.effectiveResponse;
      const categoryInWindow = resolution.category;
      let statusBadgeInWindow: ResponseStatusBadge = 'Yet to call';

      if (inWindowResponses.length > 0 && latestInWindow) {
        const callType = (latestInWindow.response_type || '').toLowerCase();
        if (categoryInWindow === 'Positive') statusBadgeInWindow = 'Positive';
        else if (categoryInWindow === 'Negative') statusBadgeInWindow = 'Negative';
        else if (categoryInWindow === 'No Response') {
          statusBadgeInWindow = callType.includes('not reachable')
            ? 'Not reachable'
            : callType.includes('no answer')
            ? 'No answer'
            : 'No response';
        }
      } else if (row.isIncompleteRegistration) {
        statusBadgeInWindow = 'Negative';
      }

      return {
        inWindowResponses,
        latestInWindow,
        categoryInWindow,
        statusBadgeInWindow,
        dealTierInWindow: extractDealTier(latestInWindow),
        hasFollowUpInWindow: inWindowResponses.some(
          (r) => Boolean(r.follow_up_date) || Boolean(r.whatsapp_demo_date)
        ),
      };
    },
    [callsWindow, customFromDate, customToDate, todayKey]
  );

  // Top 9 KPI Summary Counts
  const summary = useMemo(
    () => computeCustomerTrackingSummary(roster, callsWindow, customFromDate, customToDate),
    [roster, callsWindow, customFromDate, customToDate]
  );

  // Dropdown options (States & Cities)
  const availableStates = useMemo(() => {
    const set = new Set<string>();
    roster.forEach((r) => {
      if (r.state) set.add(r.state);
    });
    return Array.from(set).sort();
  }, [roster]);

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    roster.forEach((r) => {
      if (stateFilter !== 'all' && r.state !== stateFilter) return;
      if (r.city) set.add(r.city);
    });
    return Array.from(set).sort();
  }, [roster, stateFilter]);

  // Apply attribute filters (State, City, Active, Premium, Profile setup, Orders, Customers, Search)
  const attributeFilteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roster.filter((row) => {
      if (row.isDeleted) return false;

      if (stateFilter !== 'all' && row.state !== stateFilter) return false;
      if (cityFilter !== 'all' && row.city !== cityFilter) return false;

      if (activeFilter === 'active' && !row.isActive) return false;
      if (activeFilter === 'inactive' && row.isActive) return false;
      if (activeFilter === 'paid' && !row.isPremium) return false;
      if (activeFilter === 'free' && row.isPremium) return false;

      if (premiumFilter === 'premium' && !row.isPremium) return false;
      if (premiumFilter === 'free' && row.isPremium) return false;

      if (profileSetupFilter === 'complete' && !row.profileSetup) return false;
      if (profileSetupFilter === 'incomplete' && row.profileSetup) return false;

      if (!matchesCountBucket(row.ordersCount, ordersFilter)) return false;
      if (!matchesCountBucket(row.customersCount, customersFilter)) return false;

      if (q) {
        const hay = `${row.customerCode} ${row.shopId} ${row.shopName} ${row.ownerName} ${row.phone} ${row.city} ${row.state}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    roster,
    stateFilter,
    cityFilter,
    activeFilter,
    premiumFilter,
    profileSetupFilter,
    ordersFilter,
    customersFilter,
    searchQuery,
  ]);

  // Counts for Status Filter Tabs (matches IronDrobe: `All` stays full roster count; call statuses recompute in window)
  const tabCounts = useMemo(() => {
    const all = attributeFilteredRoster.length;
    let followups = 0;
    let responded = 0;
    let noResponse = 0;
    let yetToCall = 0;
    let positive = 0;
    let negative = 0;

    attributeFilteredRoster.forEach((row) => {
      const wm = getRowWindowMetrics(row);
      const hasCallsInWindow = wm.inWindowResponses.length > 0;

      if (!hasCallsInWindow) {
        yetToCall += 1;
      } else {
        responded += 1;
        if (wm.hasFollowUpInWindow) followups += 1;
        if (wm.categoryInWindow === 'Positive') positive += 1;
        else if (wm.categoryInWindow === 'Negative') negative += 1;
        else if (wm.categoryInWindow === 'No Response') noResponse += 1;
      }
    });

    return {
      all,
      followups,
      responded,
      noResponse,
      yetToCall,
      positive,
      negative,
    };
  }, [attributeFilteredRoster, getRowWindowMetrics]);

  // Final filtered & sorted rows displayed in the 13-column roster table
  const visibleRosterRows = useMemo(() => {
    const filtered = attributeFilteredRoster.filter((row) => {
      const wm = getRowWindowMetrics(row);
      const hasCallsInWindow = wm.inWindowResponses.length > 0;

      // IronDrobe behavior: `All` keeps the global roster regardless of `Calls made` window!
      if (activeTab === 'all') return true;
      if (activeTab === 'yet_to_call') return !hasCallsInWindow;
      if (!hasCallsInWindow) return false;
      if (activeTab === 'followups') return wm.hasFollowUpInWindow;
      if (activeTab === 'responded') return true;
      if (activeTab === 'no_response') return wm.categoryInWindow === 'No Response';
      if (activeTab === 'positive') return wm.categoryInWindow === 'Positive';
      if (activeTab === 'negative') return wm.categoryInWindow === 'Negative';
      return true;
    });

    return sortByAccessors(filtered, rosterSort, {
      customerCode: (r) => r.customerCode,
      name: (r) => r.shopName || r.ownerName,
      phone: (r) => r.phone,
      stateCity: (r) => `${r.state || ''} ${r.city || ''}`.trim(),
      version: (r) => deviceMetaByShop.get(r.shopId)?.versionLabel || '',
      dateJoined: (r) => r.dateJoinedTimestamp,
      response: (r) => getRowWindowMetrics(r).statusBadgeInWindow,
      profileSetup: (r) => (r.profileSetup ? 1 : 0),
      photo: (r) => (r.photoUrl ? 1 : 0),
      orders: (r) => r.ordersCount,
      customers: (r) => r.customersCount,
      active: (r) => (r.isActive ? 1 : 0),
      premium: (r) => (r.isPremium ? 1 : 0),
    });
  }, [attributeFilteredRoster, activeTab, rosterSort, getRowWindowMetrics, deviceMetaByShop]);

  const totalRosterPages = Math.max(1, Math.ceil(visibleRosterRows.length / ROWS_PER_PAGE));
  const safeRosterPage = Math.min(rosterPage, totalRosterPages);
  const paginatedRosterRows = useMemo(() => {
    const start = (safeRosterPage - 1) * ROWS_PER_PAGE;
    return visibleRosterRows.slice(start, start + ROWS_PER_PAGE);
  }, [visibleRosterRows, safeRosterPage]);

  const hasCustomFilters =
    searchQuery.trim() !== '' ||
    stateFilter !== 'all' ||
    cityFilter !== 'all' ||
    activeFilter !== 'all' ||
    premiumFilter !== 'all' ||
    profileSetupFilter !== 'all' ||
    ordersFilter !== 'all' ||
    customersFilter !== 'all' ||
    callsWindow !== 'all';

  const resetAllFilters = () => {
    setSearchQuery('');
    setStateFilter('all');
    setCityFilter('all');
    setActiveFilter('all');
    setPremiumFilter('all');
    setProfileSetupFilter('all');
    setOrdersFilter('all');
    setCustomersFilter('all');
    setCallsWindow('all');
    setCustomFromDate('');
    setCustomToDate('');
    setActiveTab('all');
  };

  // --- DAILY CALL REPORT DATA (Employee Performance + Call Details) ---
  const shopMap = useMemo(() => {
    const map = new Map<string, Shop>();
    shops.forEach((s) => map.set(s.id, s));
    return map;
  }, [shops]);

  const callLogs = useMemo<CallLog[]>(() => {
    const productionResponses = responses.filter((row) => {
      const sid = String(row.shop_id || '');
      if (sid && testAccountIds.has(sid)) return false;
      if (
        isPermanentTestAccount({
          id: sid,
          name: row.shop_name || '',
          owner_name: '',
          created_at: row.created_at || '',
        })
      ) {
        return false;
      }
      return true;
    });
    return productionResponses.map((row) => {
      const shop = row.shop_id ? shopMap.get(row.shop_id) : undefined;
      const rawDate = row.created_at || new Date().toISOString();
      const d = new Date(rawDate);
      const dateStr = getLocalDateKey(d);
      const dateDisplay = !isNaN(d.getTime())
        ? `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
        : '—';
      const timeDisplay = !isNaN(d.getTime())
        ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()
        : '—';

      const notesStr = row.notes || '';
      const empMatch = notesStr.match(/Employee:\s*([^|]+)/i);
      const emailMatch = notesStr.match(/Email:\s*([^\s|]+)/i);

      let employeeName = (
        (row.employee_name && row.employee_name.trim()) ||
        (empMatch ? empMatch[1].trim() : '') ||
        'Admin'
      ).trim();

      let employeeEmail = (
        (row.employee_email && row.employee_email.trim()) ||
        (emailMatch ? emailMatch[1].trim() : '')
      ).trim();

      if (employeeEmail) {
        const byEmail = crmUsers.find((u) => u.email.toLowerCase() === employeeEmail.toLowerCase());
        if (byEmail && (employeeName === 'Admin' || employeeName === 'Support')) {
          employeeName = byEmail.name;
        }
      } else {
        const matched = crmUsers.find(
          (u) =>
            u.name.toLowerCase() === employeeName.toLowerCase() ||
            u.email.toLowerCase() === employeeName.toLowerCase()
        );
        if (matched) {
          employeeEmail = matched.email;
          employeeName = matched.name;
        } else {
          employeeEmail = 'support@tecstellar.com';
        }
      }

      const demoMatch = notesStr.match(/Demo:\s*([^|]+)/i);
      const srcMatch = notesStr.match(/Source:\s*([^|]+)/i);
      const timerMatch = notesStr.match(/Timer:\s*([0-9:]+)/i);
      const fbMatch = notesStr.match(/Feedback:\s*"([^"]+)"/i);
      const notesMatch = notesStr.match(/Notes:\s*([^|]+)/i);
      const duration = row.timer_duration || (timerMatch ? timerMatch[1].trim() : '—');
      const extractedTier = extractDealTier(row);

      return {
        id: row.id,
        shopId: row.shop_id,
        dateStr,
        dateDisplay,
        timeDisplay,
        employee: employeeName,
        employeeEmail,
        customer: shop?.name || row.shop_name || '',
        phone: (shop?.phone || '').replace(/\D/g, '').slice(-10),
        callStatus: row.response_type || 'Answered',
        response: normalizeResponseCategory(row) || '—',
        dealTier: extractedTier || undefined,
        positiveLevelBadge: formatDealTierBadge(extractedTier) || '—',
        demo: row.demo_status || (demoMatch ? demoMatch[1].trim() : '—'),
        whatsappDemoSchedule: extractWhatsappDemoSchedule(row) || undefined,
        source: row.lead_source || (srcMatch ? srcMatch[1].trim() : '—'),
        duration,
        durationSeconds: parseDurationToSeconds(duration),
        feedback: row.customer_feedback || (fbMatch ? fbMatch[1].trim() : '—'),
        notes: notesMatch ? notesMatch[1].trim() : notesStr || '—',
        reporter: employeeName,
        hasFollowUp: Boolean(row.follow_up_date) || Boolean(row.whatsapp_demo_date),
        quickCloseStatus: row.quick_close_status || undefined,
        rawDate,
      };
    });
  }, [responses, shopMap, crmUsers, testAccountIds]);

  const uniqueEmployees = useMemo(() => {
    const set = new Set<string>();
    crmUsers.forEach((u) => {
      if (u.name) set.add(u.name);
    });
    callLogs.forEach((c) => {
      if (c.employee) set.add(c.employee);
    });
    return Array.from(set).sort();
  }, [callLogs, crmUsers]);

  // Base filtered calls by Calls Made window + Report Date + Report Employee
  const baseReportCalls = useMemo(() => {
    return callLogs.filter((c) => {
      if (callsWindow !== 'all') {
        if (!doesDateKeyMatchCallsWindow(c.dateStr, callsWindow, customFromDate, customToDate, todayKey)) {
          return false;
        }
      }
      if (reportDateFilter && c.dateStr !== reportDateFilter) return false;
      if (
        reportEmployeeFilter !== 'all' &&
        c.employee.toLowerCase() !== reportEmployeeFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [
    callLogs,
    callsWindow,
    customFromDate,
    customToDate,
    todayKey,
    reportDateFilter,
    reportEmployeeFilter,
  ]);

  const callMetrics = useMemo(() => {
    let positive = 0;
    let negative = 0;
    let noResponse = 0;
    let answered = 0;
    let noAnswer = 0;
    let notReachable = 0;
    let totalDurationSeconds = 0;

    baseReportCalls.forEach((c) => {
      if (c.response === 'Positive') positive += 1;
      if (c.response === 'Negative') negative += 1;
      if (c.response === 'No Response') noResponse += 1;
      const lower = c.callStatus.toLowerCase();
      if (lower.includes('answer') && !lower.includes('no')) answered += 1;
      if (lower.includes('no answer')) noAnswer += 1;
      if (lower.includes('reachable')) notReachable += 1;
      totalDurationSeconds += c.durationSeconds || 0;
    });

    return {
      totalCalls: baseReportCalls.length,
      positive,
      negative,
      noResponse,
      answered,
      noAnswer,
      notReachable,
      totalDuration: formatDurationSeconds(totalDurationSeconds),
    };
  }, [baseReportCalls]);

  const callReportSubTabCounts = useMemo(() => {
    let followups = 0;
    let responded = 0;
    let noResponse = 0;
    let positive = 0;
    let negative = 0;
    let hotLead = 0;
    let waFollowup = 0;
    let yetToCall = 0;

    baseReportCalls.forEach((c) => {
      if (c.hasFollowUp) followups += 1;
      if (c.response === 'Positive' || c.response === 'Negative') {
        responded += 1;
      } else {
        noResponse += 1;
      }
      if (c.response === 'Positive') positive += 1;
      if (c.response === 'Negative') negative += 1;
      if (c.positiveLevelBadge === 'Hot Lead') hotLead += 1;
      if (c.demo === 'WhatsApp Demo' || c.whatsappDemoSchedule) waFollowup += 1;
      if (c.response === 'No Response' || c.response === '—') yetToCall += 1;
    });

    return {
      all: baseReportCalls.length,
      followups,
      responded,
      noResponse,
      positive,
      negative,
      hotLead,
      waFollowup,
      yetToCall,
    };
  }, [baseReportCalls]);

  const filteredCallDetails = useMemo(() => {
    if (reportSubTab === 'all') return baseReportCalls;
    return baseReportCalls.filter((c) => {
      if (reportSubTab === 'followups') return c.hasFollowUp;
      if (reportSubTab === 'responded') return c.response === 'Positive' || c.response === 'Negative';
      if (reportSubTab === 'no_response') return c.response === 'No Response' || c.response === '—';
      if (reportSubTab === 'positive') return c.response === 'Positive';
      if (reportSubTab === 'negative') return c.response === 'Negative';
      if (reportSubTab === 'hot_lead') return c.positiveLevelBadge === 'Hot Lead';
      if (reportSubTab === 'wa_followup') return c.demo === 'WhatsApp Demo' || Boolean(c.whatsappDemoSchedule);
      if (reportSubTab === 'yet_to_call') return c.response === 'No Response' || c.response === '—';
      return true;
    });
  }, [baseReportCalls, reportSubTab]);

  const sortedCallDetails = useMemo(
    () =>
      sortByAccessors(filteredCallDetails, callSort, {
        date: (c) => new Date(c.rawDate || 0).getTime(),
        time: (c) => new Date(c.rawDate || 0).getTime(),
        employee: (c) => c.employee,
        customer: (c) => c.customer,
        phone: (c) => c.phone,
        callStatus: (c) => c.callStatus,
        response: (c) => c.response,
        positiveLevel: (c) => c.positiveLevelBadge,
        demo: (c) => c.demo,
        source: (c) => c.source,
        duration: (c) => c.durationSeconds,
        feedback: (c) => c.feedback,
        notes: (c) => c.notes,
        reporter: (c) => c.reporter,
      }),
    [filteredCallDetails, callSort]
  );

  const totalReportPages = Math.max(1, Math.ceil(sortedCallDetails.length / ROWS_PER_PAGE));
  const safeReportPage = Math.min(reportPage, totalReportPages);
  const paginatedCallDetails = useMemo(() => {
    const start = (safeReportPage - 1) * ROWS_PER_PAGE;
    return sortedCallDetails.slice(start, start + ROWS_PER_PAGE);
  }, [sortedCallDetails, safeReportPage]);

  const employeePerformance = useMemo<EmployeeStat[]>(() => {
    const map = new Map<string, EmployeeStat>();
    baseReportCalls.forEach((c) => {
      const key = c.employee || 'Support';
      const existing = map.get(key) || {
        name: key,
        email: c.employeeEmail || '—',
        totalCalls: 0,
        positive: 0,
        negative: 0,
        noResponse: 0,
        answered: 0,
        noAnswer: 0,
        notReachable: 0,
        totalDurationSeconds: 0,
        avgDuration: '—',
        totalDurationFormatted: '00m 00s',
      };
      existing.totalCalls += 1;
      if (c.response === 'Positive') existing.positive += 1;
      if (c.response === 'Negative') existing.negative += 1;
      if (c.response === 'No Response') existing.noResponse += 1;
      const lower = c.callStatus.toLowerCase();
      if (lower.includes('answer') && !lower.includes('no')) existing.answered += 1;
      if (lower.includes('no answer')) existing.noAnswer += 1;
      if (lower.includes('reachable')) existing.notReachable += 1;
      existing.totalDurationSeconds += c.durationSeconds || 0;
      map.set(key, existing);
    });
    const list = Array.from(map.values());
    list.forEach((e) => {
      e.avgDuration = formatAvgDuration(e.totalDurationSeconds, e.answered);
      e.totalDurationFormatted = formatDurationSeconds(e.totalDurationSeconds);
    });
    return sortByAccessors(list, empSort, {
      name: (e) => e.name,
      email: (e) => e.email,
      totalCalls: (e) => e.totalCalls,
      positive: (e) => e.positive,
      negative: (e) => e.negative,
      answered: (e) => e.answered,
      noAnswer: (e) => e.noAnswer,
      notReachable: (e) => e.notReachable,
      avgDuration: (e) => (e.answered > 0 ? Math.round(e.totalDurationSeconds / e.answered) : 0),
      totalDuration: (e) => e.totalDurationSeconds,
    });
  }, [baseReportCalls, empSort]);

  const employeeTotals = useMemo(() => {
    const totalCalls = employeePerformance.reduce((s, e) => s + e.totalCalls, 0);
    const positive = employeePerformance.reduce((s, e) => s + e.positive, 0);
    const negative = employeePerformance.reduce((s, e) => s + e.negative, 0);
    const noResponse = employeePerformance.reduce((s, e) => s + e.noResponse, 0);
    const answered = employeePerformance.reduce((s, e) => s + e.answered, 0);
    const noAnswer = employeePerformance.reduce((s, e) => s + e.noAnswer, 0);
    const notReachable = employeePerformance.reduce((s, e) => s + e.notReachable, 0);
    const totalDurationSeconds = employeePerformance.reduce(
      (s, e) => s + e.totalDurationSeconds,
      0
    );
    return {
      totalCalls,
      positive,
      negative,
      noResponse,
      answered,
      noAnswer,
      notReachable,
      avgDuration: formatAvgDuration(totalDurationSeconds, answered),
      totalDurationFormatted: formatDurationSeconds(totalDurationSeconds),
    };
  }, [employeePerformance]);

  // Daily Call Report inline Quick-Close dropdown (`Close…`)
  const handleQuickCloseCall = async (call: CallLog, quickOption: string) => {
    if (!quickOption || !call.shopId) return;
    setClosingCallId(call.id);
    try {
      const outcome: 'Positive' | 'Negative' | 'No Response' =
        quickOption === 'Demo completed, moving to Hot Lead'
          ? 'Positive'
          : quickOption === 'Demo completed'
          ? 'Positive'
          : quickOption === 'Not interested'
          ? 'Negative'
          : 'No Response';

      const tier = quickOption === 'Demo completed, moving to Hot Lead' ? 'Hot Deal' : undefined;

      const saved = await submitCustomerTrackingResponse({
        shop_id: call.shopId,
        shop_name: call.customer,
        employee_name: loggedInEmployeeName,
        employee_email: loggedInEmployeeEmail,
        response_type: outcome === 'No Response' ? 'No Answer' : 'Answered',
        outcome,
        sentiment: outcome,
        deal_tier: tier,
        quick_close_status: quickOption,
        notes: `[${outcome}]${tier ? ` | [Deal: ${tier}]` : ''} | Quick Close: ${quickOption} | Employee: ${loggedInEmployeeName} (${loggedInEmployeeEmail})`,
        created_at: new Date().toISOString(),
      });

      setResponses((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      onShowToast?.(`Updated ${call.customer}: ${quickOption}`);
      setRefreshKey((k) => k + 1);
    } finally {
      setClosingCallId(null);
    }
  };

  // Export CSV (roster or call report depending on active tab)
  const handleExportCSV = () => {
    if (!isAdminOrSuperAdmin) return;
    if (activeTab === 'daily_report') {
      const headers = [
        'DATE',
        'TIME',
        'EMPLOYEE',
        'CUSTOMER',
        'PHONE',
        'CALL_STATUS',
        'RESPONSE',
        'POSITIVE_LEVEL',
        'DEMO',
        'SOURCE',
        'DURATION',
        'FEEDBACK',
        'NOTES',
        'REPORTER',
      ];
      const rows = filteredCallDetails.map((c) => [
        `"${c.dateDisplay}"`,
        `"${c.timeDisplay}"`,
        `"${c.employee.replace(/"/g, '""')}"`,
        `"${c.customer.replace(/"/g, '""')}"`,
        `"${c.phone}"`,
        `"${c.callStatus}"`,
        `"${c.response}"`,
        `"${c.positiveLevelBadge}"`,
        `"${c.demo}"`,
        `"${c.source.replace(/"/g, '""')}"`,
        `"${c.duration}"`,
        `"${c.feedback.replace(/"/g, '""')}"`,
        `"${c.notes.replace(/"/g, '""')}"`,
        `"${c.reporter.replace(/"/g, '""')}"`,
      ]);
      const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daily_call_report_${reportDateFilter || 'all'}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onShowToast?.('Exported Daily Call Report to Excel/CSV');
      return;
    }

    const headers = [
      '#',
      'CUSTOMER ID',
      'SHOP NAME',
      'OWNER NAME',
      'PHONE',
      'STATE',
      'CITY',
      'DATE JOINED',
      'RESPONSE',
      'POSITIVE LEVEL',
      'PROFILE SETUP',
      'ORDERS',
      'CUSTOMERS',
      'ACTIVE',
      'PREMIUM',
    ];
    const rows = visibleRosterRows.map((row, idx) => {
      const wm = getRowWindowMetrics(row);
      return [
        idx + 1,
        `"${row.customerCode}"`,
        `"${row.shopName.replace(/"/g, '""')}"`,
        `"${row.ownerName.replace(/"/g, '""')}"`,
        `"${row.phone}"`,
        `"${row.state}"`,
        `"${row.city}"`,
        `"${row.dateJoinedFormatted}"`,
        `"${wm.statusBadgeInWindow}"`,
        `"${formatDealTierBadge(wm.dealTierInWindow)}"`,
        `"${row.profileSetup ? 'Yes' : 'No'}"`,
        row.ordersCount,
        row.customersCount,
        `"${row.isActive ? 'Yes' : 'No'}"`,
        `"${row.isPremium ? 'Yes' : 'No'}"`,
      ];
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customer_tracking_roster_${activeTab}_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onShowToast?.('Exported Customer Tracking roster to CSV');
  };

  const callsWindowLabel =
    callsWindow === 'all'
      ? 'All time'
      : callsWindow === 'today'
      ? 'Today'
      : callsWindow === 'custom'
      ? `${customFromDate || 'Start'} to ${customToDate || 'Today'}`
      : callsWindow;

  return (
    <div className="space-y-4 font-sans text-neutral-900 pb-16">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 m-0">
            Customer Tracking
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Shop rosters with call responses, follow-ups, and daily call tracking.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="small"
            icon={
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#0A0A0A] ${
                  isLoading || externalLoading ? 'animate-spin' : ''
                }`}
              />
            }
            onClick={() => {
              setRefreshKey((k) => k + 1);
              onRefresh?.();
            }}
          >
            Refresh
          </Button>

          {isAdminOrSuperAdmin && (
            <Button
              size="small"
              icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0A0A0A]" />}
              onClick={handleExportCSV}
            >
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* 2. Top 9 Summary KPI Strip (Deleted customers excluded, includes Premium) */}
      <div className="crm-panel grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9 divide-y sm:divide-y-0 sm:divide-x divide-neutral-100 overflow-hidden">
        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            TOTAL SHOPS
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.totalShops.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            FOLLOWUPS
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.followups.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            ACTIVE
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.active.toLocaleString('en-IN')}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('all');
            setPremiumFilter((prev) => (prev === 'premium' ? 'all' : 'premium'));
          }}
          title={
            premiumFilter === 'premium'
              ? 'Showing premium customers — click to show all'
              : 'Click to filter premium customers'
          }
          className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
            premiumFilter === 'premium'
              ? 'bg-neutral-950 text-white'
              : 'hover:bg-neutral-50'
          }`}
        >
          <span
            className={`text-[10px] font-bold uppercase tracking-wider block ${
              premiumFilter === 'premium' ? 'text-neutral-300' : 'text-neutral-400'
            }`}
          >
            PREMIUM
          </span>
          <div
            className={`text-lg font-extrabold mt-0.5 tabular-nums ${
              premiumFilter === 'premium' ? 'text-white' : 'text-neutral-900'
            }`}
          >
            {summary.premium.toLocaleString('en-IN')}
          </div>
        </button>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            RESPONDED
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.responded.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            POSITIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
            <span className="text-lg font-extrabold text-neutral-800">
              {summary.positive.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-neutral-800/90">
              ({summary.positivePct}%)
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            NEGATIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
            <span className="text-lg font-extrabold text-neutral-800">
              {summary.negative.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-neutral-800/90">
              ({summary.negativePct}%)
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            NO RESPONSE
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.noResponse.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
            YET TO CALL
          </span>
          <div className="text-lg font-extrabold text-neutral-900 mt-0.5 tabular-nums">
            {summary.yetToCall.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* 3. Calls Made Date Pills */}
      <div className="flex items-center gap-2 flex-wrap pt-0.5">
        <span className="text-xs font-medium text-neutral-500 mr-1">Calls made:</span>
        <button
          type="button"
          onClick={() => setCallsWindow('all')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            callsWindow === 'all'
              ? 'bg-[#0A0A0A] text-white shadow-2xs'
              : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
          }`}
        >
          All time
        </button>
        <button
          type="button"
          onClick={() => setCallsWindow('today')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            callsWindow === 'today'
              ? 'bg-[#0A0A0A] text-white shadow-2xs'
              : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
          }`}
        >
          Today
        </button>
        {callMonthPills.map((mp) => (
          <button
            key={mp.key}
            type="button"
            onClick={() => setCallsWindow(mp.key)}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              callsWindow === mp.key
                ? 'bg-[#0A0A0A] text-white shadow-2xs'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
            }`}
          >
            {mp.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCallsWindow('custom')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            callsWindow === 'custom'
              ? 'bg-[#0A0A0A] text-white shadow-2xs'
              : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
          }`}
        >
          Custom
        </button>

        {callsWindow === 'custom' && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 bg-white text-xs">
            <input
              type="date"
              aria-label="From date"
              value={customFromDate}
              onChange={(e) => setCustomFromDate(e.target.value)}
              className="text-xs text-neutral-800 bg-transparent focus:outline-none cursor-pointer"
            />
            <span className="text-neutral-400 text-[11px]">to</span>
            <input
              type="date"
              aria-label="To date"
              value={customToDate}
              onChange={(e) => setCustomToDate(e.target.value)}
              className="text-xs text-neutral-800 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>
        )}
      </div>

      {/* 4. Status Tabs Row */}
      <div className="flex items-center gap-2 flex-wrap">
        {(
          [
            { key: 'all', label: `All (${tabCounts.all.toLocaleString('en-IN')})` },
            { key: 'followups', label: `Followups (${tabCounts.followups.toLocaleString('en-IN')})` },
            { key: 'responded', label: `Responded (${tabCounts.responded.toLocaleString('en-IN')})` },
            {
              key: 'no_response',
              label: `No response from calls (${tabCounts.noResponse.toLocaleString('en-IN')})`,
            },
            {
              key: 'yet_to_call',
              label: `Yet to call (${tabCounts.yetToCall.toLocaleString('en-IN')})`,
            },
            { key: 'positive', label: `Positive (${tabCounts.positive.toLocaleString('en-IN')})` },
            { key: 'negative', label: `Negative (${tabCounts.negative.toLocaleString('en-IN')})` },
            { key: 'daily_report', label: 'Daily Call Report' },
          ] as Array<{ key: RosterTabKey; label: string }>
        ).map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                isSelected
                  ? 'bg-[#0A0A0A] text-white shadow-xs'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 5. MAIN BODY: Either Daily Call Report OR Shop Tracking Roster */}
      {activeTab === 'daily_report' ? (
        <div className="space-y-5 pt-1">
          {/* Daily Call Report Controls */}
          <div className="crm-panel flex flex-col lg:flex-row items-start lg:items-end justify-between gap-3 p-4">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-500 block">
                  DATE
                </label>
                <div className="flex items-center gap-2">
                  <Tag style={{ margin: 0, fontWeight: 700 }}>
                    {callsWindowLabel}
                  </Tag>
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      value={reportDateFilter}
                      onChange={(e) => setReportDateFilter(e.target.value)}
                      className="w-40 h-[30px] px-2.5 text-xs bg-white text-neutral-900 border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0A0A0A] cursor-pointer"
                    />
                    {reportDateFilter && (
                      <Button size="small" onClick={() => setReportDateFilter('')}>
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-500 block">
                  EMPLOYEE
                </label>
                <Select
                  size="small"
                  value={reportEmployeeFilter}
                  onChange={(val) => setReportEmployeeFilter(val)}
                  style={{ minWidth: 175 }}
                  options={[
                    { value: 'all', label: 'All Employees' },
                    ...uniqueEmployees.map((emp) => ({ value: emp, label: emp })),
                  ]}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="small"
                icon={<RefreshCw className={`w-3.5 h-3.5 text-[#0A0A0A] ${isLoading ? 'animate-spin' : ''}`} />}
                onClick={() => setRefreshKey((k) => k + 1)}
              >
                View Report
              </Button>
              {isAdminOrSuperAdmin && (
                <>
                  <Button
                    size="small"
                    icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0A0A0A]" />}
                    onClick={handleExportCSV}
                  >
                    Download Excel
                  </Button>
                  <Button
                    size="small"
                    icon={<Printer className="w-3.5 h-3.5 text-[#0A0A0A]" />}
                    onClick={() => window.print()}
                  >
                    Download PDF
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* 7 Daily Call Summary KPI Cards (IronDrobe Parity) */}
          <div className="ct-kpis-row">
            {[
              { label: 'TOTAL CALLS', val: callMetrics.totalCalls, accent: 'text-neutral-900' },
              { label: 'POSITIVE', val: callMetrics.positive, accent: 'text-neutral-800' },
              { label: 'NEGATIVE', val: callMetrics.negative, accent: 'text-neutral-800' },
              { label: 'ANSWERED', val: callMetrics.answered, accent: 'text-neutral-900' },
              { label: 'NO ANSWER', val: callMetrics.noAnswer, accent: 'text-neutral-900' },
              { label: 'NOT REACHABLE', val: callMetrics.notReachable, accent: 'text-neutral-900' },
              { label: 'TOTAL DURATION', val: callMetrics.totalDuration, accent: 'text-[#0A0A0A]' },
            ].map((m) => (
              <div key={m.label} className="ct-kpi-card">
                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">
                  {m.label}
                </span>
                <div className={`text-lg font-extrabold mt-1 tabular-nums ${m.accent}`}>{m.val}</div>
              </div>
            ))}
          </div>

          {/* Employee Performance Table (with TOTAL DURATION column + TOTAL footer) */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-neutral-900 tracking-tight">Employee Performance</h2>
            <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50/80 border-b border-neutral-200 text-neutral-600 font-bold uppercase tracking-wider text-[10.5px]">
                    <tr>
                      <SortableTh label="EMPLOYEE" sortKey="name" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-4 py-2.5" />
                      <SortableTh label="EMAIL" sortKey="email" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-4 py-2.5" />
                      <SortableTh label="TOTAL CALLS" sortKey="totalCalls" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="POSITIVE" sortKey="positive" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="NEGATIVE" sortKey="negative" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="ANSWERED" sortKey="answered" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="NO ANSWER" sortKey="noAnswer" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="NOT REACHABLE" sortKey="notReachable" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="center" className="px-4 py-2.5" />
                      <SortableTh label="AVG DURATION" sortKey="avgDuration" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="right" className="px-4 py-2.5" />
                      <SortableTh label="TOTAL DURATION" sortKey="totalDuration" sort={empSort} onSort={(k, d) => setEmpSort((s) => nextSortState(s, k, d))} align="right" className="px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {employeePerformance.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-6 text-center text-neutral-400">
                          No employee performance records logged yet.
                        </td>
                      </tr>
                    ) : (
                      employeePerformance.map((emp) => (
                        <tr key={emp.name} className="hover:bg-neutral-50/50 transition-colors">
                          <td className="px-4 py-2.5 font-semibold text-neutral-900 whitespace-nowrap">
                            {emp.name}
                          </td>
                          <td className="px-4 py-2.5 text-neutral-600 whitespace-nowrap">
                            {emp.email}
                          </td>
                          <td className="px-4 py-2.5 text-center font-medium tabular-nums">
                            {emp.totalCalls}
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold text-neutral-950 tabular-nums">
                            {emp.positive}
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold text-neutral-950 tabular-nums">
                            {emp.negative}
                          </td>
                          <td className="px-4 py-2.5 text-center font-medium tabular-nums">
                            {emp.answered}
                          </td>
                          <td className="px-4 py-2.5 text-center font-medium tabular-nums">
                            {emp.noAnswer}
                          </td>
                          <td className="px-4 py-2.5 text-center font-medium tabular-nums">
                            {emp.notReachable}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
                            {emp.avgDuration}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-[#0A0A0A] whitespace-nowrap tabular-nums">
                            {emp.totalDurationFormatted}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {employeePerformance.length > 0 && (
                    <tfoot className="bg-neutral-50/80 border-t border-neutral-200 font-bold text-neutral-900 text-xs">
                      <tr>
                        <td className="px-4 py-2.5">TOTAL</td>
                        <td className="px-4 py-2.5 text-neutral-400">—</td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.totalCalls}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.positive}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.negative}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.answered}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.noAnswer}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {employeeTotals.notReachable}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {employeeTotals.avgDuration}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#0A0A0A] whitespace-nowrap tabular-nums">
                          {employeeTotals.totalDurationFormatted}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>

          {/* Call Details Section with 9 Sub-Tabs + 15 Columns + 50/page Pagination */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-neutral-900 tracking-tight m-0">Call Details</h2>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'all', label: `All (${callReportSubTabCounts.all})` },
                    { key: 'followups', label: `Followups (${callReportSubTabCounts.followups})` },
                    { key: 'responded', label: `Responded (${callReportSubTabCounts.responded})` },
                    {
                      key: 'no_response',
                      label: `No response from calls (${callReportSubTabCounts.noResponse})`,
                    },
                    { key: 'positive', label: `Positive (${callReportSubTabCounts.positive})` },
                    { key: 'negative', label: `Negative (${callReportSubTabCounts.negative})` },
                    { key: 'hot_lead', label: `Hot Lead (${callReportSubTabCounts.hotLead})` },
                    { key: 'wa_followup', label: `WA Followup (${callReportSubTabCounts.waFollowup})` },
                    { key: 'yet_to_call', label: `Yet to call (${callReportSubTabCounts.yetToCall})` },
                  ] as Array<{ key: CallDetailsSubTab; label: string }>
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setReportSubTab(st.key)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                      reportSubTab === st.key
                        ? 'bg-[#0A0A0A] text-white shadow-2xs'
                        : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50/80 border-b border-neutral-200 text-neutral-600 font-bold uppercase tracking-wider text-[10.5px]">
                    <tr>
                      <SortableTh label="DATE" sortKey="date" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="TIME" sortKey="time" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="EMPLOYEE" sortKey="employee" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="CUSTOMER" sortKey="customer" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="PHONE" sortKey="phone" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="CALL STATUS" sortKey="callStatus" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="RESPONSE" sortKey="response" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" align="center" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="POSITIVE LEVEL" sortKey="positiveLevel" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" align="center" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="DEMO" sortKey="demo" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="SOURCE" sortKey="source" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="DURATION" sortKey="duration" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} className="px-3 py-2.5 whitespace-nowrap" />
                      <SortableTh label="FEEDBACK" sortKey="feedback" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5" />
                      <SortableTh label="NOTES" sortKey="notes" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5" />
                      <SortableTh label="REPORTER" sortKey="reporter" sort={callSort} onSort={(k, d) => setCallSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="px-3 py-2.5 whitespace-nowrap" />
                      <th className="px-3 py-2.5 whitespace-nowrap">ADD RESPONSE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {paginatedCallDetails.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="px-4 py-8 text-center text-neutral-400">
                          No call details matching filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedCallDetails.map((c) => {
                        const shop = c.shopId ? shopMap.get(c.shopId) : undefined;
                        const targetRow = c.shopId ? rosterByShopId.get(c.shopId) : undefined;
                        return (
                          <tr key={c.id} className="hover:bg-[#FAFAFA]/40 transition-colors">
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-800 tabular-nums">
                              {c.dateDisplay}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-600 tabular-nums">
                              {c.timeDisplay}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium text-neutral-900">
                              {c.employee}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {shop ? (
                                <button
                                  type="button"
                                  onClick={() => setDrawerShop(shop)}
                                  className="text-left font-semibold text-[#0A0A0A] hover:text-[#262626] hover:underline cursor-pointer inline-flex items-center gap-1.5"
                                >
                                  <span>{c.customer}</span>
                                  <SubscriptionStatusIcon
                                    state={getShopSubscriptionState(shop.id, subscriptions, shop)}
                                    size="xs"
                                  />
                                </button>
                              ) : (
                                <span className="font-semibold text-neutral-900">{c.customer}</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                              {c.phone ? (
                                <a
                                  href={`tel:${c.phone}`}
                                  className="inline-flex items-center gap-1 text-neutral-900 font-semibold hover:text-[#0A0A0A]"
                                >
                                  <Phone className="w-3 h-3 text-[#0A0A0A]" />
                                  <span>{c.phone}</span>
                                </a>
                              ) : (
                                <span className="text-neutral-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-900 font-medium">
                              {c.callStatus}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-center">
                              {c.response === 'Positive' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-neutral-950 text-white border border-neutral-950">
                                  Positive
                                </span>
                              ) : c.response === 'Negative' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white text-neutral-700 border border-neutral-400 border-dashed">
                                  Negative
                                </span>
                              ) : (
                                <span className="text-neutral-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-center">
                              {c.positiveLevelBadge !== '—' ? (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                                    c.positiveLevelBadge === 'Hot Lead'
                                      ? 'bg-neutral-950 text-white'
                                      : c.positiveLevelBadge === 'Avg'
                                      ? 'bg-neutral-100 text-neutral-950'
                                      : 'bg-neutral-200 text-neutral-800'
                                  }`}
                                >
                                  {c.positiveLevelBadge}
                                </span>
                              ) : (
                                <span className="text-neutral-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-700">
                              <div>{c.demo}</div>
                              {c.whatsappDemoSchedule && (
                                <div className="text-[10px] text-neutral-950 font-semibold">
                                  {c.whatsappDemoSchedule}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-700">
                              {c.source}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium text-neutral-800 tabular-nums">
                              {c.duration}
                            </td>
                            <td
                              className="px-3 py-2.5 max-w-[160px] truncate text-neutral-700"
                              title={c.feedback !== '—' ? c.feedback : undefined}
                            >
                              {c.feedback}
                            </td>
                            <td
                              className="px-3 py-2.5 max-w-[180px] truncate text-neutral-600"
                              title={c.notes !== '—' ? c.notes : undefined}
                            >
                              {c.notes}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-neutral-700">
                              {c.reporter}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {targetRow && (
                                  <button
                                    type="button"
                                    onClick={() => openAddResponseModal(targetRow)}
                                    className="px-2 py-1 rounded border border-neutral-300 bg-white hover:bg-[#F4F4F5] hover:border-[#0A0A0A]/50 text-neutral-800 text-[10.5px] font-semibold cursor-pointer"
                                  >
                                    Add response
                                  </button>
                                )}
                                <select
                                  aria-label="Quick close"
                                  value=""
                                  disabled={closingCallId === c.id || !c.shopId}
                                  onChange={(e) => handleQuickCloseCall(c, e.target.value)}
                                  className="px-1.5 py-1 rounded border border-neutral-200 bg-white text-[10.5px] text-neutral-700 cursor-pointer focus:outline-none focus:border-[#0A0A0A]"
                                >
                                  <option value="">
                                    {closingCallId === c.id ? 'Saving...' : c.quickCloseStatus || 'Close…'}
                                  </option>
                                  {QUICK_CLOSE_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Call Details Pagination (50/page) */}
              <div className="px-4 py-2.5 bg-neutral-50/70 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-600 flex-wrap gap-2">
                <div>
                  Showing{' '}
                  <strong className="text-neutral-900">
                    {filteredCallDetails.length === 0 ? 0 : (safeReportPage - 1) * ROWS_PER_PAGE + 1}–
                    {Math.min(safeReportPage * ROWS_PER_PAGE, filteredCallDetails.length)}
                  </strong>{' '}
                  of <strong className="text-neutral-900">{filteredCallDetails.length}</strong> calls
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeReportPage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <span className="text-xs font-semibold text-neutral-700">
                    Page {safeReportPage} of {totalReportPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeReportPage >= totalReportPages}
                    onClick={() => setReportPage((p) => Math.min(totalReportPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="crm-panel overflow-hidden">
          {/* Inline Filter Bar matching IronDrobe (Ant Design Controls) */}
          <div className="px-4 py-3 border-b border-neutral-200/80 flex items-center gap-2.5 flex-wrap bg-white">
            {/* Search */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Search</span>
              <Input
                size="small"
                allowClear
                prefix={<Search className="w-3 h-3 text-neutral-400" />}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, phone, shop id"
                style={{ width: 175 }}
              />
            </div>

            {/* State */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">State</span>
              <Select
                size="small"
                value={stateFilter}
                onChange={(val) => {
                  setStateFilter(val);
                  setCityFilter('all');
                }}
                style={{ minWidth: 110 }}
                options={[
                  { value: 'all', label: 'All states' },
                  ...availableStates.map((st) => ({ value: st, label: st })),
                ]}
              />
            </div>

            {/* City */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">City</span>
              <Select
                size="small"
                value={cityFilter}
                onChange={(val) => setCityFilter(val)}
                style={{ minWidth: 110 }}
                options={[
                  { value: 'all', label: 'All cities' },
                  ...availableCities.map((ct) => ({ value: ct, label: ct })),
                ]}
              />
            </div>

            {/* Active */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Active</span>
              <Select
                size="small"
                value={activeFilter}
                onChange={(val) => setActiveFilter(val as any)}
                style={{ minWidth: 96 }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                  { value: 'paid', label: 'Paid' },
                  { value: 'free', label: 'Free plan' },
                ]}
              />
            </div>

            {/* Premium */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Premium</span>
              <Select
                size="small"
                value={premiumFilter}
                onChange={(val) => setPremiumFilter(val as any)}
                style={{ minWidth: 110 }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'premium', label: 'Premium' },
                  { value: 'free', label: 'Not premium' },
                ]}
              />
            </div>

            {/* Profile setup */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Profile setup</span>
              <Select
                size="small"
                value={profileSetupFilter}
                onChange={(val) => setProfileSetupFilter(val as any)}
                style={{ minWidth: 105 }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'complete', label: 'Complete' },
                  { value: 'incomplete', label: 'Incomplete' },
                ]}
              />
            </div>

            {/* Orders */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Orders</span>
              <Select
                size="small"
                value={ordersFilter}
                onChange={(val) => setOrdersFilter(val as CountBucketFilter)}
                style={{ minWidth: 96 }}
                options={COUNT_BUCKET_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
              />
            </div>

            {/* Customers */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-neutral-500">Customers</span>
              <Select
                size="small"
                value={customersFilter}
                onChange={(val) => setCustomersFilter(val as CountBucketFilter)}
                style={{ minWidth: 96 }}
                options={COUNT_BUCKET_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
              />
            </div>

            {hasCustomFilters && (
              <Button
                size="small"
                type="default"
                icon={<RotateCcw className="w-3 h-3 text-[#0A0A0A]" />}
                onClick={resetAllFilters}
                style={{ marginLeft: 'auto', borderColor: '#A3A3A3', background: '#F5F5F5', color: '#262626' }}
              >
                Reset
              </Button>
            )}
          </div>

          {/* 13-Column Customer Tracking Roster Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-3 px-3 text-center w-10">#</th>
                  <SortableTh label="CUSTOMER ID" sortKey="customerCode" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="NAME" sortKey="name" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PHONE" sortKey="phone" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="STATE & CITY" sortKey="stateCity" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="VERSION" sortKey="version" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="DATE JOINED" sortKey="dateJoined" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="RESPONSE" sortKey="response" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PROFILE SETUP" sortKey="profileSetup" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PHOTO" sortKey="photo" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="ORDERS" sortKey="orders" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="CUSTOMERS" sortKey="customers" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="ACTIVE" sortKey="active" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PREMIUM" sortKey="premium" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {paginatedRosterRows.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="py-12 text-center text-neutral-400">
                      {isLoading && roster.length === 0
                        ? 'Loading customer tracking roster...'
                        : 'No shops match the selected filters.'}
                    </td>
                  </tr>
                ) : (
                  paginatedRosterRows.map((row, idx) => {
                    const wm = getRowWindowMetrics(row);
                    const badge = wm.statusBadgeInWindow;
                    const dealBadge = formatDealTierBadge(wm.dealTierInWindow);
                    const rowIndex = (safeRosterPage - 1) * ROWS_PER_PAGE + idx + 1;

                    return (
                      <tr
                        key={row.shopId}
                        className="hover:bg-[#FAFAFA]/40 transition-colors align-middle"
                      >
                        {/* # */}
                        <td className="py-3 px-3 text-center text-neutral-500 tabular-nums">
                          {rowIndex}
                        </td>

                        {/* CUSTOMER ID */}
                        <td className="py-3 px-3 text-[11.5px] font-semibold text-neutral-800 whitespace-nowrap tabular-nums">
                          {row.customerCode}
                        </td>

                        {/* NAME + OWNER SUBLINE (Shows clickable hyphen '-' when incomplete signup has no shop/owner name) */}
                        <td className="py-3 px-3 min-w-[180px]">
                          <div className="flex flex-col">
                            {row.shopName || row.ownerName ? (
                              <>
                                {row.shopName ? (
                                  <button
                                    type="button"
                                    onClick={() => setDrawerShop(row.shop)}
                                    className="text-left font-bold text-[#0A0A0A] hover:text-[#262626] hover:underline cursor-pointer inline-flex items-center gap-1.5"
                                  >
                                    <span>{row.shopName}</span>
                                    <SubscriptionStatusIcon
                                      state={row.subscriptionState}
                                      size="xs"
                                    />
                                  </button>
                                ) : null}
                                {row.ownerName ? (
                                  <button
                                    type="button"
                                    onClick={() => setDrawerShop(row.shop)}
                                    className={`text-left truncate max-w-[200px] cursor-pointer ${
                                      row.shopName
                                        ? 'text-[11px] text-neutral-500 mt-0.5 hover:text-[#0A0A0A]'
                                        : 'text-xs font-semibold text-neutral-800 hover:text-[#0A0A0A] hover:underline'
                                    }`}
                                  >
                                    {row.ownerName}
                                  </button>
                                ) : null}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDrawerShop(row.shop)}
                                title="View incomplete signup details"
                                className="text-left font-bold text-[#0A0A0A] hover:text-[#262626] hover:underline cursor-pointer inline-flex items-center w-fit px-1"
                              >
                                -
                              </button>
                            )}
                          </div>
                        </td>

                        {/* PHONE */}
                        <td className="py-3 px-3 whitespace-nowrap text-neutral-800 tabular-nums">
                          {row.phone ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span>{row.phone}</span>
                              <a
                                href={`tel:${row.phone}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`Call ${row.phone}`}
                                className="text-[#0A0A0A] hover:text-[#262626] p-0.5 rounded hover:bg-neutral-100 transition-colors"
                              >
                                <Phone className="w-3 h-3" />
                              </a>
                            </div>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>

                        {/* STATE & CITY */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          {row.state || row.city ? (
                            <div className="flex flex-col">
                              <span className="text-[11.5px] font-medium text-neutral-800">
                                {row.state || '—'}
                              </span>
                              {row.city ? (
                                <span className="text-[11px] text-neutral-500 mt-0.5">
                                  {row.city}
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>

                        {/* VERSION */}
                        <td className="py-3 px-3 whitespace-nowrap text-[11.5px] text-neutral-700 tabular-nums">
                          {deviceMetaByShop.get(row.shopId)?.versionLabel || '—'}
                        </td>

                        {/* DATE JOINED */}
                        <td className="py-3 px-3 whitespace-nowrap text-neutral-600 text-[11.5px]">
                          {row.dateJoinedFormatted}
                        </td>

                        {/* RESPONSE + ADD RESPONSE BUTTON */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1.5">
                            <div className="inline-flex items-center gap-1 flex-wrap">
                              {row.isIncompleteRegistration && (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border bg-neutral-100 text-neutral-900 border-neutral-400"
                                  title="OTP verified, shop registration not completed"
                                >
                                  Incomplete
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                                  badge === 'Positive'
                                    ? 'bg-neutral-950 text-white border-neutral-950'
                                    : badge === 'Negative'
                                    ? 'bg-white text-neutral-700 border-neutral-400 border-dashed'
                                    : badge === 'No answer' ||
                                      badge === 'Not reachable' ||
                                      badge === 'No response'
                                    ? 'bg-neutral-100 text-neutral-800 border-neutral-300'
                                    : 'bg-neutral-50 text-neutral-500 border-neutral-200'
                                }`}
                              >
                                {badge}
                              </span>

                              {badge === 'Positive' && dealBadge && (
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    dealBadge === 'Hot Lead'
                                      ? 'bg-neutral-950 text-white'
                                      : dealBadge === 'Avg'
                                      ? 'bg-neutral-100 text-neutral-950'
                                      : 'bg-neutral-200 text-neutral-800'
                                  }`}
                                >
                                  {dealBadge}
                                </span>
                              )}
                            </div>

                            <Button
                              size="small"
                              onClick={() => openAddResponseModal(row)}
                              style={{ fontSize: 11, height: 24, paddingInline: 8 }}
                            >
                              Add response
                            </Button>
                          </div>
                        </td>

                        {/* PROFILE SETUP */}
                        <td className="py-3 px-3 text-center">
                          {row.profileSetup ? (
                            <span
                              className="inline-flex items-center justify-center text-neutral-800 font-bold"
                              title="Profile setup complete"
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center -800 font-bold"
                              title="Profile incomplete"
                            >
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          )}
                        </td>

                        {/* PHOTO */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          {row.photoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({ name: row.shopName, url: row.photoUrl! })
                              }
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg overflow-hidden border border-neutral-200 hover:border-[#0A0A0A] transition-colors cursor-pointer bg-neutral-50"
                              title="View shop photo"
                            >
                              <img
                                src={row.photoUrl}
                                alt={row.shopName}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-400">No photo</span>
                          )}
                        </td>

                        {/* ORDERS */}
                        <td className="py-3 px-3 text-center font-bold text-neutral-900 tabular-nums">
                          {row.ordersCount}
                        </td>

                        {/* CUSTOMERS */}
                        <td className="py-3 px-3 text-center font-bold text-neutral-900 tabular-nums">
                          {row.customersCount}
                        </td>

                        {/* ACTIVE */}
                        <td className="py-3 px-3 text-center">
                          {row.isActive ? (
                            <span className="inline-flex items-center justify-center text-neutral-800">
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center -800">
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          )}
                        </td>

                        {/* PREMIUM */}
                        <td className="py-3 px-3 text-center">
                          {row.isPremium ? (
                            <span className="inline-flex items-center justify-center text-neutral-800">
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center -800">
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 50 Rows/Page Pagination Bar Matching IronDrobe */}
          <div className="px-4 py-2.5 bg-neutral-50/70 border-t border-neutral-200/80 flex items-center justify-between text-xs text-neutral-600 flex-wrap gap-2">
            <div>
              Showing{' '}
              <strong className="text-neutral-900 tabular-nums">
                {visibleRosterRows.length === 0 ? 0 : (safeRosterPage - 1) * ROWS_PER_PAGE + 1}–
                {Math.min(safeRosterPage * ROWS_PER_PAGE, visibleRosterRows.length)}
              </strong>{' '}
              of <strong className="text-neutral-900 tabular-nums">{visibleRosterRows.length}</strong>{' '}
              shops
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeRosterPage <= 1}
                onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 cursor-pointer font-semibold"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <span className="text-xs font-semibold text-neutral-700">
                Page {safeRosterPage} of {totalRosterPages}
              </span>
              <button
                type="button"
                disabled={safeRosterPage >= totalRosterPages}
                onClick={() => setRosterPage((p) => Math.min(totalRosterPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 cursor-pointer font-semibold"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHARED ANT DESIGN TWO-PANE ADD RESPONSE MODAL (IronDrobe Parity) */}
      <CustomerResponseModal
        open={Boolean(activeResponseRow)}
        shopId={activeResponseRow?.shopId || ''}
        shopName={activeResponseRow?.shopName || ''}
        ownerName={activeResponseRow?.ownerName || ''}
        customerCode={activeResponseRow?.customerCode || ''}
        phone={activeResponseRow?.phone || ''}
        defaultBusinessType={activeResponseRow?.shop.shop_type || ''}
        previousResponses={activeResponseRow?.responses || []}
        loggedInEmployeeName={loggedInEmployeeName}
        loggedInEmployeeEmail={loggedInEmployeeEmail}
        onClose={() => setActiveResponseRow(null)}
        onError={(msg) => onShowToast?.(msg)}
        onSaved={(saved, { markIncompleteOnly }) => {
          setResponses((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
          try {
            window.dispatchEvent(new CustomEvent('counterpro_call_response_added', { detail: saved }));
          } catch {
            // ignore
          }
          onShowToast?.(
            markIncompleteOnly
              ? `Flagged ${activeResponseRow?.shopName || activeResponseRow?.customerCode} as Incomplete Registration`
              : `Saved ${saved.outcome} response for ${activeResponseRow?.shopName || activeResponseRow?.customerCode} (${loggedInEmployeeName})`
          );
          setActiveResponseRow(null);
          setRefreshKey((k) => k + 1);
          onRefresh?.();
        }}
      />

      {/* IN-PAGE SHOP DETAIL DRAWER (Preserves Customer Tracking Filters & Page) */}
      <ShopDetailDrawer
        shop={drawerShop}
        profiles={profiles}
        staff={staff}
        customers={customers}
        bills={bills}
        payments={payments}
        subscriptions={subscriptions}
        onClose={() => setDrawerShop(null)}
        onRefresh={() => {
          setRefreshKey((k) => k + 1);
          onRefresh?.();
        }}
      />

      {/* PHOTO LIGHTBOX MODAL */}
      <Modal
        open={Boolean(previewPhoto)}
        onCancel={() => setPreviewPhoto(null)}
        footer={null}
        centered
        width={480}
        title={
          <span className="flex items-center gap-2 text-xs font-bold text-neutral-900">
            <ImageIcon className="w-4 h-4 text-[#0A0A0A]" />
            <span>{previewPhoto?.name || 'Shop Photo'}</span>
          </span>
        }
      >
        {previewPhoto ? (
          <div className="p-2 bg-neutral-50 rounded-lg flex items-center justify-center">
            <img
              src={previewPhoto.url}
              alt={previewPhoto.name}
              className="max-h-[65vh] w-auto rounded-lg object-contain shadow-sm"
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
