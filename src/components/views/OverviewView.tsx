'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Shop,
  Bill,
  BillItem,
  Subscription,
  Payment,
  Customer,
  Profile,
  ShopMember,
} from '../../types/database';
import {
  Search,
  Filter,
  Download,
  MapPin,
  RotateCcw,
  Check,
  ChevronDown,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Printer,
  Receipt,
  FileCheck,
  Sparkles,
  AlertCircle,
  Users,
  Globe,
  Compass,
  PhoneCall,
  Clock,
  FlaskConical,
  Flame,
  X,
  User,
  MoreVertical,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { formatINR } from '../../lib/adminData';
import {
  fetchAllResponses,
  AdminResponse,
  extractDealTier,
  extractWhatsappDemoSchedule,
  normalizeResponseCategory,
  resolveEffectiveCallResponse,
} from '../../services/responseService';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon, SubscriptionBadgeLegend } from '../common/SubscriptionStatusIcon';
import { isShopTestAccount, markShopAsTestAccount } from '../../services/testAccountsService';

interface OverviewViewProps {
  shops: Shop[];
  bills: Bill[];
  billItems: BillItem[];
  subscriptions: Subscription[];
  payments: Payment[];
  customers?: Customer[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  testAccountIds?: Set<string>;
  period?: string;
  onOpenShopDrawer: (shop: Shop) => void;
  onRefresh?: () => Promise<void> | void;
  onShowToast?: (msg: string) => void;
  onNavigate?: (view: string) => void;
  currentUserLabel?: string;
}

export type OverviewFilterType =
  | 'all'
  | 'using_now'
  | 'new_signups'
  | 'active'
  | 'inactive'
  | 'free_plan'
  | 'pro_plan'
  | 'positive'
  | 'hot_deal'
  | 'negative'
  | 'no_response'
  | 'follow_ups'
  | 'with_bills'
  | 'zero_bills'
  | 'lt_10_bills'
  | 'high_orders'
  | 'near_limit'
  | 'with_customers'
  | 'printer_enabled'
  | 'gst_enabled';

type SortColumn =
  | 'name'
  | 'shop'
  | 'type'
  | 'phone'
  | 'location'
  | 'registered'
  | 'platform'
  | 'activity'
  | 'response'
  | 'quota'
  | 'orders'
  | 'revenue'
  | 'customers';

export function OverviewView({
  shops,
  bills,
  billItems,
  subscriptions,
  payments,
  customers = [],
  profiles = [],
  shopMembers = [],
  testAccountIds = new Set<string>(),
  onOpenShopDrawer,
  onRefresh,
  onShowToast,
  onNavigate,
  currentUserLabel = 'Admin',
}: OverviewViewProps) {
  const [activeFilter, setActiveFilter] = useState<OverviewFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGeography, setSelectedGeography] = useState<string>('all');
  const [isGeoDropdownOpen, setIsGeoDropdownOpen] = useState(false);
  const [sortCol, setSortCol] = useState<SortColumn>('registered');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [allResponses, setAllResponses] = useState<AdminResponse[]>([]);
  const [movingTestShopId, setMovingTestShopId] = useState<string | null>(null);
  const [responseModalShop, setResponseModalShop] = useState<{ shop: Shop; ownerName: string; responses: AdminResponse[] } | null>(null);

