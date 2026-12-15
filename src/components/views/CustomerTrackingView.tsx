'use client';

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Phone,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  Calendar,
  User,
  Clock,
  Check,
  X,
  MessageCircle,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Image as ImageIcon,
  ArrowDownUp,
} from 'lucide-react';
import {
  AccountDeletion,
  Bill,
  Customer,
  Payment,
  Profile,
  Shop,
  ShopMember,
} from '../../types/database';
import { fetchCrmUserAccounts, CrmUserAccount } from '../../services/crmUserService';
import {
  AdminResponse,
  extractDealTier,
  extractWhatsappDemoSchedule,
  fetchAllResponses,
  normalizeResponseCategory,
} from '../../services/responseService';
import {
  buildCustomerTrackingRoster,
  computeCustomerTrackingSummary,
  CustomerTrackingRow,
  doesDateKeyMatchCallsWindow,
  fetchCustomerTrackingSnapshot,
  getLocalDateKey,
  submitCustomerTrackingResponse,
} from '../../services/customerTrackingService';
import { getShopSubscriptionState } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { useAuth } from '../../context/AuthContext';

interface CustomerTrackingViewProps {
  customers?: Customer[];
  shops?: Shop[];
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
  demo: string;
  whatsappDemoSchedule?: string;
  source: string;
  duration: string;
  durationSeconds: number;
  feedback: string;
  notes: string;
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
}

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
  bills = [],
  customers = [],
  profiles = [],
  shopMembers = [],
  subscriptions = [],
  payments = [],
  deletions = [],
  testAccountIds = new Set<string>(),
  loading: externalLoading = false,
  onOpenShopDrawer,
  onSelectSalon,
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

  // Roster View Filters (matching reference screenshot)
  const [activeTab, setActiveTab] = useState<RosterTabKey>('all');
  const [callsWindow, setCallsWindow] = useState<string>('all'); // 'all' | 'today' | 'YYYY-MM' | 'custom'
  const [customFromDate, setCustomFromDate] = useState<string>('');
  const [customToDate, setCustomToDate] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [premiumFilter, setPremiumFilter] = useState<'all' | 'premium' | 'free'>('all');
  const [profileSetupFilter, setProfileSetupFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [deletedFilter, setDeletedFilter] = useState<'not_deleted' | 'all' | 'deleted'>('not_deleted');
  const [ordersFilter, setOrdersFilter] = useState<'all' | 'has_orders' | 'zero_orders'>('all');
  const [customersFilter, setCustomersFilter] = useState<'all' | 'has_customers' | 'zero_customers'>('all');
  const [dateJoinedSort, setDateJoinedSort] = useState<'desc' | 'asc'>('desc');

  // Daily Call Report subview filters
  const [reportDateFilter, setReportDateFilter] = useState<string>('');
  const [reportEmployeeFilter, setReportEmployeeFilter] = useState<string>('all');

  // Photo Lightbox Modal
  const [previewPhoto, setPreviewPhoto] = useState<{ name: string; url: string } | null>(null);

  // Inline Add Response Modal State
  const [activeResponseRow, setActiveResponseRow] = useState<CustomerTrackingRow | null>(null);
  const [callStatus, setCallStatus] = useState<'Answered' | 'No Answer' | 'Not Reachable'>('Answered');
  const [responseSentiment, setResponseSentiment] = useState<'Positive' | 'Negative' | 'No Response'>('Positive');
  const [dealTier, setDealTier] = useState<'Hot Deal' | 'Average' | 'Okay' | ''>('');
  const [responseFormError, setResponseFormError] = useState<string>('');
  const [leadSource, setLeadSource] = useState<string>('');
  const [demoStatus, setDemoStatus] = useState<'No Demo' | 'Call Demo' | 'WhatsApp Demo'>('No Demo');
  const [whatsappDemoDate, setWhatsappDemoDate] = useState<string>(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return t.toISOString().slice(0, 10);
  });
  const [whatsappDemoHour, setWhatsappDemoHour] = useState<string>('10 AM');
  const [whatsappDemoMin, setWhatsappDemoMin] = useState<string>('00');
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
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [isSavingResponse, setIsSavingResponse] = useState<boolean>(false);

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

  const handleSelectShop = (shop: Shop) => {
    if (onSelectSalon) onSelectSalon(shop);
    else if (onOpenShopDrawer) onOpenShopDrawer(shop);
  };

  // Timer tick when modal open
  useEffect(() => {
    if (!activeResponseRow || !isTimerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [activeResponseRow, isTimerRunning]);

  const openAddResponseModal = (row: CustomerTrackingRow) => {
    const now = new Date();
    setActiveResponseRow(row);
    setCallStatus('Answered');
    setResponseSentiment('Positive');
    setDealTier('');
    setResponseFormError('');
    setLeadSource('');
    setDemoStatus('No Demo');
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    setWhatsappDemoDate(tomorrow.toISOString().slice(0, 10));
    setWhatsappDemoHour('10 AM');
    setWhatsappDemoMin('00');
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
    setIsTimerRunning(true);
  };

  const handleSelectCallStatus = (status: 'Answered' | 'No Answer' | 'Not Reachable') => {
    setCallStatus(status);
    setResponseFormError('');
    if (status === 'Answered') {
      if (responseSentiment === 'No Response') {
        setResponseSentiment('Positive');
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

      // Merge responses cleanly (client cache + backend snapshot + Supabase)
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

  // Build unified live roster: prefers freshly fetched props when available, merged with latest responses & backend deletions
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
      // Overlay latest client responses onto serverRoster
      const byShop = new Map<string, AdminResponse[]>();
      responses.forEach((r) => {
        if (!r?.shop_id) return;
        if (!byShop.has(r.shop_id)) byShop.set(r.shop_id, []);
        byShop.get(r.shop_id)!.push(r);
      });
      return serverRoster.map((row) => {
        const latestList = byShop.get(row.shopId);
        if (!latestList || latestList.length === 0) return row;
        return buildCustomerTrackingRoster({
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
        })[0] || row;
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

  // Month quick pills for "Calls made:" row (current month + last 3 months)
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

  // Helper: latest call response for a row inside the active "Calls made:" window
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
      const latestInWindow = inWindowResponses[0] || null;
      const categoryInWindow = normalizeResponseCategory(latestInWindow);
      let statusBadgeInWindow = row.responseStatusBadge;
      if (inWindowResponses.length === 0) {
        statusBadgeInWindow = row.responses.length === 0 ? 'Yet to call' : 'Yet to call';
      } else {
        const callType = (latestInWindow?.response_type || '').toLowerCase();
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

  // Apply non-tab attribute filters first so tab pill counts stay intuitive with Deleted / Geography filters
  const attributeFilteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roster.filter((row) => {
      if (deletedFilter === 'not_deleted' && row.isDeleted) return false;
      if (deletedFilter === 'deleted' && !row.isDeleted) return false;

      if (stateFilter !== 'all' && row.state !== stateFilter) return false;
      if (cityFilter !== 'all' && row.city !== cityFilter) return false;

      if (activeFilter === 'active' && !row.isActive) return false;
      if (activeFilter === 'inactive' && row.isActive) return false;

      if (premiumFilter === 'premium' && !row.isPremium) return false;
      if (premiumFilter === 'free' && row.isPremium) return false;

      if (profileSetupFilter === 'complete' && !row.profileSetup) return false;
      if (profileSetupFilter === 'incomplete' && row.profileSetup) return false;

      if (ordersFilter === 'has_orders' && row.ordersCount <= 0) return false;
      if (ordersFilter === 'zero_orders' && row.ordersCount > 0) return false;

      if (customersFilter === 'has_customers' && row.customersCount <= 0) return false;
      if (customersFilter === 'zero_customers' && row.customersCount > 0) return false;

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

  // Counts for Status Filter Pills
  const tabCounts = useMemo(() => {
    let all = 0;
    let followups = 0;
    let responded = 0;
    let noResponse = 0;
    let yetToCall = 0;
    let positive = 0;
    let negative = 0;

    attributeFilteredRoster.forEach((row) => {
      const wm = getRowWindowMetrics(row);
      const hasCallsInWindow =
        callsWindow === 'all' ? row.responses.length > 0 : wm.inWindowResponses.length > 0;

      if (callsWindow === 'all' || hasCallsInWindow) {
        all += 1;
      }
      if (row.responses.length === 0) {
        yetToCall += 1;
      }
      if (hasCallsInWindow) {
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
  }, [attributeFilteredRoster, callsWindow, getRowWindowMetrics]);

  // Final filtered & sorted rows displayed in the 13-column table
  const visibleRosterRows = useMemo(() => {
    const filtered = attributeFilteredRoster.filter((row) => {
      const wm = getRowWindowMetrics(row);
      const hasCallsInWindow =
        callsWindow === 'all' ? row.responses.length > 0 : wm.inWindowResponses.length > 0;

      if (activeTab === 'all') {
        return callsWindow === 'all' ? true : hasCallsInWindow;
      }
      if (activeTab === 'followups') return hasCallsInWindow && wm.hasFollowUpInWindow;
      if (activeTab === 'responded') return hasCallsInWindow;
      if (activeTab === 'no_response')
        return hasCallsInWindow && wm.categoryInWindow === 'No Response';
      if (activeTab === 'yet_to_call') return row.responses.length === 0;
      if (activeTab === 'positive') return hasCallsInWindow && wm.categoryInWindow === 'Positive';
      if (activeTab === 'negative') return hasCallsInWindow && wm.categoryInWindow === 'Negative';
      return true;
    });

    const sorted = [...filtered].sort((a, b) =>
      dateJoinedSort === 'desc'
        ? b.dateJoinedTimestamp - a.dateJoinedTimestamp
        : a.dateJoinedTimestamp - b.dateJoinedTimestamp
    );

    return sorted;
  }, [attributeFilteredRoster, activeTab, callsWindow, dateJoinedSort, getRowWindowMetrics]);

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

  // --- DAILY CALL REPORT DATA (Employee Performance + Call Logs) ---
  const shopMap = useMemo(() => {
    const map = new Map<string, Shop>();
    shops.forEach((s) => map.set(s.id, s));
    return map;
  }, [shops]);

  const callLogs = useMemo<CallLog[]>(() => {
    return responses.map((row) => {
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

      return {
        id: row.id,
        shopId: row.shop_id,
        dateStr,
        dateDisplay,
        timeDisplay,
        employee: employeeName,
        employeeEmail,
        customer: shop?.name || row.shop_name || 'Shop',
        phone: (shop?.phone || '').replace(/\D/g, '').slice(-10),
        callStatus: row.response_type || 'Answered',
        response: normalizeResponseCategory(row) || '—',
        dealTier: extractDealTier(row) || undefined,
        demo: row.demo_status || (demoMatch ? demoMatch[1].trim() : '—'),
        whatsappDemoSchedule: extractWhatsappDemoSchedule(row) || undefined,
        source: row.lead_source || (srcMatch ? srcMatch[1].trim() : '—'),
        duration,
        durationSeconds: parseDurationToSeconds(duration),
        feedback: row.customer_feedback || (fbMatch ? fbMatch[1].trim() : '—'),
        notes: notesMatch ? notesMatch[1].trim() : notesStr || '—',
        rawDate,
      };
    });
  }, [responses, shopMap, crmUsers]);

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

  const filteredCalls = useMemo(() => {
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

    filteredCalls.forEach((c) => {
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
      totalCalls: filteredCalls.length,
      positive,
      negative,
      noResponse,
      answered,
      noAnswer,
      notReachable,
      totalDuration: formatDurationSeconds(totalDurationSeconds),
    };
  }, [filteredCalls]);

  const employeePerformance = useMemo<EmployeeStat[]>(() => {
    const map = new Map<string, EmployeeStat>();
    filteredCalls.forEach((c) => {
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
    });
    return list.sort((a, b) => b.totalCalls - a.totalCalls);
  }, [filteredCalls]);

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
    };
  }, [employeePerformance]);

  // Save inline Add Response Modal
  const handleSaveInlineResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeResponseRow) return;

    const activeOutcome: 'Positive' | 'Negative' | 'No Response' =
      callStatus !== 'Answered' ? 'No Response' : responseSentiment;

    if (activeOutcome === 'Positive' && !dealTier) {
      setResponseFormError('Please select Hot Deal, Average, or Okay for Positive responses.');
      return;
    }

    const isWhatsappDemo = demoStatus === 'WhatsApp Demo';
    if (isWhatsappDemo && !whatsappDemoDate) {
      setResponseFormError('Please select a WhatsApp demo follow-up date.');
      return;
    }

    setResponseFormError('');
    setIsSavingResponse(true);
    setIsTimerRunning(false);

    try {
      const durationStr =
        timerSeconds > 0
          ? `${String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:${String(
              timerSeconds % 60
            ).padStart(2, '0')}`
          : '';

      const notesParts: string[] = [];
      if (callStatus === 'Answered') {
        notesParts.push(`[${activeOutcome}]`);
        if (activeOutcome === 'Positive' && dealTier) {
          notesParts.push(`[Deal: ${dealTier}]`);
        }
      } else {
        notesParts.push(`[No Response - ${callStatus}]`);
      }

      if (demoStatus && demoStatus !== 'No Demo') {
        notesParts.push(`Demo: ${demoStatus}`);
        if (isWhatsappDemo && whatsappDemoDate) {
          notesParts.push(
            `WA Demo Follow-up: ${whatsappDemoDate} ${whatsappDemoHour}:${whatsappDemoMin}`
          );
        }
      }
      if (leadSource) notesParts.push(`Source: ${leadSource}`);
      if (customerFeedback.trim()) notesParts.push(`Feedback: "${customerFeedback.trim()}"`);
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
        response_type: callStatus,
        outcome: activeOutcome,
        sentiment: activeOutcome,
        deal_tier: activeOutcome === 'Positive' ? dealTier : undefined,
        notes: notesParts.join(' | '),
        customer_feedback: customerFeedback.trim() || undefined,
        lead_source: leadSource || undefined,
        demo_status: demoStatus || undefined,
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
        `Saved ${activeOutcome} response for ${activeResponseRow.shopName} (${loggedInEmployeeName})`
      );
      setActiveResponseRow(null);
      setRefreshKey((k) => k + 1);
      onRefresh?.();
    } finally {
      setIsSavingResponse(false);
    }
  };

  // Export CSV (roster or call report depending on active tab)
  const handleExportCSV = () => {
    if (activeTab === 'daily_report') {
      const headers = [
        'DATE',
        'TIME',
        'EMPLOYEE',
        'EMPLOYEE_EMAIL',
        'CUSTOMER',
        'PHONE',
        'CALL_STATUS',
        'RESPONSE',
        'DEMO',
        'SOURCE',
        'DURATION',
        'FEEDBACK',
        'NOTES',
      ];
      const rows = filteredCalls.map((c) => [
        `"${c.dateDisplay}"`,
        `"${c.timeDisplay}"`,
        `"${c.employee.replace(/"/g, '""')}"`,
        `"${c.employeeEmail.replace(/"/g, '""')}"`,
        `"${c.customer.replace(/"/g, '""')}"`,
        `"${c.phone}"`,
        `"${c.callStatus}"`,
        `"${c.response}"`,
        `"${c.demo}"`,
        `"${c.source.replace(/"/g, '""')}"`,
        `"${c.duration}"`,
        `"${c.feedback.replace(/"/g, '""')}"`,
        `"${c.notes.replace(/"/g, '""')}"`,
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daily_call_report_${reportDateFilter || 'all'}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onShowToast?.('Exported Daily Call Report to CSV');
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
      'DEAL TIER',
      'PROFILE SETUP',
      'ORDERS',
      'CUSTOMERS',
      'ACTIVE',
      'PREMIUM',
      'DELETED',
    ];
    const rows = visibleRosterRows.map((row, idx) => [
      idx + 1,
      `"${row.customerCode}"`,
      `"${row.shopName.replace(/"/g, '""')}"`,
      `"${row.ownerName.replace(/"/g, '""')}"`,
      `"${row.phone}"`,
      `"${row.state}"`,
      `"${row.city}"`,
      `"${row.dateJoinedFormatted}"`,
      `"${row.responseStatusBadge}"`,
      `"${row.dealTier || ''}"`,
      `"${row.profileSetup ? 'Yes' : 'No'}"`,
      row.ordersCount,
      row.customersCount,
      `"${row.isActive ? 'Yes' : 'No'}"`,
      `"${row.isPremium ? 'Yes' : 'No'}"`,
      `"${row.isDeleted ? 'Yes' : 'No'}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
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

      {/* 2. Top 9 KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('all');
            setDeletedFilter('not_deleted');
          }}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            TOTAL SHOPS
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.totalShops.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('followups')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            FOLLOWUPS
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.followups.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('all');
            setActiveFilter('active');
            setDeletedFilter('not_deleted');
          }}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            ACTIVE
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.active.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('all');
            setDeletedFilter('deleted');
          }}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            DELETED
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.deleted.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('responded')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            RESPONDED
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.responded.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('positive')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-emerald-400/50 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            POSITIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 font-mono">
            <span className="text-lg font-extrabold text-emerald-600">
              {summary.positive.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-600/90">
              ({summary.positivePct}%)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('negative')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-rose-400/50 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            NEGATIVE
          </span>
          <div className="flex items-baseline gap-1 mt-0.5 font-mono">
            <span className="text-lg font-extrabold text-rose-600">
              {summary.negative.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-rose-600/90">
              ({summary.negativePct}%)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('no_response')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            NO RESPONSE
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.noResponse.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('yet_to_call')}
          className="text-left bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-2xs hover:border-[#EA580C]/40 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
            YET TO CALL
          </span>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 font-mono">
            {summary.yetToCall.toLocaleString('en-IN')}
          </div>
        </button>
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
            <span className="text-[10px] font-mono font-bold text-slate-400">FROM</span>
            <input
              type="date"
              value={customFromDate}
              onChange={(e) => setCustomFromDate(e.target.value)}
              className="text-xs font-mono text-slate-800 bg-transparent focus:outline-none cursor-pointer"
            />
            <span className="text-slate-300">-</span>
            <span className="text-[10px] font-mono font-bold text-slate-400">TO</span>
            <input
              type="date"
              value={customToDate}
              onChange={(e) => setCustomToDate(e.target.value)}
              className="text-xs font-mono text-slate-800 bg-transparent focus:outline-none cursor-pointer"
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
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 block font-mono">
                  DATE
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={reportDateFilter}
                    onChange={(e) => setReportDateFilter(e.target.value)}
                    className="w-44 py-1.5 px-3 text-xs bg-white text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-[#EA580C] font-mono cursor-pointer"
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

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 block font-mono">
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

          {/* Daily Call Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              { label: 'TOTAL CALLS', val: callMetrics.totalCalls, accent: 'text-slate-900' },
              { label: 'POSITIVE', val: callMetrics.positive, accent: 'text-emerald-600' },
              { label: 'NEGATIVE', val: callMetrics.negative, accent: 'text-rose-600' },
              { label: 'NO RESPONSE', val: callMetrics.noResponse, accent: 'text-slate-700' },
              { label: 'ANSWERED', val: callMetrics.answered, accent: 'text-slate-900' },
              { label: 'NO ANSWER', val: callMetrics.noAnswer, accent: 'text-slate-900' },
              { label: 'NOT REACHABLE', val: callMetrics.notReachable, accent: 'text-slate-900' },
              { label: 'TOTAL DURATION', val: callMetrics.totalDuration, accent: 'text-[#EA580C]' },
            ].map((m) => (
              <div
                key={m.label}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block font-mono">
                  {m.label}
                </span>
                <div className={`text-lg font-extrabold mt-1 font-mono ${m.accent}`}>{m.val}</div>
              </div>
            ))}
          </div>

          {/* Employee Performance Table */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">Employee Performance</h2>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                    <tr>
                      <th className="px-4 py-2.5">EMPLOYEE</th>
                      <th className="px-4 py-2.5">EMAIL</th>
                      <th className="px-4 py-2.5 text-center">TOTAL CALLS</th>
                      <th className="px-4 py-2.5 text-center">POSITIVE</th>
                      <th className="px-4 py-2.5 text-center">NEGATIVE</th>
                      <th className="px-4 py-2.5 text-center">NO RESPONSE</th>
                      <th className="px-4 py-2.5 text-center">ANSWERED</th>
                      <th className="px-4 py-2.5 text-center">NO ANSWER</th>
                      <th className="px-4 py-2.5 text-center">NOT REACHABLE</th>
                      <th className="px-4 py-2.5 text-right">AVG DURATION</th>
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
                          <td className="px-4 py-2.5 text-slate-600 font-mono whitespace-nowrap">
                            {emp.email}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.totalCalls}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.positive}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.negative}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium text-slate-700">
                            {emp.noResponse}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.answered}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.noAnswer}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-medium">
                            {emp.notReachable}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-medium whitespace-nowrap">
                            {emp.avgDuration}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {employeePerformance.length > 0 && (
                    <tfoot className="bg-slate-50/80 border-t border-slate-200 font-bold text-slate-900 text-xs">
                      <tr>
                        <td className="px-4 py-2.5">TOTAL</td>
                        <td className="px-4 py-2.5 text-slate-400 font-mono">—</td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.totalCalls}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.positive}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.negative}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.noResponse}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.answered}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.noAnswer}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono">
                          {employeeTotals.notReachable}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                          {employeeTotals.avgDuration}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>

          {/* Call Details Table */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">Call Details</h2>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                    <tr>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">DATE</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">TIME</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">EMPLOYEE</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">SHOP / CONTACT</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">PHONE</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">CALL STATUS</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap text-center">RESPONSE</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">DEMO</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">SOURCE</th>
                      <th className="px-3.5 py-2.5 whitespace-nowrap">DURATION</th>
                      <th className="px-3.5 py-2.5">FEEDBACK</th>
                      <th className="px-3.5 py-2.5">NOTES</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCalls.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="px-4 py-8 text-center text-slate-400">
                          No call details logged yet.
                        </td>
                      </tr>
                    ) : (
                      filteredCalls.map((c) => {
                        const shop = c.shopId ? shopMap.get(c.shopId) : undefined;
                        return (
                          <tr key={c.id} className="hover:bg-[#F8F3F0]/40 transition-colors">
                            <td className="px-3.5 py-2.5 font-mono whitespace-nowrap text-slate-800">
                              {c.dateDisplay}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono whitespace-nowrap text-slate-600">
                              {c.timeDisplay}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap font-medium text-slate-900">
                              {c.employee}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              {shop ? (
                                <button
                                  type="button"
                                  onClick={() => handleSelectShop(shop)}
                                  className="text-left font-semibold text-slate-900 hover:text-[#EA580C] hover:underline cursor-pointer inline-flex items-center gap-1.5"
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
                            <td className="px-3.5 py-2.5 whitespace-nowrap font-mono">
                              {c.phone ? (
                                <span className="inline-flex items-center gap-1 text-slate-900 font-semibold">
                                  <Phone className="w-3 h-3 text-[#EA580C]" />
                                  <span>{c.phone}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-900 font-medium">
                              {c.callStatus}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-center">
                              {c.response === 'Positive' ? (
                                <div className="inline-flex flex-col items-center gap-0.5">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EA580C] text-white font-mono">
                                    Positive
                                  </span>
                                  {c.dealTier && (
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                        c.dealTier === 'Hot Deal'
                                          ? 'bg-rose-600 text-white'
                                          : c.dealTier === 'Average'
                                          ? 'bg-amber-100 text-amber-900'
                                          : 'bg-slate-200 text-slate-700'
                                      }`}
                                    >
                                      {c.dealTier}
                                    </span>
                                  )}
                                </div>
                              ) : c.response === 'Negative' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 font-mono">
                                  Negative
                                </span>
                              ) : c.response === 'No Response' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700 text-white font-mono">
                                  No Response
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">—</span>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                              <div>{c.demo}</div>
                              {c.whatsappDemoSchedule && (
                                <div className="text-[10px] font-mono text-emerald-700 font-semibold">
                                  {c.whatsappDemoSchedule}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                              {c.source}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap font-mono font-medium text-slate-800">
                              {c.duration}
                            </td>
                            <td
                              className="px-3.5 py-2.5 max-w-xs truncate text-slate-700"
                              title={c.feedback !== '—' ? c.feedback : undefined}
                            >
                              {c.feedback}
                            </td>
                            <td
                              className="px-3.5 py-2.5 max-w-xs truncate text-slate-600"
                              title={c.notes !== '—' ? c.notes : undefined}
                            >
                              {c.notes}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          {/* Inline Filter Bar matching screenshot */}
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

            {/* Active */}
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
              </select>
            </div>

            {/* Premium */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Premium</span>
              <select
                value={premiumFilter}
                onChange={(e) => setPremiumFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="premium">Premium</option>
                <option value="free">Free</option>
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
                <option value="deleted">Deleted only</option>
              </select>
            </div>

            {/* Orders */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Orders</span>
              <select
                value={ordersFilter}
                onChange={(e) => setOrdersFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="has_orders">Has orders</option>
                <option value="zero_orders">Zero orders</option>
              </select>
            </div>

            {/* Customers */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Customers</span>
              <select
                value={customersFilter}
                onChange={(e) => setCustomersFilter(e.target.value as any)}
                className="px-2 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#EA580C] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="has_customers">Has customers</option>
                <option value="zero_customers">Zero customers</option>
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
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3 text-center w-10">#</th>
                  <th className="py-3 px-3 whitespace-nowrap">CUSTOMER ID</th>
                  <th className="py-3 px-3 whitespace-nowrap">NAME</th>
                  <th className="py-3 px-3 whitespace-nowrap">PHONE</th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setDateJoinedSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))
                      }
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer uppercase font-bold"
                    >
                      <span>DATE JOINED {dateJoinedSort === 'desc' ? '↓' : '↑'}</span>
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">RESPONSE</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">PROFILE SETUP</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">PHOTO</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">ORDERS</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">CUSTOMERS</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">ACTIVE</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">PREMIUM</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">DELETED</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRosterRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-slate-400">
                      {isLoading && roster.length === 0
                        ? 'Loading customer tracking roster...'
                        : 'No shops match the selected filters.'}
                    </td>
                  </tr>
                ) : (
                  visibleRosterRows.map((row, idx) => {
                    const wm = getRowWindowMetrics(row);
                    const badge = wm.statusBadgeInWindow;
                    const deal = wm.dealTierInWindow;

                    return (
                      <tr
                        key={row.shopId}
                        className="hover:bg-[#F8F3F0]/40 transition-colors align-middle"
                      >
                        {/* # */}
                        <td className="py-3 px-3 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>

                        {/* CUSTOMER ID */}
                        <td className="py-3 px-3 font-mono text-[11.5px] font-semibold text-slate-800 whitespace-nowrap">
                          {row.customerCode}
                        </td>

                        {/* NAME + OWNER SUBLINE */}
                        <td className="py-3 px-3 min-w-[180px]">
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => handleSelectShop(row.shop)}
                              className="text-left font-bold text-[#EA580C] hover:text-[#C2410C] hover:underline cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <span>{row.shopName}</span>
                              <SubscriptionStatusIcon
                                state={row.subscriptionState}
                                size="xs"
                              />
                            </button>
                            <span className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[200px]">
                              {row.ownerName || '—'}
                            </span>
                          </div>
                        </td>

                        {/* PHONE */}
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-slate-800">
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

                              {badge === 'Positive' && deal && (
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    deal === 'Hot Deal'
                                      ? 'bg-rose-600 text-white'
                                      : deal === 'Average'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-slate-200 text-slate-800'
                                  }`}
                                >
                                  {deal === 'Okay' ? 'Ok' : deal}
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
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                          {row.ordersCount}
                        </td>

                        {/* CUSTOMERS */}
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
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

          {/* Footer Summary Strip */}
          <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
            <div>
              Showing <strong className="text-slate-900 font-mono">{visibleRosterRows.length}</strong>{' '}
              of <strong className="text-slate-900 font-mono">{roster.length}</strong> shops
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              Calls window: <span className="text-slate-700 font-semibold">{callsWindow}</span>
            </div>
          </div>
        </div>
      )}

      {/* INLINE ADD RESPONSE MODAL */}
      {activeResponseRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
          onClick={() => setActiveResponseRow(null)}
        >
          <div
            className="bg-[#F8F3F0] rounded-2xl max-w-6xl w-full max-h-[92vh] shadow-2xl border border-[#EA580C]/30 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-[#EA580C] px-5 py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 flex-wrap text-white">
                <h3 className="text-sm sm:text-base font-bold tracking-tight m-0">
                  Add response
                </h3>
                <div className="flex items-center gap-2 text-white/90 text-[11px] font-semibold flex-wrap">
                  <span className="opacity-60">•</span>
                  <span>{activeResponseRow.shopName.toUpperCase()}</span>
                  <span className="opacity-60">•</span>
                  <span>{activeResponseRow.phone || 'No phone'}</span>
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
                  <span className="font-mono text-[10.5px] opacity-90">
                    {activeResponseRow.customerCode}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveResponseRow(null)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Preview Left + Compact Form Right */}
            <div className="p-4 flex-1 min-h-0 overflow-y-auto flex flex-col lg:flex-row gap-4 bg-[#F8F3F0] text-xs">
              {/* Left Column: Previous Call Preview */}
              <div className="w-full lg:w-64 shrink-0 flex flex-col">
                <label className="text-[11px] font-bold text-black uppercase tracking-wider mb-1.5 block">
                  Preview ({activeResponseRow.responses.length})
                </label>
                <div className="flex-1 bg-white/90 rounded-xl border border-[#EA580C]/20 p-2.5 min-h-[160px] max-h-[380px] overflow-y-auto flex flex-col gap-2">
                  {activeResponseRow.responses.length === 0 ? (
                    <p className="text-xs text-black/50 text-center my-auto py-8">
                      No previous responses yet.
                    </p>
                  ) : (
                    activeResponseRow.responses.map((cr) => {
                      const cat = normalizeResponseCategory(cr) || cr.outcome;
                      return (
                        <div
                          key={cr.id}
                          className="p-2 rounded-lg border border-[#EA580C]/15 bg-[#F8F3F0] text-xs space-y-1 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-1">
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
                            <span className="text-[9.5px] text-black/60 font-mono">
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
                              {cr.response_type} • {cr.employee_name || 'Support'}
                            </span>
                            {cr.timer_duration && (
                              <span className="font-mono text-[#EA580C] font-semibold">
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

              {/* Right Column: Form */}
              <form
                id="ct-add-response-form"
                onSubmit={handleSaveInlineResponse}
                className="flex-1 min-w-0 space-y-2.5"
              >
                {/* Row 1: CALL STATUS + RESPONSE + TIMER */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-5 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider flex items-center gap-1">
                      <span>CALL STATUS</span>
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
                        RESPONSE
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(['Positive', 'Negative', 'No Response'] as const).map((sent) => (
                          <button
                            key={sent}
                            type="button"
                            onClick={() => {
                              setResponseSentiment(sent);
                              if (sent !== 'Positive') setDealTier('');
                              setResponseFormError('');
                            }}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                              responseSentiment === sent
                                ? sent === 'No Response'
                                  ? 'bg-slate-700 text-white border border-slate-700'
                                  : 'bg-[#EA580C] text-white border border-[#EA580C]'
                                : 'bg-white text-black border border-[#EA580C]/30 hover:border-[#EA580C]'
                            }`}
                          >
                            {sent}
                          </button>
                        ))}
                      </div>

                      {responseSentiment === 'Positive' && (
                        <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold uppercase text-[#EA580C]">
                            DEAL TIER *:
                          </span>
                          {(['Hot Deal', 'Average', 'Okay'] as const).map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              onClick={() => {
                                setDealTier(tier);
                                setResponseFormError('');
                              }}
                              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer ${
                                dealTier === tier
                                  ? tier === 'Hot Deal'
                                    ? 'bg-rose-600 text-white'
                                    : tier === 'Average'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-800 text-white'
                                  : 'bg-white text-slate-700 border border-slate-300 hover:border-[#EA580C]'
                              }`}
                            >
                              {tier}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="md:col-span-5 space-y-1">
                      <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                        RESPONSE CATEGORY
                      </label>
                      <div className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold bg-slate-700 text-white">
                        No Response (Auto)
                      </div>
                    </div>
                  )}

                  {/* Call Timer */}
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      TIMER
                    </label>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#EA580C]/30 bg-white font-mono text-xs font-bold">
                      <Clock className="w-3 h-3 text-[#EA580C]" />
                      <span>
                        {String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:
                        {String(timerSeconds % 60).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTimerRunning((r) => !r)}
                        className="text-slate-600 hover:text-[#EA580C] cursor-pointer"
                        title={isTimerRunning ? 'Pause' : 'Resume'}
                      >
                        {isTimerRunning ? (
                          <Pause className="w-3 h-3" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 2: DEMO STATUS + LEAD SOURCE */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-7 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      DEMO STATUS
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(['No Demo', 'Call Demo', 'WhatsApp Demo'] as const).map((dm) => (
                        <button
                          key={dm}
                          type="button"
                          onClick={() => setDemoStatus(dm)}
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
                          onChange={(e) => setWhatsappDemoDate(e.target.value)}
                          className="px-2 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white font-mono cursor-pointer"
                        />
                        <select
                          value={whatsappDemoHour}
                          onChange={(e) => setWhatsappDemoHour(e.target.value)}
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
                          ].map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <select
                          value={whatsappDemoMin}
                          onChange={(e) => setWhatsappDemoMin(e.target.value)}
                          className="px-2 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          {['00', '15', '30', '45'].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      LEAD SOURCE
                    </label>
                    <select
                      value={leadSource}
                      onChange={(e) => setLeadSource(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C] cursor-pointer"
                    >
                      <option value="">Select lead source...</option>
                      <option value="Organic Signup">Organic Signup</option>
                      <option value="Instagram Ads">Instagram Ads</option>
                      <option value="Facebook Ads">Facebook Ads</option>
                      <option value="Google Ads">Google Ads</option>
                      <option value="Referral">Referral</option>
                      <option value="Direct Call">Direct Call</option>
                    </select>
                  </div>
                </div>

                {/* Row 3: CUSTOMER FEEDBACK + ADMIN NOTES */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      CUSTOMER FEEDBACK
                    </label>
                    <input
                      type="text"
                      placeholder="Short quote or merchant reaction..."
                      value={customerFeedback}
                      onChange={(e) => setCustomerFeedback(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      ADMIN NOTES
                    </label>
                    <input
                      type="text"
                      placeholder="Internal call summary / next action..."
                      value={responseNotes}
                      onChange={(e) => setResponseNotes(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-white text-black focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>

                {/* Row 4: RESPONSE DATE + EMPLOYEE + FOLLOW-UP */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      RESPONSE DATE
                    </label>
                    <input
                      type="datetime-local"
                      value={responseDate}
                      onChange={(e) => setResponseDate(e.target.value)}
                      className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-[#EA580C]/30 bg-white text-black font-medium focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10.5px] font-bold text-black uppercase tracking-wider block">
                      EMPLOYEE (AUTO-LOGIN)
                    </label>
                    <div className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#EA580C]/30 bg-amber-50/70 text-black font-semibold flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                      <span className="truncate">{loggedInEmployeeName}</span>
                    </div>
                  </div>

                  <div className="md:col-span-6 rounded-xl border border-[#EA580C]/20 bg-white/85 px-3 py-2 space-y-1.5">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={scheduleFollowUp}
                        onChange={(e) => setScheduleFollowUp(e.target.checked)}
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
                          value={followUpDate}
                          onChange={(e) => setFollowUpDate(e.target.value)}
                          className="col-span-4 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        />
                        <select
                          value={followUpHour}
                          onChange={(e) => setFollowUpHour(e.target.value)}
                          className="col-span-3 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="">Hr</option>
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
                          ].map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <select
                          value={followUpMin}
                          onChange={(e) => setFollowUpMin(e.target.value)}
                          className="col-span-2 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="">Min</option>
                          {['00', '15', '30', '45'].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <select
                          value={followUpPriority}
                          onChange={(e) => setFollowUpPriority(e.target.value)}
                          className="col-span-3 px-1.5 py-1 text-[11px] rounded-md border border-[#EA580C]/30 bg-white cursor-pointer"
                        >
                          <option value="Low">Low</option>
                          <option value="Medium">Medium</option>
                          <option value="High">High</option>
                          <option value="Urgent">Urgent</option>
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

            {/* Footer Actions */}
            <div className="px-5 py-2.5 bg-white border-t border-[#EA580C]/20 flex items-center justify-between gap-2.5 shrink-0">
              <span className="text-[11px] text-black/60 font-medium hidden sm:inline">
                Recording as <strong className="text-black">{loggedInEmployeeName}</strong>
              </span>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setActiveResponseRow(null)}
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
