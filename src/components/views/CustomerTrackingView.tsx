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
import {
  AdminResponse,
  extractDealTier,
  extractWhatsappDemoSchedule,
  fetchAllResponses,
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
  loading: externalLoading = false,
  onRefresh,
  onShowToast,
}: CustomerTrackingViewProps) {
  const { user } = useAuth();

  // Server-backed responses & optional live server roster
  const [responses, setResponses] = useState<AdminResponse[]>([]);
  const [serverRoster, setServerRoster] = useState<CustomerTrackingRow[] | null>(null);
  const [crmUsers, setCrmUsers] = useState<CrmUserAccount[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  // Roster View Filters (matching IronDrobe)
  const [activeTab, setActiveTab] = useState<RosterTabKey>('all');
  const [callsWindow, setCallsWindow] = useState<string>('all'); // 'all' | 'today' | 'YYYY-MM' | 'custom'
  const [customFromDate, setCustomFromDate] = useState<string>('');
  const [customToDate, setCustomToDate] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive' | 'paid' | 'free'>('all');
  const [premiumFilter, setPremiumFilter] = useState<'all' | 'premium' | 'free'>('all');
  const [profileSetupFilter, setProfileSetupFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [deletedFilter, setDeletedFilter] = useState<'not_deleted' | 'all' | 'deleted'>('not_deleted');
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

  // Inline Add Response Modal State
  const [activeResponseRow, setActiveResponseRow] = useState<CustomerTrackingRow | null>(null);
  const [callStatus, setCallStatus] = useState<'Answered' | 'No Answer' | 'Not Reachable'>('Answered');
  const [responseSentiment, setResponseSentiment] = useState<'Positive' | 'Negative' | 'No Response' | ''>('');
  const [dealTier, setDealTier] = useState<'Hot Deal' | 'Average' | 'Okay' | ''>('');
  const [responseFormError, setResponseFormError] = useState<string>('');
  const [leadSource, setLeadSource] = useState<string>('');
  const [demoStatus, setDemoStatus] = useState<'WhatsApp Demo' | 'Call Demo' | 'No Demo'>('No Demo');
  const [whatsappDemoDate, setWhatsappDemoDate] = useState<string>(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return t.toISOString().slice(0, 10);
  });
  const [whatsappDemoHour, setWhatsappDemoHour] = useState<string>('10 AM');
  const [whatsappDemoMin, setWhatsappDemoMin] = useState<string>('00');
  const [businessType, setBusinessType] = useState<string>('');
  const [customerReason, setCustomerReason] = useState<string>('');
  const [customerFeedback, setCustomerFeedback] = useState<string>('');
  const [responseNotes, setResponseNotes] = useState<string>('');
  const [responseDate, setResponseDate] = useState<string>(() => formatLocalDateTimeInput(new Date()));
  const [addResponseOpenedAt, setAddResponseOpenedAt] = useState<Date | null>(null);
  const [scheduleFollowUp, setScheduleFollowUp] = useState<boolean>(false);
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [followUpHour, setFollowUpHour] = useState<string>('');
  const [followUpMin, setFollowUpMin] = useState<string>('');
  const [followUpPriority, setFollowUpPriority] = useState<string>('Medium');
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [isSavingResponse, setIsSavingResponse] = useState<boolean>(false);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState<boolean>(false);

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

  // Auto-ticking Response Timer while Add Response modal is open
  useEffect(() => {
    if (!activeResponseRow) return;
    const id = setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [activeResponseRow]);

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
    deletedFilter,
    ordersFilter,
    customersFilter,
  ]);

  useEffect(() => {
    setReportPage(1);
  }, [callsWindow, customFromDate, customToDate, reportDateFilter, reportEmployeeFilter, reportSubTab]);

  const openAddResponseModal = (row: CustomerTrackingRow) => {
    const now = new Date();
    setActiveResponseRow(row);
    setCallStatus('Answered');
    setResponseSentiment('');
    setDealTier('');
    setResponseFormError('');
    setLeadSource('');
    setDemoStatus('No Demo');
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    setWhatsappDemoDate(tomorrow.toISOString().slice(0, 10));
    setWhatsappDemoHour('10 AM');
    setWhatsappDemoMin('00');
    setBusinessType(row.shop.shop_type || '');
    setCustomerReason('');
    setCustomerFeedback('');
    setResponseNotes('');
    setAddResponseOpenedAt(now);
    setResponseDate(formatLocalDateTimeInput(now));
    setScheduleFollowUp(false);
    setFollowUpDate('');
    setFollowUpHour('');
    setFollowUpMin('');
    setFollowUpPriority('Medium');
    setTimerSeconds(0);
    setIsDirty(false);
    setShowUnsavedPrompt(false);
  };

  const requestCloseAddResponse = () => {
    if (isDirty) {
      setShowUnsavedPrompt(true);
    } else {
      setActiveResponseRow(null);
      setShowUnsavedPrompt(false);
    }
  };

  const handleSelectCallStatus = (status: 'Answered' | 'No Answer' | 'Not Reachable') => {
    setCallStatus(status);
    setIsDirty(true);
    setResponseFormError('');
    if (status === 'Answered') {
      if (responseSentiment === 'No Response') {
        setResponseSentiment('');
      }
    } else {
      setResponseSentiment('No Response');
      setDealTier('');
    }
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
        setServerRoster(snapshotRes.roster);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBackendData();
  }, [refreshKey, loadBackendData]);

  // Unified live roster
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
      });
    }
    if (serverRoster && serverRoster.length > 0) {
      const byShop = new Map<string, AdminResponse[]>();
      responses.forEach((r) => {
        if (!r?.shop_id) return;
        if (!byShop.has(r.shop_id)) byShop.set(r.shop_id, []);
        byShop.get(r.shop_id)!.push(r);
      });
      return serverRoster.map((row) => {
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
          })[0] || row
        );
      });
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

  // Apply attribute filters (Deleted, State, City, Active, Premium, Profile setup, Orders, Customers, Search)
  const attributeFilteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roster.filter((row) => {
      if (deletedFilter === 'not_deleted' && row.isDeleted) return false;
      if (deletedFilter === 'deleted' && !row.isDeleted) return false;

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
    deletedFilter,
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
      dateJoined: (r) => r.dateJoinedTimestamp,
      response: (r) => getRowWindowMetrics(r).statusBadgeInWindow,
      profileSetup: (r) => (r.profileSetup ? 1 : 0),
      photo: (r) => (r.photoUrl ? 1 : 0),
      orders: (r) => r.ordersCount,
      customers: (r) => r.customersCount,
      active: (r) => (r.isActive ? 1 : 0),
      premium: (r) => (r.isPremium ? 1 : 0),
      deleted: (r) => (r.isDeleted ? 1 : 0),
    });
  }, [attributeFilteredRoster, activeTab, rosterSort, getRowWindowMetrics]);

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
    deletedFilter !== 'not_deleted' ||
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
    setDeletedFilter('not_deleted');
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

  // Core save helper used by normal Save, Incomplete Registration button, and Unsaved Changes "Save Changes"
  const persistModalResponse = async (markIncompleteOnly = false) => {
    if (!activeResponseRow) return false;

    let activeOutcome: 'Positive' | 'Negative' | 'No Response' =
      callStatus !== 'Answered'
        ? 'No Response'
        : responseSentiment === 'Negative'
        ? 'Negative'
        : responseSentiment === 'No Response'
        ? 'No Response'
        : 'Positive';

    if (markIncompleteOnly) {
      activeOutcome = 'No Response';
    } else if (callStatus === 'Answered' && !responseSentiment) {
      setResponseFormError('Select Positive or Negative for Answered calls.');
      return false;
    }

    if (!markIncompleteOnly && activeOutcome === 'Positive' && !dealTier) {
      setResponseFormError('Please select Hot Deal, Avg, or Ok for Positive responses.');
      return false;
    }

    const isWhatsappDemo = callStatus === 'Answered' && demoStatus === 'WhatsApp Demo';
    if (!markIncompleteOnly && isWhatsappDemo && !whatsappDemoDate) {
      setResponseFormError('Please select a WhatsApp demo follow-up date.');
      return false;
    }

    setResponseFormError('');
    setIsSavingResponse(true);

    try {
      const durationStr =
        timerSeconds > 0
          ? `${String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:${String(
              timerSeconds % 60
            ).padStart(2, '0')}`
          : '';

      const notesParts: string[] = [];
      if (markIncompleteOnly) {
        notesParts.push('[Incomplete Registration]');
      } else if (callStatus === 'Answered') {
        notesParts.push(`[${activeOutcome}]`);
        if (activeOutcome === 'Positive' && dealTier) {
          notesParts.push(`[Deal: ${dealTier}]`);
        }
      } else {
        notesParts.push(`[No Response - ${callStatus}]`);
      }

      if (!markIncompleteOnly && callStatus === 'Answered') {
        if (demoStatus && demoStatus !== 'No Demo') {
          notesParts.push(`Demo: ${demoStatus}`);
          if (isWhatsappDemo && whatsappDemoDate) {
            notesParts.push(
              `WA Demo Follow-up: ${whatsappDemoDate} ${whatsappDemoHour}:${whatsappDemoMin}`
            );
          }
        }
        if (leadSource) notesParts.push(`Source: ${leadSource}`);
        if (businessType) notesParts.push(`Business: ${businessType}`);
        if (customerReason.trim()) notesParts.push(`Why: ${customerReason.trim()}`);
        if (customerFeedback.trim()) notesParts.push(`Feedback: "${customerFeedback.trim()}"`);
      }

      if (responseNotes.trim()) notesParts.push(`Notes: ${responseNotes.trim()}`);
      notesParts.push(`Employee: ${loggedInEmployeeName} (${loggedInEmployeeEmail})`);
      if (durationStr) notesParts.push(`Timer: ${durationStr}`);
      if (scheduleFollowUp && followUpDate) {
        notesParts.push(
          `Follow-up: ${followUpDate}${followUpHour ? ` ${followUpHour}` : ''}${
            followUpMin ? `:${followUpMin}` : ''
          } [${followUpPriority}]`
        );
      }

      const openedInputStr = addResponseOpenedAt
        ? formatLocalDateTimeInput(addResponseOpenedAt)
        : '';
      const parsedTime =
        addResponseOpenedAt && responseDate === openedInputStr
          ? addResponseOpenedAt
          : responseDate
          ? new Date(responseDate)
          : new Date();
      const exactIso = !isNaN(parsedTime.getTime())
        ? parsedTime.toISOString()
        : new Date().toISOString();

      const saved = await submitCustomerTrackingResponse({
        shop_id: activeResponseRow.shopId,
        shop_name: activeResponseRow.shopName,
        employee_name: loggedInEmployeeName,
        employee_email: loggedInEmployeeEmail,
        response_type: markIncompleteOnly ? 'No Answer' : callStatus,
        outcome: activeOutcome,
        sentiment: activeOutcome,
        deal_tier: activeOutcome === 'Positive' ? dealTier : undefined,
        notes: notesParts.join(' | '),
        customer_feedback: callStatus === 'Answered' ? customerFeedback.trim() || undefined : undefined,
        customer_reason: callStatus === 'Answered' ? customerReason.trim() || undefined : undefined,
        business_type: callStatus === 'Answered' ? businessType || undefined : undefined,
        incomplete_registration: markIncompleteOnly,
        lead_source: callStatus === 'Answered' ? leadSource || undefined : undefined,
        demo_status: callStatus === 'Answered' ? demoStatus || undefined : undefined,
        whatsapp_demo_date: isWhatsappDemo ? whatsappDemoDate : undefined,
        whatsapp_demo_hour: isWhatsappDemo ? whatsappDemoHour : undefined,
        whatsapp_demo_min: isWhatsappDemo ? whatsappDemoMin : undefined,
        timer_duration: durationStr || undefined,
        follow_up_date:
          scheduleFollowUp && followUpDate
            ? followUpDate
            : isWhatsappDemo
            ? whatsappDemoDate
            : undefined,
        follow_up_priority: followUpPriority,
        created_at: exactIso,
      });

      setResponses((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      try {
        window.dispatchEvent(new CustomEvent('counterpro_call_response_added', { detail: saved }));
      } catch {
        // ignore
      }

      onShowToast?.(
        markIncompleteOnly
          ? `Flagged ${activeResponseRow.shopName} as Incomplete Registration`
          : `Saved ${activeOutcome} response for ${activeResponseRow.shopName} (${loggedInEmployeeName})`
      );
      setActiveResponseRow(null);
      setShowUnsavedPrompt(false);
      setIsDirty(false);
      setRefreshKey((k) => k + 1);
      onRefresh?.();
      return true;
    } finally {
      setIsSavingResponse(false);
    }
  };

  const handleSaveInlineResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistModalResponse(false);
  };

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
      'DELETED',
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
        `"${row.isDeleted ? 'Yes' : 'No'}"`,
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
    <div className="space-y-4 font-sans text-slate-900 pb-16">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 m-0">
            Customer Tracking
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 m-0">
            Shop rosters with call responses, follow-ups, and daily call tracking.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setRefreshKey((k) => k + 1);
              onRefresh?.();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 shadow-2xs cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#EA580C] ${
                isLoading || externalLoading ? 'animate-spin' : ''
              }`}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 shadow-2xs cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 2. Top 9 Summary KPI Strip (Unified Strip Matching IronDrobe) */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 overflow-hidden">
        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            TOTAL SHOPS
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.totalShops.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            FOLLOWUPS
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.followups.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            ACTIVE
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.active.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            DELETED
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.deleted.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            RESPONDED
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.responded.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            POSITIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
            <span className="text-lg font-extrabold text-emerald-600">
              {summary.positive.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-600/90">
              ({summary.positivePct}%)
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            NEGATIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
            <span className="text-lg font-extrabold text-rose-600">
              {summary.negative.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-rose-600/90">
              ({summary.negativePct}%)
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            NO RESPONSE
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.noResponse.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            YET TO CALL
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {summary.yetToCall.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* 3. Calls Made Date Pills */}
      <div className="flex items-center gap-2 flex-wrap pt-0.5">
        <span className="text-xs font-medium text-slate-500 mr-1">Calls made:</span>
        <button
          type="button"
          onClick={() => setCallsWindow('all')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            callsWindow === 'all'
              ? 'bg-[#EA580C] text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
          }`}
        >
          All time
        </button>
        <button
          type="button"
          onClick={() => setCallsWindow('today')}
          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
            callsWindow === 'today'
              ? 'bg-[#EA580C] text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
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
                ? 'bg-[#EA580C] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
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
              ? 'bg-[#EA580C] text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
          }`}
        >
          Custom
        </button>

        {callsWindow === 'custom' && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs">
            <input
              type="date"
              aria-label="From date"
              value={customFromDate}
              onChange={(e) => setCustomFromDate(e.target.value)}
              className="text-xs text-slate-800 bg-transparent focus:outline-none cursor-pointer"
            />
            <span className="text-slate-400 text-[11px]">to</span>
            <input
              type="date"
              aria-label="To date"
              value={customToDate}
              onChange={(e) => setCustomToDate(e.target.value)}
              className="text-xs text-slate-800 bg-transparent focus:outline-none cursor-pointer"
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
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40 hover:text-slate-900'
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
          <div className="flex flex-col lg:flex-row items-start lg:items-end justify-between gap-3 bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 block">
                  DATE
                </label>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1.5 rounded-lg bg-[#FFEDD5] text-[#C2410C] text-xs font-bold">
                    {callsWindowLabel}
                  </span>
                  <div className="relative">
                    <input
                      type="date"
                      value={reportDateFilter}
                      onChange={(e) => setReportDateFilter(e.target.value)}
                      className="w-40 py-1 px-2.5 text-xs bg-white text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-[#EA580C] cursor-pointer"
                    />
                    {reportDateFilter && (
                      <button
                        type="button"
                        onClick={() => setReportDateFilter('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 text-xs font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 block">
                  EMPLOYEE
                </label>
                <select
                  value={reportEmployeeFilter}
                  onChange={(e) => setReportEmployeeFilter(e.target.value)}
                  className="min-w-44 py-1.5 px-3 text-xs bg-white text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-[#EA580C] cursor-pointer font-medium"
                >
                  <option value="all">All Employees</option>
                  {uniqueEmployees.map((emp) => (
                    <option key={emp} value={emp}>
                      {emp}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setRefreshKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#EA580C] ${isLoading ? 'animate-spin' : ''}`} />
                <span>View Report</span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Download Excel</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>

          {/* 7 Daily Call Summary KPI Cards (IronDrobe Parity) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'TOTAL CALLS', val: callMetrics.totalCalls, accent: 'text-slate-900' },
              { label: 'POSITIVE', val: callMetrics.positive, accent: 'text-emerald-600' },
              { label: 'NEGATIVE', val: callMetrics.negative, accent: 'text-rose-600' },
              { label: 'ANSWERED', val: callMetrics.answered, accent: 'text-slate-900' },
              { label: 'NO ANSWER', val: callMetrics.noAnswer, accent: 'text-slate-900' },
              { label: 'NOT REACHABLE', val: callMetrics.notReachable, accent: 'text-slate-900' },
              { label: 'TOTAL DURATION', val: callMetrics.totalDuration, accent: 'text-[#EA580C]' },
            ].map((m) => (
              <div
                key={m.label}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {m.label}
                </span>
                <div className={`text-lg font-extrabold mt-1 tabular-nums ${m.accent}`}>{m.val}</div>
              </div>
            ))}
          </div>

          {/* Employee Performance Table (with TOTAL DURATION column + TOTAL footer) */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">Employee Performance</h2>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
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
                  <tbody className="divide-y divide-slate-100">
                    {employeePerformance.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                          No employee performance records logged yet.
                        </td>
                      </tr>
                    ) : (
                      employeePerformance.map((emp) => (
                        <tr key={emp.name} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                            {emp.name}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                            {emp.email}
                          </td>
                          <td className="px-4 py-2.5 text-center font-medium tabular-nums">
                            {emp.totalCalls}
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold text-emerald-700 tabular-nums">
                            {emp.positive}
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold text-rose-700 tabular-nums">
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
                          <td className="px-4 py-2.5 text-right font-semibold text-[#EA580C] whitespace-nowrap tabular-nums">
                            {emp.totalDurationFormatted}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {employeePerformance.length > 0 && (
                    <tfoot className="bg-slate-50/80 border-t border-slate-200 font-bold text-slate-900 text-xs">
                      <tr>
                        <td className="px-4 py-2.5">TOTAL</td>
                        <td className="px-4 py-2.5 text-slate-400">—</td>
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
                        <td className="px-4 py-2.5 text-right text-[#EA580C] whitespace-nowrap tabular-nums">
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
              <h2 className="text-sm font-bold text-slate-900 tracking-tight m-0">Call Details</h2>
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
                        ? 'bg-[#EA580C] text-white shadow-2xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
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
                  <tbody className="divide-y divide-slate-100">
                    {paginatedCallDetails.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="px-4 py-8 text-center text-slate-400">
                          No call details matching filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedCallDetails.map((c) => {
                        const shop = c.shopId ? shopMap.get(c.shopId) : undefined;
                        const targetRow = c.shopId ? rosterByShopId.get(c.shopId) : undefined;
                        return (
                          <tr key={c.id} className="hover:bg-[#F8F3F0]/40 transition-colors">
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-800 tabular-nums">
                              {c.dateDisplay}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 tabular-nums">
                              {c.timeDisplay}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium text-slate-900">
                              {c.employee}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {shop ? (
                                <button
                                  type="button"
                                  onClick={() => setDrawerShop(shop)}
                                  className="text-left font-semibold text-[#EA580C] hover:text-[#C2410C] hover:underline cursor-pointer inline-flex items-center gap-1.5"
                                >
                                  <span>{c.customer}</span>
                                  <SubscriptionStatusIcon
                                    state={getShopSubscriptionState(shop.id, subscriptions, shop)}
                                    size="xs"
                                  />
                                </button>
                              ) : (
                                <span className="font-semibold text-slate-900">{c.customer}</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                              {c.phone ? (
                                <a
                                  href={`tel:${c.phone}`}
                                  className="inline-flex items-center gap-1 text-slate-900 font-semibold hover:text-[#EA580C]"
                                >
                                  <Phone className="w-3 h-3 text-[#EA580C]" />
                                  <span>{c.phone}</span>
                                </a>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-900 font-medium">
                              {c.callStatus}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-center">
                              {c.response === 'Positive' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Positive
                                </span>
                              ) : c.response === 'Negative' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  Negative
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-center">
                              {c.positiveLevelBadge !== '—' ? (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                                    c.positiveLevelBadge === 'Hot Lead'
                                      ? 'bg-rose-600 text-white'
                                      : c.positiveLevelBadge === 'Avg'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-slate-200 text-slate-800'
                                  }`}
                                >
                                  {c.positiveLevelBadge}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                              <div>{c.demo}</div>
                              {c.whatsappDemoSchedule && (
                                <div className="text-[10px] text-emerald-700 font-semibold">
                                  {c.whatsappDemoSchedule}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                              {c.source}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium text-slate-800 tabular-nums">
                              {c.duration}
                            </td>
                            <td
                              className="px-3 py-2.5 max-w-[160px] truncate text-slate-700"
                              title={c.feedback !== '—' ? c.feedback : undefined}
                            >
                              {c.feedback}
                            </td>
                            <td
                              className="px-3 py-2.5 max-w-[180px] truncate text-slate-600"
                              title={c.notes !== '—' ? c.notes : undefined}
                            >
                              {c.notes}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                              {c.reporter}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {targetRow && (
                                  <button
                                    type="button"
                                    onClick={() => openAddResponseModal(targetRow)}
                                    className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-[#FFEDD5] hover:border-[#EA580C]/50 text-slate-800 text-[10.5px] font-semibold cursor-pointer"
                                  >
                                    Add response
                                  </button>
                                )}
                                <select
                                  aria-label="Quick close"
                                  value=""
                                  disabled={closingCallId === c.id || !c.shopId}
                                  onChange={(e) => handleQuickCloseCall(c, e.target.value)}
                                  className="px-1.5 py-1 rounded border border-slate-200 bg-white text-[10.5px] text-slate-700 cursor-pointer focus:outline-none focus:border-[#EA580C]"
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
              <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-600 flex-wrap gap-2">
                <div>
                  Showing{' '}
                  <strong className="text-slate-900">
                    {filteredCallDetails.length === 0 ? 0 : (safeReportPage - 1) * ROWS_PER_PAGE + 1}–
                    {Math.min(safeReportPage * ROWS_PER_PAGE, filteredCallDetails.length)}
                  </strong>{' '}
                  of <strong className="text-slate-900">{filteredCallDetails.length}</strong> calls
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeReportPage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <span className="text-xs font-semibold text-slate-700">
                    Page {safeReportPage} of {totalReportPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeReportPage >= totalReportPages}
                    onClick={() => setReportPage((p) => Math.min(totalReportPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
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
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          {/* Inline Filter Bar matching IronDrobe */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2.5 flex-wrap bg-white">
            {/* Search */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Search</span>
              <div className="relative">
                <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name, phone, shop id"
                  className="pl-7 pr-2.5 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 w-40 focus:outline-none focus:border-[#EA580C]"
                />
              </div>
            </div>

            {/* State */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">State</span>
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setCityFilter('all');
                }}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All states</option>
                {availableStates.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {/* City */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">City</span>
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All cities</option>
                {availableCities.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>

            {/* Active (All / Active / Inactive / Paid / Free plan) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Active</span>
              <select
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="paid">Paid</option>
                <option value="free">Free plan</option>
              </select>
            </div>

            {/* Premium (All / Premium / Not premium) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Premium</span>
              <select
                value={premiumFilter}
                onChange={(e) => setPremiumFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="premium">Premium</option>
                <option value="free">Not premium</option>
              </select>
            </div>

            {/* Profile setup */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Profile setup</span>
              <select
                value={profileSetupFilter}
                onChange={(e) => setProfileSetupFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="complete">Complete</option>
                <option value="incomplete">Incomplete</option>
              </select>
            </div>

            {/* Deleted */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Deleted</span>
              <select
                value={deletedFilter}
                onChange={(e) => setDeletedFilter(e.target.value as any)}
                className={`px-2 py-1 text-xs rounded-md border focus:outline-none cursor-pointer ${
                  deletedFilter === 'not_deleted'
                    ? 'border-[#EA580C]/40 bg-[#FFEDD5]/40 text-[#C2410C] font-semibold'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <option value="not_deleted">Not deleted</option>
                <option value="all">All</option>
                <option value="deleted">Deleted</option>
              </select>
            </div>

            {/* Orders (0..5, 6-10, 11-15, 16-20, 21-100, Above 100) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Orders</span>
              <select
                value={ordersFilter}
                onChange={(e) => setOrdersFilter(e.target.value as CountBucketFilter)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                {COUNT_BUCKET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Customers (0..5, 6-10, 11-15, 16-20, 21-100, Above 100) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Customers</span>
              <select
                value={customersFilter}
                onChange={(e) => setCustomersFilter(e.target.value as CountBucketFilter)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                {COUNT_BUCKET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {hasCustomFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFEDD5] text-[#C2410C] text-[11px] font-semibold hover:bg-[#FED7AA] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* 13-Column Customer Tracking Roster Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3 text-center w-10">#</th>
                  <SortableTh label="CUSTOMER ID" sortKey="customerCode" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="NAME" sortKey="name" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PHONE" sortKey="phone" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="DATE JOINED" sortKey="dateJoined" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="RESPONSE" sortKey="response" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} defaultDir="asc" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PROFILE SETUP" sortKey="profileSetup" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PHOTO" sortKey="photo" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="ORDERS" sortKey="orders" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="CUSTOMERS" sortKey="customers" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="ACTIVE" sortKey="active" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="PREMIUM" sortKey="premium" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                  <SortableTh label="DELETED" sortKey="deleted" sort={rosterSort} onSort={(k, d) => setRosterSort((s) => nextSortState(s, k, d))} align="center" className="py-3 px-3 whitespace-nowrap" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRosterRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-slate-400">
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
                        className="hover:bg-[#F8F3F0]/40 transition-colors align-middle"
                      >
                        {/* # */}
                        <td className="py-3 px-3 text-center text-slate-500 tabular-nums">
                          {rowIndex}
                        </td>

                        {/* CUSTOMER ID */}
                        <td className="py-3 px-3 text-[11.5px] font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                          {row.customerCode}
                        </td>

                        {/* NAME + OWNER SUBLINE (Left blank when unfilled; never displays 'Shop Owner' or placeholder hyphens) */}
                        <td className="py-3 px-3 min-w-[180px]">
                          <div className="flex flex-col">
                            {row.shopName || row.ownerName ? (
                              <>
                                {row.shopName ? (
                                  <button
                                    type="button"
                                    onClick={() => setDrawerShop(row.shop)}
                                    className="text-left font-bold text-[#EA580C] hover:text-[#C2410C] hover:underline cursor-pointer inline-flex items-center gap-1.5"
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
                                        ? 'text-[11px] text-slate-500 mt-0.5 hover:text-[#EA580C]'
                                        : 'text-xs font-semibold text-slate-800 hover:text-[#EA580C] hover:underline'
                                    }`}
                                  >
                                    {row.ownerName}
                                  </button>
                                ) : null}
                              </>
                            ) : (
                              <span className="inline-block min-h-[16px]" />
                            )}
                          </div>
                        </td>

                        {/* PHONE */}
                        <td className="py-3 px-3 whitespace-nowrap text-slate-800 tabular-nums">
                          {row.phone ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span>{row.phone}</span>
                              <a
                                href={`tel:${row.phone}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`Call ${row.phone}`}
                                className="text-[#EA580C] hover:text-[#C2410C] p-0.5 rounded hover:bg-orange-50 transition-colors"
                              >
                                <Phone className="w-3 h-3" />
                              </a>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* DATE JOINED */}
                        <td className="py-3 px-3 whitespace-nowrap text-slate-600 text-[11.5px]">
                          {row.dateJoinedFormatted}
                        </td>

                        {/* RESPONSE + ADD RESPONSE BUTTON */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1.5">
                            <div className="inline-flex items-center gap-1 flex-wrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                                  badge === 'Positive'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : badge === 'Negative'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : badge === 'No answer' ||
                                      badge === 'Not reachable' ||
                                      badge === 'No response'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {badge}
                              </span>

                              {badge === 'Positive' && dealBadge && (
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    dealBadge === 'Hot Lead'
                                      ? 'bg-rose-600 text-white'
                                      : dealBadge === 'Avg'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-slate-200 text-slate-800'
                                  }`}
                                >
                                  {dealBadge}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => openAddResponseModal(row)}
                              className="px-2.5 py-0.5 rounded-md border border-slate-300 bg-white hover:bg-[#FFEDD5] hover:border-[#EA580C]/50 text-slate-800 font-semibold text-[11px] transition-colors cursor-pointer"
                            >
                              Add response
                            </button>
                          </div>
                        </td>

                        {/* PROFILE SETUP */}
                        <td className="py-3 px-3 text-center">
                          {row.profileSetup ? (
                            <span
                              className="inline-flex items-center justify-center text-emerald-600 font-bold"
                              title="Profile setup complete"
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center text-rose-500 font-bold"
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
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg overflow-hidden border border-slate-200 hover:border-[#EA580C] transition-colors cursor-pointer bg-slate-50"
                              title="View shop photo"
                            >
                              <img
                                src={row.photoUrl}
                                alt={row.shopName}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">No photo</span>
                          )}
                        </td>

                        {/* ORDERS */}
                        <td className="py-3 px-3 text-center font-bold text-slate-900 tabular-nums">
                          {row.ordersCount}
                        </td>

                        {/* CUSTOMERS */}
                        <td className="py-3 px-3 text-center font-bold text-slate-900 tabular-nums">
                          {row.customersCount}
                        </td>

                        {/* ACTIVE */}
                        <td className="py-3 px-3 text-center">
                          {row.isActive ? (
                            <span className="inline-flex items-center justify-center text-emerald-600">
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center text-rose-500">
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          )}
                        </td>

                        {/* PREMIUM */}
                        <td className="py-3 px-3 text-center">
                          {row.isPremium ? (
                            <span className="inline-flex items-center justify-center text-emerald-600">
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center text-rose-500">
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          )}
                        </td>

                        {/* DELETED */}
                        <td className="py-3 px-3 text-center">
                          {row.isDeleted ? (
                            <span className="inline-flex items-center justify-center text-emerald-600">
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center text-rose-500">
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
          <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-600 flex-wrap gap-2">
            <div>
              Showing{' '}
              <strong className="text-slate-900 tabular-nums">
                {visibleRosterRows.length === 0 ? 0 : (safeRosterPage - 1) * ROWS_PER_PAGE + 1}–
                {Math.min(safeRosterPage * ROWS_PER_PAGE, visibleRosterRows.length)}
              </strong>{' '}
              of <strong className="text-slate-900 tabular-nums">{visibleRosterRows.length}</strong>{' '}
              shops
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeRosterPage <= 1}
                onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer font-semibold"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <span className="text-xs font-semibold text-slate-700">
                Page {safeRosterPage} of {totalRosterPages}
              </span>
              <button
                type="button"
                disabled={safeRosterPage >= totalRosterPages}
                onClick={() => setRosterPage((p) => Math.min(totalRosterPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer font-semibold"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE ADD RESPONSE MODAL (IronDrobe Parity) */}
      {activeResponseRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
          onClick={requestCloseAddResponse}
        >
          <div
            className="bg-[#F8F3F0] rounded-2xl w-[94vw] max-w-[600px] h-[600px] max-h-[90vh] shadow-2xl border border-[#EA580C]/30 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-[#EA580C] px-5 py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 flex-wrap text-white">
                <h3 className="text-sm sm:text-base font-bold tracking-tight m-0">
                  Add response
                </h3>
                <div className="flex items-center gap-2 text-white/95 text-[11px] font-semibold flex-wrap">
                  <span className="opacity-60">•</span>
                  <span>{(activeResponseRow.shopName || activeResponseRow.ownerName || activeResponseRow.customerCode).toUpperCase()}</span>
                  <span className="opacity-60">•</span>
                  {activeResponseRow.phone ? (
                    <a
                      href={`tel:${activeResponseRow.phone}`}
                      title={`Click to dial ${activeResponseRow.phone}`}
                      className="underline hover:text-white inline-flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{activeResponseRow.phone}</span>
                    </a>
                  ) : (
                    <span>No phone</span>
                  )}
                  {activeResponseRow.phone && (
                    <a
                      href={`https://wa.me/91${activeResponseRow.phone.replace(/\D/g, '').slice(-10)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center text-white/90 hover:text-white"
                      title="Chat on WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-current" />
                    </a>
                  )}
                  <span className="opacity-60">•</span>
                  <span className="text-[10.5px] opacity-90">{activeResponseRow.customerCode}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={requestCloseAddResponse}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Square-Proportioned Stacked Preview + Form */}
            <div className="p-4 flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 bg-[#F8F3F0] text-xs">
              {/* Top Section: Previous Call Preview */}
              <div className="w-full shrink-0 flex flex-col">
                <label className="text-[11px] font-bold text-black uppercase tracking-wider mb-1 block">
                  Preview ({activeResponseRow.responses.length})
                </label>
                <div className="bg-white/90 rounded-xl border border-[#EA580C]/20 p-2.5 max-h-[120px] overflow-y-auto flex flex-col gap-2">
                  {activeResponseRow.responses.length === 0 ? (
                    <p className="text-xs text-black/50 text-center my-auto py-8">
                      No previous responses yet.
                    </p>
                  ) : (
                    activeResponseRow.responses.map((cr) => {
                      const cat = normalizeResponseCategory(cr) || cr.outcome;
                      const tier = formatDealTierBadge(extractDealTier(cr));
                      return (
                        <div
                          key={cr.id}
                          className="p-2.5 rounded-lg border border-[#EA580C]/15 bg-[#F8F3F0] text-xs space-y-1 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <div className="flex items-center gap-1 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider ${
                                  cat === 'Positive'
                                    ? 'bg-[#EA580C] text-white'
                                    : cat === 'No Response'
                                    ? 'bg-slate-200 text-slate-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {cat}
                              </span>
                              {tier && (
                                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-rose-600 text-white">
                                  {tier}
                                </span>
                              )}
                            </div>
                            <span className="text-[9.5px] text-black/60">
                              {formatLocalDisplayDateTime(cr.created_at)}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-black/85 leading-snug line-clamp-2 italic m-0">
                            {cr.customer_feedback
                              ? `"${cr.customer_feedback}"`
                              : cr.notes?.replace(/\[.*?\]/g, '').trim() || '—'}
                          </p>
                          <div className="text-[9.5px] text-black/60 flex items-center justify-between pt-1 border-t border-black/5">
                            <span>
                              Call {cr.response_type} • {cr.employee_name || 'Support'}
                            </span>
                            {cr.timer_duration && (
                              <span className="text-[#EA580C] font-semibold">
                                ⏱ {cr.timer_duration}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Conditional Form */}
              <form
                id="ct-add-response-form"
                onSubmit={handleSaveInlineResponse}
                className="flex-1 min-w-0 space-y-2.5"
              >
                {/* Row 1: CALL STATUS + RESPONSE / POSITIVE LEVEL + LIVE TIMER */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-5 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider flex items-center gap-1">
                      <span>Call Status</span>
                      <span className="text-[#EA580C] font-black">*</span>
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(['Answered', 'No Answer', 'Not Reachable'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => handleSelectCallStatus(status)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                            callStatus === status
                              ? 'bg-[#EA580C] text-white border border-[#EA580C] shadow-xs'
                              : 'bg-white text-black border border-[#EA580C]/30 hover:border-[#EA580C]'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>

                  {callStatus === 'Answered' ? (
                    <div className="md:col-span-5 space-y-1">
                      <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                        Response
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(['Positive', 'Negative'] as const).map((sent) => (
                          <button
                            key={sent}
                            type="button"
                            onClick={() => {
                              setResponseSentiment(sent);
                              setIsDirty(true);
                              if (sent !== 'Positive') setDealTier('');
                              setResponseFormError('');
                            }}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                              responseSentiment === sent
                                ? sent === 'Negative'
                                  ? 'bg-rose-600 text-white border border-rose-600'
                                  : 'bg-[#EA580C] text-white border border-[#EA580C]'
                                : 'bg-white text-black border border-[#EA580C]/30 hover:border-[#EA580C]'
                            }`}
                          >
                            {sent}
                          </button>
                        ))}
                      </div>
                      {!responseSentiment && (
                        <p className="text-[10px] text-slate-500 m-0 pt-0.5">
                          Select Positive or Negative.
                        </p>
                      )}

                      {responseSentiment === 'Positive' && (
                        <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold uppercase text-[#EA580C]">
                            Positive Level *:
                          </span>
                          {(
                            [
                              { value: 'Hot Deal', label: 'Hot Deal' },
                              { value: 'Average', label: 'Avg' },
                              { value: 'Okay', label: 'Ok' },
                            ] as const
                          ).map((tier) => (
                            <button
                              key={tier.value}
                              type="button"
                              onClick={() => {
                                setDealTier(tier.value);
                                setIsDirty(true);
                                setResponseFormError('');
                              }}
                              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer ${
                                dealTier === tier.value
                                  ? tier.value === 'Hot Deal'
                                    ? 'bg-rose-600 text-white'
                                    : tier.value === 'Average'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-800 text-white'
                                  : 'bg-white text-slate-700 border border-slate-300 hover:border-[#EA580C]'
                              }`}
                            >
                              {tier.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="md:col-span-5 space-y-1">
                      <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                        Response Category
                      </label>
                      <div className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold bg-slate-700 text-white">
                        No Response ({callStatus})
                      </div>
                    </div>
                  )}

                  {/* Auto-running Response Timer */}
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      Response Timer
                    </label>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#EA580C]/30 bg-white text-xs font-bold tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>
                        {String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:
                        {String(timerSeconds % 60).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Answered-Only Rich Context Fields */}
                {callStatus === 'Answered' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      {/* Source */}
                      <div className="md:col-span-5 space-y-1">
                        <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                          How did you hear about Counter365?
                        </label>
                        <select
                          value={leadSource}
                          onChange={(e) => {
                            setLeadSource(e.target.value);
                            setIsDirty(true);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C] cursor-pointer"
                        >
                          <option value="">Select source</option>
                          {SOURCE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Demo Status */}
                      <div className="md:col-span-7 space-y-1">
                        <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                          Demo Status
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {(['WhatsApp Demo', 'Call Demo', 'No Demo'] as const).map((dm) => (
                            <button
                              key={dm}
                              type="button"
                              onClick={() => {
                                setDemoStatus(dm);
                                setIsDirty(true);
                              }}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                                demoStatus === dm
                                  ? 'bg-[#EA580C] text-white'
                                  : 'bg-white text-black border border-[#EA580C]/30 hover:border-[#EA580C]'
                              }`}
                            >
                              {dm}
                            </button>
                          ))}
                        </div>

                        {demoStatus === 'WhatsApp Demo' && (
                          <div className="grid grid-cols-3 gap-2 pt-1.5">
                            <input
                              type="date"
                              value={whatsappDemoDate}
                              onChange={(e) => {
                                setWhatsappDemoDate(e.target.value);
                                setIsDirty(true);
                              }}
                              className="px-2 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                            />
                            <select
                              value={whatsappDemoHour}
                              onChange={(e) => {
                                setWhatsappDemoHour(e.target.value);
                                setIsDirty(true);
                              }}
                              className="px-2 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                            >
                              {[
                                '09 AM',
                                '10 AM',
                                '11 AM',
                                '12 PM',
                                '01 PM',
                                '02 PM',
                                '03 PM',
                                '04 PM',
                                '05 PM',
                                '06 PM',
                                '07 PM',
                                '08 PM',
                                '09 PM',
                              ].map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                            <select
                              value={whatsappDemoMin}
                              onChange={(e) => {
                                setWhatsappDemoMin(e.target.value);
                                setIsDirty(true);
                              }}
                              className="px-2 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                            >
                              {['00', '15', '30', '45'].map((m) => (
                                <option key={m} value={m}>
                                  :{m}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Counter365 Business Type + Why using Counter365 */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      <div className="md:col-span-5 space-y-1">
                        <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                          Business / Shop Type
                        </label>
                        <select
                          value={businessType}
                          onChange={(e) => {
                            setBusinessType(e.target.value);
                            setIsDirty(true);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C] cursor-pointer"
                        >
                          <option value="">Select shop category...</option>
                          {BUSINESS_TYPES.map((bt) => (
                            <option key={bt} value={bt}>
                              {bt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-7 space-y-1">
                        <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                          Why is the customer using Counter365?
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Fast POS billing, thermal receipt, daily sales tracking..."
                          value={customerReason}
                          onChange={(e) => {
                            setCustomerReason(e.target.value);
                            setIsDirty(true);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Customer Feedback (Answered) + Notes (Always visible) */}
                <div className={`grid grid-cols-1 ${callStatus === 'Answered' ? 'md:grid-cols-2' : ''} gap-3`}>
                  {callStatus === 'Answered' && (
                    <div className="space-y-1">
                      <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                        Customer Feedback
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Short quote or merchant reaction..."
                        value={customerFeedback}
                        onChange={(e) => {
                          setCustomerFeedback(e.target.value);
                          setIsDirty(true);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C] resize-none"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      Notes
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Internal call summary / next action..."
                      value={responseNotes}
                      onChange={(e) => {
                        setResponseNotes(e.target.value);
                        setIsDirty(true);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C] resize-none"
                    />
                  </div>
                </div>

                {/* Response Date, Locked Reported By, Schedule Follow-up */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      Response Date
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={responseDate}
                      onChange={(e) => {
                        setResponseDate(e.target.value);
                        setIsDirty(true);
                      }}
                      className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-[#EA580C]/30 bg-white text-black font-medium focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      Reported By
                    </label>
                    <select
                      disabled
                      value={loggedInEmployeeName}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-amber-50/70 text-black font-semibold cursor-not-allowed opacity-90"
                    >
                      <option value={loggedInEmployeeName}>{loggedInEmployeeName}</option>
                    </select>
                  </div>

                  <div className="md:col-span-6 rounded-xl border border-[#EA580C]/20 bg-white/85 px-3 py-2 space-y-1.5">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={scheduleFollowUp}
                        onChange={(e) => {
                          setScheduleFollowUp(e.target.checked);
                          setIsDirty(true);
                        }}
                        className="w-3.5 h-3.5 rounded accent-[#EA580C] cursor-pointer"
                      />
                      <span className="text-[11px] font-bold text-black">
                        Schedule follow-up
                      </span>
                    </label>

                    {scheduleFollowUp && (
                      <div className="grid grid-cols-12 gap-1.5">
                        <input
                          type="date"
                          required
                          value={followUpDate}
                          onChange={(e) => {
                            setFollowUpDate(e.target.value);
                            setIsDirty(true);
                          }}
                          className="col-span-4 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        />
                        <select
                          value={followUpHour}
                          onChange={(e) => {
                            setFollowUpHour(e.target.value);
                            setIsDirty(true);
                          }}
                          className="col-span-3 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="">Hour</option>
                          {[
                            '09 AM',
                            '10 AM',
                            '11 AM',
                            '12 PM',
                            '01 PM',
                            '02 PM',
                            '03 PM',
                            '04 PM',
                            '05 PM',
                            '06 PM',
                            '07 PM',
                            '08 PM',
                            '09 PM',
                          ].map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <select
                          value={followUpMin}
                          onChange={(e) => {
                            setFollowUpMin(e.target.value);
                            setIsDirty(true);
                          }}
                          className="col-span-2 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="">Min</option>
                          {['00', '15', '30', '45'].map((m) => (
                            <option key={m} value={m}>
                              :{m}
                            </option>
                          ))}
                        </select>
                        <select
                          value={followUpPriority}
                          onChange={(e) => {
                            setFollowUpPriority(e.target.value);
                            setIsDirty(true);
                          }}
                          className="col-span-3 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="High">High</option>
                          <option value="Medium">Medium</option>
                          <option value="Low">Low</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {responseFormError && (
                  <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {responseFormError}
                  </div>
                )}
              </form>
            </div>

            {/* Footer Actions (Includes Conditional Incomplete Registration Button) */}
            <div className="px-5 py-2.5 bg-white border-t border-[#EA580C]/20 flex items-center justify-between gap-2.5 shrink-0 flex-wrap">
              <div className="flex items-center gap-2">
                {!activeResponseRow.profileSetup && (
                  <button
                    type="button"
                    disabled={isSavingResponse}
                    onClick={() => persistModalResponse(true)}
                    className="px-3.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
                  >
                    Incomplete Registration
                  </button>
                )}
                <span className="text-[11px] text-black/60 font-medium hidden sm:inline">
                  Recording as <strong className="text-black">{loggedInEmployeeName}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={requestCloseAddResponse}
                  className="px-5 py-1.5 rounded-lg text-xs font-semibold text-black/75 bg-[#F8F3F0] border border-[#EA580C]/30 hover:bg-[#EA580C]/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="ct-add-response-form"
                  disabled={isSavingResponse}
                  className="px-6 py-1.5 rounded-lg text-xs font-bold text-white bg-[#EA580C] hover:bg-[#C2410C] shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSavingResponse ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNSAVED CHANGES GUARD MODAL */}
      {showUnsavedPrompt && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowUnsavedPrompt(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900 m-0">Unsaved Changes</h4>
                <p className="text-xs text-slate-600 mt-1 m-0">
                  You have unsaved changes in this call response form. Would you like to save them before closing?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUnsavedPrompt(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnsavedPrompt(false);
                  setIsDirty(false);
                  setActiveResponseRow(null);
                }}
                className="px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
              >
                Discard Changes
              </button>
              <button
                type="button"
                disabled={isSavingResponse}
                onClick={() => persistModalResponse(false)}
                className="px-4 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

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
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#181311] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold">
                <ImageIcon className="w-4 h-4 text-[#EA580C]" />
                <span>{previewPhoto.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F8F3F0] flex items-center justify-center">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.name}
                className="max-h-[65vh] w-auto rounded-xl object-contain shadow-md"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