  // Three-dot action menu + Edit / Delete modal state
  const [openMenuShopId, setOpenMenuShopId] = useState<string | null>(null);
  const [editModalShop, setEditModalShop] = useState<Shop | null>(null);
  const [editShopName, setEditShopName] = useState('');
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editBusinessType, setEditBusinessType] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteModalShop, setDeleteModalShop] = useState<Shop | null>(null);
  const [isDeletingShop, setIsDeletingShop] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuShopId) return;
    const closeMenu = () => setOpenMenuShopId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuShopId(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuShopId]);

  const openEditShopModal = (item: { shop: Shop; ownerName: string; shopType: string }) => {
    setEditModalShop(item.shop);
    setEditShopName(item.shop.name || '');
    setEditOwnerName(item.ownerName && item.ownerName !== '—' ? item.ownerName : item.shop.owner_name || '');
    setEditPhone(item.shop.phone || '');
    setEditCity(item.shop.city || '');
    setEditState(item.shop.state || '');
    setEditBusinessType((item.shop as any).business_type || (item.shop as any).shop_type || item.shopType || '');
    setEditError(null);
  };

  const handleSaveShopEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalShop || savingEdit) return;
    if (!editShopName.trim()) {
      setEditError('Shop name is required.');
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch('/api/admin/shops', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: editModalShop.id,
          name: editShopName.trim(),
          owner_name: editOwnerName.trim(),
          phone: editPhone.trim(),
          city: editCity.trim(),
          state: editState.trim(),
          business_type: editBusinessType.trim(),
          updatedBy: currentUserLabel,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setEditError(payload?.error || 'Failed to update shop details.');
        return;
      }
      const savedName = editShopName.trim();
      setEditModalShop(null);
      onShowToast?.(`Updated "${savedName}" in Supabase`);
      await onRefresh?.();
    } catch (err: any) {
      setEditError(err?.message || 'Network error while updating shop.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteShop = async () => {
    if (!deleteModalShop || isDeletingShop) return;
    setIsDeletingShop(true);
    setDeleteError(null);
    try {
      const qs = new URLSearchParams({
        id: deleteModalShop.id,
        deletedBy: currentUserLabel || 'Admin',
        reason: 'Deleted from Overview Actions menu',
      });
      const res = await fetch(`/api/admin/shops?${qs.toString()}`, {
        method: 'DELETE',
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setDeleteError(payload?.error || 'Failed to delete shop from Supabase.');
        return;
      }
      const deletedName = deleteModalShop.name;
      setDeleteModalShop(null);
      onShowToast?.(`Permanently deleted "${deletedName}" from Supabase`);
      await onRefresh?.();
    } catch (err: any) {
      setDeleteError(err?.message || 'Network error while deleting shop.');
    } finally {
      setIsDeletingShop(false);
    }
  };

  // Load responses from database API & real-time listener
  useEffect(() => {
    let mounted = true;
    async function loadResponses() {
      const data = await fetchAllResponses();
      if (mounted) setAllResponses(data);
    }
    loadResponses();

    const handleNewResponse = (e: any) => {
      if (e.detail) {
        setAllResponses((prev) => {
          const rest = prev.filter((item) => item.id !== e.detail.id);
          return [e.detail, ...rest];
        });
      }
      loadResponses();
    };
    window.addEventListener('counterpro_call_response_added', handleNewResponse);
    window.addEventListener('focus', loadResponses);
    return () => {
      mounted = false;
      window.removeEventListener('counterpro_call_response_added', handleNewResponse);
      window.removeEventListener('focus', loadResponses);
    };
  }, []);

  const responsesByShop = useMemo(() => {
    const map = new Map<string, AdminResponse[]>();
    allResponses.forEach((r) => {
      const list = map.get(r.shop_id) || [];
      list.push(r);
      map.set(r.shop_id, list);
    });
    return map;
  }, [allResponses]);

  const { productionShops, excludedTestCount } = useMemo(() => {
    const prod: Shop[] = [];
    let excluded = 0;
    shops.forEach((shop) => {
      const resolvedOwner = resolveShopOwnerName(shop, profiles, shopMembers, bills);
      if (isShopTestAccount(shop, testAccountIds, resolvedOwner)) {
        excluded += 1;
      } else {
        prod.push(shop);
      }
    });
    return { productionShops: prod, excludedTestCount: excluded };
  }, [shops, testAccountIds, profiles, shopMembers, bills]);

  const handleMoveToTestAccount = async (shop: Shop) => {
    setMovingTestShopId(shop.id);
    try {
      await markShopAsTestAccount(
        shop,
        currentUserLabel || 'Admin',
        'Moved from Overview to Test Accounts'
      );
      onShowToast?.(`Moved "${shop.name}" to Test Accounts`);
    } finally {
      setMovingTestShopId(null);
    }
  };

  // Pre-calculate per-shop stats strictly from real production merchant records (Test Accounts excluded)
  const shopDataList = useMemo(() => {
    return productionShops.map((shop) => {
      // Find owner profile from shop_members & profiles
      const members = shopMembers.filter((m) => m.shop_id === shop.id);
      const ownerMember = members.find((m) => (m.role || '').toLowerCase() === 'owner') || members[0];
      const ownerProfile = ownerMember
        ? profiles.find((p) => p.id === ownerMember.user_id)
        : null;

      const cleanPhone = shop.phone ? shop.phone.replace(/[^0-9]/g, '').slice(-10) : '';
      const phoneMatchProfile = cleanPhone ? profiles.find((p) => p.phone && p.phone.replace(/[^0-9]/g, '').slice(-10) === cleanPhone) : null;

      // Real valid bills from Supabase
      const shopBills = bills.filter((b) => b.shop_id === shop.id);
      const validBills = shopBills.filter(
        (b) => !b.is_cancelled && !b.is_deleted && b.status !== 'cancelled' && b.status !== 'deleted'
      );
      const orderCount = validBills.length;
      const totalRevenue = validBills.reduce(
        (acc, b) => acc + Number(b.total_amount ?? (b.total_minor ? b.total_minor / 100 : 0)),
        0
      );

      // Find real owner name
      const billOwner = shopBills.find(
        (b: any) =>
          b.created_by_name &&
          b.created_by_name.toLowerCase() !== 'owner' &&
          b.created_by_name.toLowerCase() !== 'shop owner'
      )?.created_by_name;

      const rawOwner = (shop as any).owner_name;
      const ownerName =
        ownerProfile?.full_name ||
        (rawOwner && rawOwner.trim() ? rawOwner : null) ||
        billOwner ||
        (phoneMatchProfile?.full_name && phoneMatchProfile.full_name !== 'Supabase Audit Shop Owner' ? phoneMatchProfile.full_name : null) ||
        (shop.name ? `${shop.name} Owner` : 'Shop Owner');

      const shopPhone = shop.phone || ownerProfile?.phone || phoneMatchProfile?.phone || '';
      const shopType = (shop as any).shop_type || (shop as any).business_type || 'Tea Shop';

      // Customers
      const shopCustomers = customers.filter((c) => c.shop_id === shop.id);
      const uniqueWalkinCustomers = new Set(
        validBills.map((b) => b.customer_phone || b.customer_name).filter(Boolean)
      ).size;
      const customerCount = Math.max(shopCustomers.length, uniqueWalkinCustomers);

      // Subscription (Free Plan with 100 limit vs Pro - strictly follows subscriptions table)
      const sub = subscriptions.find((s) => s.shop_id === shop.id);
      const isPro = Boolean(
        sub &&
        (sub.status === 'active' || sub.status === 'paid') &&
        (sub.plan || '').toLowerCase() !== 'free' &&
        ((sub.plan || '').toLowerCase().includes('pro') || Number(sub.amount || sub.amount_minor || 0) > 0)
      );

      const currentPlanName = isPro
        ? (sub?.plan_name || 'Pro Plan')
        : (sub?.plan_name || 'Free Plan');
      const currentPlanStatus = sub?.status || 'active';

      // 100 Free Bills Quota calculations
      const freeBillsLimit = 100;
      const freeBillsUsed = Math.min(orderCount, freeBillsLimit);
      const freeQuotaPct = Math.round((freeBillsUsed / freeBillsLimit) * 100);
      const isNearLimit = !isPro && orderCount >= 80;
      const isLimitReached = !isPro && orderCount >= 100;

      // Registered Date - Real shop registration timestamp from Supabase
      const registeredDate = shop.created_at ? new Date(shop.created_at) : new Date();

      // Activity Status from real last transaction
      let activityLabel = 'Today';
      let isLive = false;
      if (validBills.length > 0) {
        const lastBill = [...validBills].sort(
          (a, b) => new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime()
        )[0];
        const diffHours = (Date.now() - new Date(lastBill.created_at || '').getTime()) / (1000 * 60 * 60);
        if (diffHours <= 2) {
          activityLabel = 'Live';
          isLive = true;
        } else if (diffHours <= 24) {
          activityLabel = 'Today';
        } else if (diffHours <= 48) {
          activityLabel = '1 day ago';
        } else {
          activityLabel = `${Math.floor(diffHours / 24)} days ago`;
        }
      } else {
        const diffDays = Math.floor((Date.now() - registeredDate.getTime()) / (1000 * 60 * 60 * 24));
        activityLabel = diffDays === 0 ? 'Today' : diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
      }

      // Effective customer response from database (Positive/Negative persists over later No Response; 7x No Response -> Negative)
      const shopResponses = [...(responsesByShop.get(shop.id) || [])].sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      const resolution = resolveEffectiveCallResponse(shopResponses);
      const latestResponse = resolution.effectiveResponse;
      const responseCategory = resolution.category;
      const dealTier = extractDealTier(latestResponse);
      const isHotDeal = dealTier === 'Hot Deal';
      const whatsappDemoSchedule = extractWhatsappDemoSchedule(latestResponse);
      const hasFollowUp = shopResponses.some((r) => Boolean(r.follow_up_date));

      const subState = getShopSubscriptionState(shop.id, subscriptions, shop, payments);

      return {
        shop,
        ownerName,
        shopName: shop.name,
        shopType,
        phone: shopPhone,
        city: shop.city || 'Coimbatore',
        state: shop.state === 'TN' ? 'Tamil Nadu' : (shop.state || 'Tamil Nadu'),
        registeredDate,
        registeredFormatted: registeredDate.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        platform: 'Android',
        activityLabel,
        isLive,
        isPro,
        subState,
        currentPlanName,
        currentPlanStatus,
        orderCount,
        totalRevenue,
        customerCount,
        isActive: Boolean(shop.is_active),
        printerEnabled: Boolean(shop.printer_enabled),
        gstEnabled: Boolean(shop.gst_enabled),
        freeBillsUsed,
        freeQuotaPct,
        isNearLimit,
        isLimitReached,
        latestResponse,
        shopResponses,
        responseCategory,
        dealTier,
        isHotDeal,
        whatsappDemoSchedule,
        hasFollowUp,
      };
    });
  }, [productionShops, bills, subscriptions, customers, profiles, shopMembers, responsesByShop, payments]);

  // Real Metric Counters (Zero Dummy Data)
  const totalRegistered = shopDataList.length;
  const totalActive = shopDataList.filter((s) => s.isActive).length;
  const totalInactive = totalRegistered - totalActive;
  const totalFreePlan = shopDataList.filter((s) => !s.isPro).length;
  const totalProPlan = shopDataList.filter((s) => s.isPro).length;
  const totalPositive = shopDataList.filter((s) => s.responseCategory === 'Positive').length;
  const totalHotDeal = shopDataList.filter((s) => s.isHotDeal).length;
  const totalNegative = shopDataList.filter((s) => s.responseCategory === 'Negative').length;
  const totalNoResponse = shopDataList.filter((s) => s.responseCategory === 'No Response').length;
  const totalFollowUps = shopDataList.filter((s) => s.hasFollowUp).length;
  const shopsWithBills = shopDataList.filter((s) => s.orderCount > 0).length;
  const shopsZeroBills = shopDataList.filter((s) => s.orderCount === 0).length;
  const shopsLt10Bills = shopDataList.filter((s) => s.orderCount < 10).length;
  const shopsHighOrders = shopDataList.filter((s) => s.orderCount >= 10).length;
  const shopsNearLimit = shopDataList.filter((s) => s.isNearLimit).length;
  const totalCustomersAdded = customers.length || shopDataList.reduce((acc, s) => acc + s.customerCount, 0);
  const shopsWithCustomersCount = shopDataList.filter((s) => s.customerCount > 0).length;
  const totalPrintersSetup = shopDataList.filter((s) => s.printerEnabled).length;
  const totalGstEnabled = shopDataList.filter((s) => s.gstEnabled).length;
  const totalPlatformRevenue = shopDataList.reduce((acc, s) => acc + s.totalRevenue, 0);
  const totalBillsCreated = shopDataList.reduce((acc, s) => acc + s.orderCount, 0);

  // Real Geographies in our dataset (Cities + State)
  const geographyOptions = useMemo(() => {
    const cities = Array.from(new Set(shopDataList.map((s) => s.city).filter(Boolean)));
    return [
      { id: 'all', label: 'All Territories' },
      { id: 'state:Tamil Nadu', label: 'Tamil Nadu (State)' },
      ...cities.map((c) => ({ id: `city:${c}`, label: `${c} (City)` })),
    ];
  }, [shopDataList]);

  // Aggregate stats per city for territory cards
  const citySummary = useMemo(() => {
    const summary: Record<string, { shops: number; gmv: number }> = {};
    shopDataList.forEach((s) => {
      const c = s.city || 'Tamil Nadu';
      if (!summary[c]) summary[c] = { shops: 0, gmv: 0 };
      summary[c].shops += 1;
      summary[c].gmv += s.totalRevenue;
    });
    return summary;
  }, [shopDataList]);

  // Handle Pill Click: Filters the table directly!
  const handlePillClick = (filterKey: OverviewFilterType) => {
    setActiveFilter(filterKey);
    onShowToast?.(`Filtered shops by: ${filterKey.replace(/_/g, ' ').toUpperCase()}`);
  };

  // Filter Data based on Active Filter, Search, and Geography
  const filteredShops = useMemo(() => {
    return shopDataList
      .filter((item) => {
        // Metric / Tab Filter
        if (activeFilter === 'using_now' && item.activityLabel !== 'Live' && item.activityLabel !== 'Today') return false;
        if (activeFilter === 'new_signups' && Date.now() - item.registeredDate.getTime() > 7 * 86400000) return false;
        if (activeFilter === 'active' && !item.isActive) return false;
        if (activeFilter === 'inactive' && item.isActive) return false;
        if (activeFilter === 'free_plan' && item.isPro) return false;
        if (activeFilter === 'pro_plan' && !item.isPro) return false;
        if (activeFilter === 'positive' && item.responseCategory !== 'Positive') return false;
        if (activeFilter === 'hot_deal' && !item.isHotDeal) return false;
        if (activeFilter === 'negative' && item.responseCategory !== 'Negative') return false;
        if (activeFilter === 'no_response' && item.responseCategory !== 'No Response') return false;
        if (activeFilter === 'follow_ups' && !item.hasFollowUp) return false;
        if (activeFilter === 'with_bills' && item.orderCount === 0) return false;
        if (activeFilter === 'zero_bills' && item.orderCount > 0) return false;
        if (activeFilter === 'lt_10_bills' && item.orderCount >= 10) return false;
        if (activeFilter === 'high_orders' && item.orderCount < 10) return false;
        if (activeFilter === 'near_limit' && !item.isNearLimit) return false;
        if (activeFilter === 'with_customers' && item.customerCount === 0) return false;
        if (activeFilter === 'printer_enabled' && !item.printerEnabled) return false;
        if (activeFilter === 'gst_enabled' && !item.gstEnabled) return false;

        // Geography Filter (supports all, state:..., city:...)
        if (selectedGeography !== 'all') {
          if (selectedGeography.startsWith('city:')) {
            const targetCity = selectedGeography.replace('city:', '').toLowerCase();
            if (item.city.toLowerCase() !== targetCity) return false;
          } else if (selectedGeography.startsWith('state:')) {
            const targetState = selectedGeography.replace('state:', '').toLowerCase();
            if (item.state.toLowerCase() !== targetState) return false;
          } else {
            if (item.state !== selectedGeography && item.city !== selectedGeography) return false;
          }
        }

        // Search Query (Shop Name, Owner Name, Phone, City, ID, Type)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = item.ownerName.toLowerCase().includes(q);
          const matchShop = item.shopName.toLowerCase().includes(q);
          const matchType = (item.shopType || '').toLowerCase().includes(q);
          const matchPhone = item.phone.toLowerCase().includes(q);
          const matchCity = item.city.toLowerCase().includes(q);
          const matchId = item.shop.id.toLowerCase().includes(q);
          if (!matchName && !matchShop && !matchType && !matchPhone && !matchCity && !matchId) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        let valA: any = (a as any)[sortCol] ?? '';
        let valB: any = (b as any)[sortCol] ?? '';

        if (sortCol === 'name') {
          valA = a.ownerName.toLowerCase();
          valB = b.ownerName.toLowerCase();
        } else if (sortCol === 'shop') {
          valA = a.shopName.toLowerCase();
          valB = b.shopName.toLowerCase();
        } else if (sortCol === 'type') {
          valA = (a.shopType || '').toLowerCase();
          valB = (b.shopType || '').toLowerCase();
        } else if (sortCol === 'registered') {
          valA = a.registeredDate.getTime();
          valB = b.registeredDate.getTime();
        } else if (sortCol === 'platform') {
          valA = (a.platform || '').toLowerCase();
          valB = (b.platform || '').toLowerCase();
        } else if (sortCol === 'activity') {
          valA = a.isLive ? 0 : a.activityLabel === 'Today' ? 1 : parseInt(a.activityLabel, 10) || 9999;
          valB = b.isLive ? 0 : b.activityLabel === 'Today' ? 1 : parseInt(b.activityLabel, 10) || 9999;
        } else if (sortCol === 'response') {
          valA = (a.responseCategory || '').toLowerCase();
          valB = (b.responseCategory || '').toLowerCase();
        } else if (sortCol === 'quota') {
          valA = a.isPro ? 999999 : a.freeBillsUsed;
          valB = b.isPro ? 999999 : b.freeBillsUsed;
        } else if (sortCol === 'orders') {
          valA = a.orderCount;
          valB = b.orderCount;
        } else if (sortCol === 'revenue') {
          valA = a.totalRevenue;
          valB = b.totalRevenue;
        } else if (sortCol === 'customers') {
          valA = a.customerCount;
          valB = b.customerCount;
        }

        if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
        if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
  }, [shopDataList, activeFilter, searchQuery, selectedGeography, sortCol, sortDirection]);

  const handleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortCol(col);
      setSortDirection('desc');
    }
  };

  const handleExportExcel = () => {
    if (filteredShops.length === 0) {
      onShowToast?.('No shops available to export.');
      return;
    }
    const headers = [
      'SHOP NAME',
      'SHOP TYPE',
      'OWNER NAME',
      'PHONE',
      'CITY',
      'STATE',
      'REGISTERED DATE',
      'STATUS',
      'ACTIVE CURRENT PLAN',
      'FREE BILLS USED (100 LIMIT)',
      'TOTAL BILLS',
      'TOTAL REVENUE (INR)',
      'CUSTOMERS',
      'THERMAL PRINTER',
      'GST ENABLED',
    ];
    const rows = filteredShops.map((s) => [
      `"${s.shopName}"`,
      `"${s.shopType}"`,
      `"${s.ownerName}"`,
      `"${s.phone}"`,
      `"${s.city}"`,
      `"${s.state}"`,
      `"${s.registeredFormatted}"`,
      s.isActive ? 'Active' : 'Inactive',
      `"${s.currentPlanName} (${s.currentPlanStatus})"`,
      `${s.freeBillsUsed}/100`,
      s.orderCount,
      s.totalRevenue,
      s.customerCount,
      s.printerEnabled ? 'Yes' : 'No',
      s.gstEnabled ? 'Yes' : 'No',
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365-overview-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onShowToast?.(`Exported ${filteredShops.length} shops to Excel`);
  };

  return (
    <div className="flex flex-col gap-4 font-sans select-none">
      {/* 1. Header Title */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h2 className="text-[20px] sm:text-[22px] font-bold text-slate-900 m-0 tracking-tight">Overview &amp; Shops Directory</h2>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EA580C]/10 text-[#EA580C] border border-[#EA580C]/30 font-mono tabular-nums">
            {totalRegistered} Registered Shops
          </span>
        </div>
      </div>

      {/* 2. Interactive Metric Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => handlePillClick('all')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'all'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Show all registered shops"
        >
          Registered <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'all' ? 'text-white' : 'text-black'}`}>{totalRegistered.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('active')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'active'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter active shops"
        >
          Active <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'active' ? 'text-white' : 'text-black'}`}>{totalActive.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('inactive')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'inactive'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter inactive shops"
        >
          Inactive <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'inactive' ? 'text-white' : 'text-black'}`}>{totalInactive.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('free_plan')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'free_plan'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter free plan shops (100 free sales allowance)"
        >
          Free Plan (100 limit) <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'free_plan' ? 'text-white' : 'text-black'}`}>{totalFreePlan.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('pro_plan')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'pro_plan'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter Pro Plan subscribed shops"
        >
          Pro Plan <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'pro_plan' ? 'text-white' : 'text-black'}`}>{totalProPlan.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('positive')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'positive'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops with positive response"
        >
          Positive <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'positive' ? 'text-white' : 'text-black'}`}>{totalPositive.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('hot_deal')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border inline-flex items-center gap-1 ${
            activeFilter === 'hot_deal'
              ? 'bg-rose-600 text-white border-rose-600 shadow-xs font-bold'
              : 'bg-white border-rose-300 text-rose-700 hover:bg-rose-50 hover:border-rose-500 font-bold shadow-2xs'
          }`}
          title="Filter persons marked under Hot Deal"
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Hot Deal</span>
          <strong className={`ml-0.5 font-mono tabular-nums ${activeFilter === 'hot_deal' ? 'text-white' : 'text-rose-700'}`}>
            {totalHotDeal.toLocaleString()}
          </strong>
        </button>

        <button
          onClick={() => handlePillClick('negative')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'negative'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops with negative response"
        >
          Negative <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'negative' ? 'text-white' : 'text-black'}`}>{totalNegative.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('no_response')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'no_response'
              ? 'bg-slate-800 text-white border-slate-800 shadow-xs font-bold'
              : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100 hover:border-slate-500 font-bold shadow-2xs'
          }`}
          title="Filter calls with no response / not answered / not reachable"
        >
          No Response <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'no_response' ? 'text-white' : 'text-slate-900'}`}>{totalNoResponse.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('follow_ups')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'follow_ups'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops with scheduled follow-ups"
        >
          Follow-ups <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'follow_ups' ? 'text-white' : 'text-black'}`}>{totalFollowUps.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('with_bills')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'with_bills'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops that have recorded bills"
        >
          Shops w/ Bills <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'with_bills' ? 'text-white' : 'text-black'}`}>{shopsWithBills.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('zero_bills')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'zero_bills'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops with zero transactions"
        >
          Zero Bills <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'zero_bills' ? 'text-white' : 'text-black'}`}>{shopsZeroBills.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('lt_10_bills')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'lt_10_bills'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops with fewer than 10 bills"
        >
          &lt; 10 Bills <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'lt_10_bills' ? 'text-white' : 'text-black'}`}>{shopsLt10Bills.toLocaleString()}</strong>
        </button>

        <button
          onClick={() => handlePillClick('near_limit')}
          className={`px-3 py-1.5 rounded-full text-[12px] transition-all cursor-pointer border ${
            activeFilter === 'near_limit'
              ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs font-bold'
              : 'bg-white border-[#EA580C]/30 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold shadow-2xs'
          }`}
          title="Filter shops nearing 100 sales limit (>= 80 bills)"
        >
          Near Limit (&gt;80) <strong className={`ml-1 font-mono tabular-nums ${activeFilter === 'near_limit' ? 'text-white' : 'text-black'}`}>{shopsNearLimit.toLocaleString()}</strong>
        </button>
      </div>

      {/* 5. Live Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          placeholder="Search shop name, owner, phone, city, or ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:border-[#EA580C] transition-colors shadow-2xs"
        />
      </div>

      {/* 6. Action Filter Bar */}
      <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Shop View Presets Dropdown (IronDrobe Parity) */}
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#EA580C]/40 bg-white text-black shadow-2xs">
            <span className="text-[11px] font-bold text-[#C2410C]">Shop view:</span>
            <select
              value={activeFilter}
              onChange={(e) => handlePillClick(e.target.value as OverviewFilterType)}
              className="text-xs font-bold text-black bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="all">All shops ({totalRegistered})</option>
              <option value="using_now">Using now (Live / Today)</option>
              <option value="new_signups">New signups (Last 7 days)</option>
              <option value="active">Active ({totalActive})</option>
              <option value="inactive">Inactive ({totalInactive})</option>
              <option value="pro_plan">Pro Plan ({totalProPlan})</option>
              <option value="free_plan">Free Plan ({totalFreePlan})</option>
              <option value="lt_10_bills">&lt; 10 Bills ({shopsLt10Bills})</option>
              <option value="high_orders">10+ Bills ({shopsHighOrders})</option>
              <option value="with_bills">With Bills ({shopsWithBills})</option>
              <option value="zero_bills">Zero Bills ({shopsZeroBills})</option>
              <option value="near_limit">Near Limit &gt;80 ({shopsNearLimit})</option>
              <option value="positive">Positive ({totalPositive})</option>
              <option value="hot_deal">Hot Deal ({totalHotDeal})</option>
              <option value="negative">Negative ({totalNegative})</option>
              <option value="no_response">No Response ({totalNoResponse})</option>
              <option value="follow_ups">Follow-ups ({totalFollowUps})</option>
              <option value="with_customers">Has Customers ({shopsWithCustomersCount})</option>
              <option value="printer_enabled">Thermal Printer ({totalPrintersSetup})</option>
              <option value="gst_enabled">GST Enabled ({totalGstEnabled})</option>
            </select>
          </div>

          <button
            onClick={() => {
              setActiveFilter('all');
              setSelectedGeography('all');
              setSearchQuery('');
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold transition-all cursor-pointer shadow-xs border border-[#C2410C]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-white" />
            <span className="font-bold text-white">Reset filters</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-[#EA580C]/40 bg-white hover:bg-[#FFEDD5] hover:border-[#EA580C] text-black font-bold transition-all cursor-pointer shadow-2xs group"
          >
            <Download className="w-3.5 h-3.5 text-[#EA580C]" />
            <span className="font-bold text-black">Export Excel</span>
          </button>

          {/* Geography Filter */}
          <div className="relative">
            <button
              onClick={() => setIsGeoDropdownOpen(!isGeoDropdownOpen)}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-[#EA580C]/40 text-black hover:bg-[#FFEDD5] hover:border-[#EA580C] font-bold transition-all cursor-pointer bg-white shadow-2xs"
            >
              <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
              <span className="font-bold text-black">
                {selectedGeography === 'all'
                  ? 'Geography'
                  : geographyOptions.find((g) => g.id === selectedGeography)?.label || selectedGeography}
              </span>
              <ChevronDown className="w-3 h-3 text-[#EA580C]" />
            </button>

            {isGeoDropdownOpen && (
              <div className="absolute left-0 mt-1 w-52 bg-white border border-gray-200 rounded-xl shadow-lg p-1.5 z-40 animate-in fade-in zoom-in-95">
                {geographyOptions.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setSelectedGeography(opt.id);
                      setIsGeoDropdownOpen(false);
                      onShowToast?.(`Filtered to ${opt.label}`);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-between ${
                      selectedGeography === opt.id
                        ? 'bg-[#FFEDD5] text-[#C2410C] font-bold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selectedGeography === opt.id && <Check className="w-3.5 h-3.5 text-[#EA580C]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <SubscriptionBadgeLegend />
          {excludedTestCount > 0 && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('test_accounts')}
              className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
              title="View flagged test accounts"
            >
              {excludedTestCount} Test Account{excludedTestCount === 1 ? '' : 's'} hidden &rarr;
            </button>
          )}
          <div className="text-xs text-gray-500 font-medium">
            Showing <strong className="text-gray-900 font-mono tabular-nums">{filteredShops.length}</strong> of <span className="font-mono tabular-nums">{totalRegistered}</span> shops
          </div>
        </div>
      </div>

      {/* 7. The Data Table (Real Counter 365 Columns) */}
      <div className="bg-white rounded-lg border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-slate-500 text-[11.5px] font-medium">
                <th
                  onClick={() => handleSort('name')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Owner</span>
                    {sortCol === 'name' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('shop')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Shop name</span>
                    {sortCol === 'shop' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('type')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Type</span>
                    {sortCol === 'type' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('phone')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Phone</span>
                    {sortCol === 'phone' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('location')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Location</span>
                    {sortCol === 'location' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('registered')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Registered</span>
                    {sortCol === 'registered' ? (
                      sortDirection === 'desc' ? (
                        <ArrowDown className="w-3 h-3 text-[#EA580C]" />
                      ) : (
                        <ArrowUp className="w-3 h-3 text-[#EA580C]" />
                      )
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('platform')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Platform</span>
                    {sortCol === 'platform' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('activity')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Activity</span>
                    {sortCol === 'activity' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('response')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap text-center font-medium"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>Response</span>
                    {sortCol === 'response' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('quota')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap font-medium"
                >
                  <div className="flex items-center gap-1">
                    <span>Quota (100)</span>
                    {sortCol === 'quota' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('orders')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap text-center font-medium"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>Bills</span>
                    {sortCol === 'orders' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('revenue')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap text-right font-medium"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Total revenue (₹)</span>
                    {sortCol === 'revenue' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('customers')}
                  className="py-2.5 px-3.5 cursor-pointer hover:text-slate-900 whitespace-nowrap text-center font-medium"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>Customers</span>
                    {sortCol === 'customers' ? (sortDirection === 'desc' ? <ArrowDown className="w-3 h-3 text-[#EA580C]" /> : <ArrowUp className="w-3 h-3 text-[#EA580C]" />) : <ArrowUpDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </th>
                <th className="py-2.5 px-3.5 whitespace-nowrap text-right font-medium">
                  Test Account
                </th>
                <th className="py-2.5 px-3.5 whitespace-nowrap text-center font-medium">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredShops.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-12 text-center text-slate-400 text-xs">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <span className="font-medium text-slate-600">No shops match the selected criteria.</span>
                      <span className="text-[11px] text-slate-400">
                        {shops.length === 0
                          ? 'No merchant stores registered in Supabase database yet.'
                          : 'Try clicking "Registered" or "Reset filters" above.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredShops.map((item, rowIdx) => {
                  const isMenuOpen = openMenuShopId === item.shop.id;
                  const openUpward = filteredShops.length > 2 && rowIdx >= filteredShops.length - 2;
                  return (
                  <tr
                    key={item.shop.id}
                    onClick={() => onOpenShopDrawer(item.shop)}
                    className="hover:bg-slate-50/70 cursor-pointer transition-colors"
                  >
                    {/* 1. NAME */}
                    <td className="py-2.5 px-3.5 font-medium text-slate-900 whitespace-nowrap group">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="underline decoration-slate-300 underline-offset-2 group-hover:text-[#EA580C] group-hover:decoration-[#EA580C] transition-colors">
                          {item.ownerName}
                        </span>
                        <SubscriptionStatusIcon state={item.subState} size="sm" />
                      </span>
                    </td>

                    {/* 2. SHOP */}
                    <td
                      className="py-2.5 px-3.5 font-normal text-slate-800 whitespace-nowrap max-w-[200px] group"
                      title={item.shopName}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate underline decoration-slate-300 underline-offset-2 group-hover:text-[#EA580C] group-hover:decoration-[#EA580C] transition-colors">
                          {item.shopName}
                        </span>
                        <SubscriptionStatusIcon state={item.subState} size="xs" />
                      </div>
                    </td>

                    {/* 2b. SHOP TYPE */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                        {item.shopType}
                      </span>
                    </td>

                    {/* 3. PHONE with WhatsApp link */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      {item.phone ? (
                        <a
                          href={`https://wa.me/91${item.phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 transition-colors font-mono tabular-nums text-xs"
                        >
                          <span>{item.phone}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400 font-mono">-</span>
                      )}
                    </td>

                    {/* 4. LOCATION */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-normal text-slate-800">{item.city}</div>
                      <div className="text-[10.5px] text-slate-400">{item.state}</div>
                    </td>

                    {/* 5. REGISTERED */}
                    <td className="py-2.5 px-3.5 text-slate-600 whitespace-nowrap font-normal">
                      {item.registeredFormatted}
                    </td>

                    {/* 6. PLATFORM */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-600">
                      <span>{item.platform}</span>
                    </td>

                    {/* 7. ACTIVITY */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      {item.isLive ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#dcfae5] text-[#04250e]">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                          <span>Live</span>
                        </span>
                      ) : item.activityLabel === 'Today' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#fffbeb] text-[#92400e]">
                          Today
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-normal bg-slate-100 text-slate-600">
                          {item.activityLabel}
                        </span>
                      )}
                    </td>

                    {/* 8. RESPONSE */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-center">
                      {item.latestResponse ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setResponseModalShop({
                              shop: item.shop,
                              ownerName: item.ownerName,
                              responses: item.shopResponses,
                            });
                          }}
                          className="inline-flex items-center justify-center gap-1 hover:bg-slate-100/80 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          title="View latest call response & admin notes"
                        >
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                              item.responseCategory === 'Positive'
                                ? 'bg-[#dcfae5] text-[#04250e]'
                                : item.responseCategory === 'No Response'
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-[#ffedea] text-[#831c1e]'
                            }`}
                          >
                            {item.responseCategory || item.latestResponse.outcome}
                          </span>
                          {item.dealTier && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                item.dealTier === 'Hot Deal'
                                  ? 'bg-rose-600 text-white'
                                  : item.dealTier === 'Average'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {item.dealTier}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-300 font-mono text-xs">—</span>
                      )}
                    </td>

                    {/* 9. FREE 100 SALES QUOTA PROGRESS */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap min-w-[150px]">
                      {item.isPro ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-normal">
                          <Sparkles className="w-3 h-3 text-amber-500" />
                          <span>Unlimited Pro</span>
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-mono tabular-nums text-slate-700">
                              {item.freeBillsUsed} / 100
                            </span>
                            <span
                              className={`font-mono text-[10.5px] tabular-nums ${
                                item.isLimitReached
                                  ? 'text-rose-600 font-medium'
                                  : item.isNearLimit
                                  ? 'text-amber-600 font-medium'
                                  : 'text-slate-500'
                              }`}
                            >
                              {item.freeQuotaPct}%
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-1 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                item.isLimitReached
                                  ? 'bg-rose-500'
                                  : item.isNearLimit
                                  ? 'bg-amber-500'
                                  : 'bg-slate-700'
                              }`}
                              style={{ width: `${item.freeQuotaPct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </td>

                    {/* 10. BILLS / ORDERS */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-center">
                      <span className="font-mono tabular-nums text-xs text-slate-800">
                        {item.orderCount}
                      </span>
                    </td>

                    {/* 11. TOTAL REVENUE */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatINR(item.totalRevenue)}
                    </td>

                    {/* 12. CUSTOMERS */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-center">
                      <span className="font-mono tabular-nums text-xs text-slate-700">
                        {item.customerCount}
                      </span>
                    </td>

                    {/* 13. MOVE TO TEST ACCOUNT */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-right">
                      <button
                        type="button"
                        disabled={movingTestShopId === item.shop.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveToTestAccount(item.shop);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50/70 text-[#C2410C] hover:bg-amber-100 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        title="Move this shop from Overview to Test Accounts"
                      >
                        <FlaskConical className="w-3 h-3" />
                        <span>{movingTestShopId === item.shop.id ? 'Moving...' : 'Move to Test'}</span>
                      </button>
                    </td>

                    {/* 14. THREE-DOT ACTIONS MENU (Edit / Delete) */}
                    <td
                      className="py-2.5 px-3.5 whitespace-nowrap text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="relative inline-block text-left">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuShopId((prev) =>
                              prev === item.shop.id ? null : item.shop.id
                            )
                          }
                          aria-label={`Actions for ${item.shopName}`}
                          title="Edit or Delete"
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#EA580C]/50 hover:bg-[#FFEDD5]/40 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer shadow-2xs"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {isMenuOpen && (
                          <div
                            className={`absolute right-0 w-36 bg-white rounded-xl border border-slate-200 shadow-lg z-40 py-1 ${
                              openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuShopId(null);
                                openEditShopModal(item);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#FFEDD5]/50 hover:text-[#C2410C] flex items-center gap-2 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#EA580C]" />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuShopId(null);
                                setDeleteError(null);
                                setDeleteModalShop(item.shop);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination Bar */}
        <div className="px-4 py-2.5 bg-slate-50/50 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
          <div>
            Showing <span className="font-mono tabular-nums">1 - {filteredShops.length}</span> of <span className="font-mono tabular-nums">{filteredShops.length}</span> shops
          </div>
          <div className="flex items-center gap-1 font-mono text-xs">
            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900 font-medium">1</span>
          </div>
        </div>
      </div>

      {/* Response History Quick Modal (stays inside Overview) */}
      {responseModalShop && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setResponseModalShop(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#181311] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold m-0">
                  Call Responses — {responseModalShop.shop.name}
                </h3>
                <p className="text-[11px] text-stone-300 m-0">
                  Owner: {responseModalShop.ownerName} • {responseModalShop.shop.phone || 'No phone'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResponseModalShop(null)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1 bg-[#F8F3F0]">
              {responseModalShop.responses.map((resp) => {
                const cat = normalizeResponseCategory(resp);
                const tier = extractDealTier(resp);
                const waSched = extractWhatsappDemoSchedule(resp);
                return (
                  <div
                    key={resp.id}
                    className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase font-mono ${
                            cat === 'Positive'
                              ? 'bg-[#D4621A] text-white'
                              : cat === 'No Response'
                              ? 'bg-slate-700 text-white'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {cat || resp.outcome}
                        </span>
                        {tier && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase font-mono ${
                              tier === 'Hot Deal'
                                ? 'bg-rose-600 text-white'
                                : tier === 'Average'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {tier}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          <User className="w-3 h-3 text-[#EA580C]" />
                          <span>{resp.employee_name || 'Admin'}</span>
                        </span>
                      </div>
                      <span className="text-[10.5px] font-mono text-slate-500">
                        {new Date(resp.created_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </div>
                    {resp.demo_status && resp.demo_status !== 'No Demo' && (
                      <div className="text-[11px] font-semibold text-emerald-700">
                        Demo: {resp.demo_status}
                        {waSched ? ` (${waSched})` : ''}
                      </div>
                    )}
                    <p className="text-xs text-slate-800 leading-relaxed m-0">{resp.notes || '—'}</p>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetShop = responseModalShop.shop;
                  setResponseModalShop(null);
                  onOpenShopDrawer(targetShop);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer"
              >
                Open Shop Detail &amp; Add Response
              </button>
              <button
                type="button"
                onClick={() => setResponseModalShop(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Shop Details Modal */}
      {editModalShop && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !savingEdit && setEditModalShop(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#181311] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold m-0">Edit Shop Details</h3>
                <p className="text-[11px] text-stone-300 m-0">{editModalShop.name}</p>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditModalShop(null)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveShopEdit} className="p-5 space-y-3.5 text-xs">
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Shop Name *</label>
                  <input
                    type="text"
                    required
                    value={editShopName}
                    onChange={(e) => setEditShopName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Owner Name</label>
                  <input
                    type="text"
                    value={editOwnerName}
                    onChange={(e) => setEditOwnerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Phone</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Business Type</label>
                  <input
                    type="text"
                    value={editBusinessType}
                    onChange={(e) => setEditBusinessType(e.target.value)}
                    placeholder="e.g. Tea Shop, Cafe"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">City</label>
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">State</label>
                  <input
                    type="text"
                    value={editState}
                    onChange={(e) => setEditState(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    const target = editModalShop;
                    setEditModalShop(null);
                    onOpenShopDrawer(target);
                  }}
                  className="text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
                >
                  Open Full Shop Profile →
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setEditModalShop(null)}
                    className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Shop Confirmation Modal */}
      {deleteModalShop && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingShop) {
              setDeleteModalShop(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Delete Shop &amp; Account from Supabase</span>
              </div>
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={() => {
                  setDeleteModalShop(null);
                  setDeleteError(null);
                }}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed m-0">
              Are you sure you want to delete{' '}
              <strong className="text-slate-900">{deleteModalShop.name}</strong>? This will
              permanently remove the shop, bills, customers, payments, subscriptions, and orphaned
              owner profile from Supabase. This cannot be undone.
            </p>

            {deleteError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {deleteError}
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={() => {
                  setDeleteModalShop(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={handleConfirmDeleteShop}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeletingShop ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
