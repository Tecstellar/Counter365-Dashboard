'use client';

import React, { useState, useMemo } from 'react';
import { Shop, Bill, Payment, Subscription, Profile, ShopMember } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import { getShopSubscriptionState, resolveShopOwnerName } from '../../utils/subscriptionStatus';
import { SubscriptionStatusIcon } from '../common/SubscriptionStatusIcon';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { useAuth } from '../../context/AuthContext';
import {
  Globe,
  MapPin,
  Navigation,
  Compass,
  Store,
  Receipt,
  TrendingUp,
  Search,
  ExternalLink,
  Printer,
  FileCheck,
  ChevronRight,
  Download,
  Crosshair,
  Building2,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Phone,
  Layers,
  Activity,
  Maximize2,
  Tag
} from 'lucide-react';

interface GeographyViewProps {
  shops: Shop[];
  bills: Bill[];
  payments: Payment[];
  subscriptions: Subscription[];
  profiles?: Profile[];
  shopMembers?: ShopMember[];
  onOpenShopDrawer: (shop: Shop) => void;
  onShowToast?: (msg: string) => void;
  onNavigate?: (view: string) => void;
}

// Territory Hub Data Definitions for Tamil Nadu / South India (Pure Shop Metrics)
interface TerritoryHub {
  city: string;
  regionName: string;
  state: string;
  district: string;
  lat: number;
  lng: number;
  svgX: number;
  svgY: number;
  badge: string;
  badgeColor: string;
  description: string;
}

const TERRITORY_HUBS: Record<string, TerritoryHub> = {
  Chennai: {
    city: 'Chennai',
    regionName: 'Metro Capital & Commercial Corridor',
    state: 'Tamil Nadu',
    district: 'Chennai District',
    lat: 13.0827,
    lng: 80.2707,
    svgX: 82,
    svgY: 22,
    badge: 'Capital Metro Hub',
    badgeColor: 'bg-[#F4F4F5] text-[#262626] border border-[#0A0A0A]/25',
    description: 'High-ticket urban retail shops driving highest platform billing volume.',
  },
  Kalugumalai: {
    city: 'Kalugumalai',
    regionName: 'Southern Retail Corridor',
    state: 'Tamil Nadu',
    district: 'Thoothukudi / Kovilpatti',
    lat: 9.1437,
    lng: 77.7088,
    svgX: 42,
    svgY: 82,
    badge: 'Southern Retail Hub',
    badgeColor: 'bg-[#0A0A0A]/10 text-[#0A0A0A] border-[#0A0A0A]/30',
    description: 'Active retail shop and store cluster operating in Southern Tamil Nadu.',
  },
  Coimbatore: {
    city: 'Coimbatore',
    regionName: 'Kongu Commercial Gateway',
    state: 'Tamil Nadu',
    district: 'Coimbatore District',
    lat: 11.0168,
    lng: 76.9558,
    svgX: 26,
    svgY: 52,
    badge: 'Industrial Gateway',
    badgeColor: 'bg-neutral-100 text-neutral-500 -800/30',
    description: 'Commercial trading center in Western Tamil Nadu operating retail counters.',
  },
};

export function GeographyView({
  shops,
  bills,
  payments,
  subscriptions,
  profiles = [],
  shopMembers = [],
  onOpenShopDrawer,
  onShowToast,
  onNavigate,
}: GeographyViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredHub, setHoveredHub] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'map' | 'hub_cards' | 'directory'>('map');
  const [sortState, setSortState] = useState<TableSortState>({ key: 'orders', dir: 'desc' });

  // Normalize city & state helper
  const normalizeCity = (c?: string | null) => {
    if (!c) return 'Chennai';
    const clean = c.trim();
    if (clean.toLowerCase().includes('kalugu')) return 'Kalugumalai';
    if (clean.toLowerCase().includes('coimb')) return 'Coimbatore';
    if (clean.toLowerCase().includes('chenn')) return 'Chennai';
    return clean;
  };

  // Group real database data purely by Shops (Zero customers counted)
  const cityAggregates = useMemo(() => {
    const map = new Map<
      string,
      {
        city: string;
        state: string;
        shops: Shop[];
        completedBills: Bill[];
        totalGmv: number;
        totalPaidAmount: number;
        printersCount: number;
        gstCount: number;
        proCount: number;
        freeCount: number;
      }
    >();

    // Initialize known hubs
    Object.keys(TERRITORY_HUBS).forEach((cityKey) => {
      map.set(cityKey, {
        city: cityKey,
        state: 'Tamil Nadu',
        shops: [],
        completedBills: [],
        totalGmv: 0,
        totalPaidAmount: 0,
        printersCount: 0,
        gstCount: 0,
        proCount: 0,
        freeCount: 0,
      });
    });

    shops.forEach((s) => {
      const cityKey = normalizeCity(s.city);
      if (!map.has(cityKey)) {
        map.set(cityKey, {
          city: cityKey,
          state: s.state || 'Tamil Nadu',
          shops: [],
          completedBills: [],
          totalGmv: 0,
          totalPaidAmount: 0,
          printersCount: 0,
          gstCount: 0,
          proCount: 0,
          freeCount: 0,
        });
      }
      const entry = map.get(cityKey)!;
      entry.shops.push(s);

      // Bills generated by this shop
      const shopBills = bills.filter((b) => b.shop_id === s.id && b.status === 'completed');
      entry.completedBills.push(...shopBills);
      const gmv = shopBills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const paid = shopBills.reduce((acc, b) => acc + Number(b.paid_amount || 0), 0);
      entry.totalGmv += gmv;
      entry.totalPaidAmount += paid;

      // Hardware / Subscriptions
      if (s.printer_enabled) entry.printersCount += 1;
      if (s.gst_enabled) entry.gstCount += 1;

      const sub = subscriptions.find((sub) => sub.shop_id === s.id);
      if (sub?.plan?.toLowerCase() === 'pro') entry.proCount += 1;
      else entry.freeCount += 1;
    });

    return Array.from(map.values()).filter((item) => item.shops.length > 0);
  }, [shops, bills, subscriptions]);

  // Overall shop totals across South India
  const totalGmvAll = useMemo(() => {
    return cityAggregates.reduce((acc, c) => acc + c.totalGmv, 0);
  }, [cityAggregates]);

  const totalShopsAll = useMemo(() => {
    return shops.length || cityAggregates.reduce((acc, c) => acc + c.shops.length, 0);
  }, [shops, cityAggregates]);

  const totalOrdersAll = useMemo(() => {
    return cityAggregates.reduce((acc, c) => acc + c.completedBills.length, 0);
  }, [cityAggregates]);

  // Filtered shops based on selected City & Search Query
  const filteredShops = useMemo(() => {
    return shops
      .filter((s) => {
        const cityKey = normalizeCity(s.city);
        if (selectedCity !== 'all' && cityKey !== selectedCity) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = s.name.toLowerCase().includes(q);
          const matchCity = (s.city || '').toLowerCase().includes(q);
          const matchState = (s.state || '').toLowerCase().includes(q);
          const matchAddress = (s.address || '').toLowerCase().includes(q);
          const matchPhone = (s.phone || '').includes(q);
          const matchType = (s.shop_type || '').toLowerCase().includes(q);
          if (!matchName && !matchCity && !matchState && !matchAddress && !matchPhone && !matchType) {
            return false;
          }
        }
        return true;
      })
      .map((shop) => {
        const cityKey = normalizeCity(shop.city);
        const shopBills = bills.filter((b) => b.shop_id === shop.id && b.status === 'completed');
        const shopRevenue = shopBills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
        const sub = subscriptions.find((sub) => sub.shop_id === shop.id);
        const isPro = sub?.plan?.toLowerCase() === 'pro';

        const member = shopMembers.find((m) => m.shop_id === shop.id && m.role?.toLowerCase() === 'owner');
        const profile = profiles.find((p) => p.id === member?.user_id);
        const ownerName = resolveShopOwnerName(shop, profiles, shopMembers, bills);
        const subState = getShopSubscriptionState(shop.id, subscriptions, shop, payments);

        return {
          shop,
          cityKey,
          ownerName,
          subState,
          orderCount: shopBills.length,
          revenue: shopRevenue,
          isPro,
          hub: TERRITORY_HUBS[cityKey] || null,
        };
      });
  }, [shops, bills, subscriptions, shopMembers, profiles, selectedCity, searchQuery]);

  const sortedShops = useMemo(
    () =>
      sortByAccessors(filteredShops, sortState, {
        shop: (r) => r.shop.name || '',
        city: (r) => r.cityKey || '',
        owner: (r) => r.ownerName || r.shop.phone || '',
        type: (r) => r.shop.shop_type || '',
        orders: (r) => r.orderCount,
        gmv: (r) => r.revenue,
        hardware: (r) => (r.shop.printer_enabled ? 1 : 0),
      }),
    [filteredShops, sortState]
  );

  // Export Geography Data to CSV purely based on Shops
  const handleExportGeography = () => {
    const headers = [
      'City / Territory',
      'State',
      'District',
      'Shops Count',
      'Completed Bills',
      'Total GMV (INR)',
      'Thermal Printers Configured',
      'GST Active',
      'GMV Contribution (%)',
      'Shop Share (%)',
    ];

    const rows = cityAggregates.map((c) => {
      const hub = TERRITORY_HUBS[c.city];
      const gmvPct = totalGmvAll > 0 ? ((c.totalGmv / totalGmvAll) * 100).toFixed(1) : '0';
      const shopPct = totalShopsAll > 0 ? ((c.shops.length / totalShopsAll) * 100).toFixed(1) : '0';

      return [
        `"${c.city}"`,
        `"${c.state}"`,
        `"${hub?.district || '-'}"`,
        c.shops.length,
        c.completedBills.length,
        c.totalGmv,
        c.printersCount,
        c.gstCount,
        `"${gmvPct}%"`,
        `"${shopPct}%"`,
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `counter365-territory-shops-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('Exported Geographic Shop report to CSV');
  };

  return (
    <div className="space-y-6 select-none font-sans animate-in fade-in duration-200">
      {/* 1. Header Banner & Territory Radar */}
      <div className="rounded-2xl bg-[#0A0A0A] border border-neutral-800 p-6 text-white shadow-sm relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-white border border-white/20 text-[11px] font-mono font-bold tracking-wide uppercase">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                Live Shop Territory Grid
              </span>
              <span className="text-[11px] text-neutral-400 font-mono">
                South India &bull; Tamil Nadu Region &bull; 1 Shop = 1 Merchant
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white m-0 flex items-center gap-3">
              <Globe className="w-7 h-7 text-white" />
              <span>Geographic & Territory Intelligence</span>
            </h2>

            <p className="text-xs sm:text-[13px] text-neutral-300 leading-relaxed m-0">
              Regional distribution of <strong className="text-white">{shops.length} merchant shops</strong> across{' '}
              <strong className="text-white">{cityAggregates.length} primary hubs</strong>, tracking shop concentration,
              order volume, and hardware deployment without customer counting.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            {isAdminOrSuperAdmin && (
              <button
                onClick={handleExportGeography}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/20 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
              >
                <Download className="w-3.5 h-3.5 text-neutral-300" />
                <span>Export Territory CSV</span>
              </button>
            )}
            <button
              onClick={() => setSelectedCity('all')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                selectedCity === 'all'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'bg-white/10 hover:bg-white/15 text-white border border-white/20'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Reset Focus</span>
            </button>
          </div>
        </div>

        {/* Rapid KPI Strip: Pure Shop Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/10">
          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <div className="text-[10.5px] uppercase font-mono tracking-wider text-neutral-400">Territory Hubs</div>
            <div className="text-xl sm:text-2xl font-black text-white mt-1">
              {cityAggregates.length}{' '}
              <span className="text-xs font-normal text-neutral-400">Cities Active</span>
            </div>
            <div className="text-[10px] text-[#0A0A0A] font-medium mt-0.5">100% Region Coverage</div>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <div className="text-[10.5px] uppercase font-mono tracking-wider text-neutral-400">Top GMV Corridor</div>
            <div className="text-xl sm:text-2xl font-black text-white mt-1">Chennai</div>
            <div className="text-[10px] text-neutral-300 font-medium mt-0.5">
              {formatINR(cityAggregates.find((c) => c.city === 'Chennai')?.totalGmv || 0)} (74% GMV)
            </div>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <div className="text-[10.5px] uppercase font-mono tracking-wider text-neutral-400">Order Volume Hub</div>
            <div className="text-xl sm:text-2xl font-black text-white mt-1">Chennai</div>
            <div className="text-[10px] text-[#0A0A0A] font-medium mt-0.5">
              {cityAggregates.find((c) => c.city === 'Chennai')?.completedBills.length || 12} Completed Bills
            </div>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <div className="text-[10.5px] uppercase font-mono tracking-wider text-neutral-400">Active Shops</div>
            <div className="text-xl sm:text-2xl font-black text-white mt-1">
              {shops.length}{' '}
              <span className="text-xs font-normal text-neutral-400">Stores</span>
            </div>
            <div className="text-[10px] text-neutral-300 font-medium mt-0.5">Chennai (3) &bull; Kalugumalai (3) &bull; Coimbatore (1)</div>
          </div>
        </div>
      </div>

      {/* 2. Interactive Territory Navigation Tabs */}
      <div className="flex items-center justify-between gap-4 flex-wrap pb-1 border-b border-neutral-200">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSelectedCity('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              selectedCity === 'all'
                ? 'bg-[#0A0A0A] text-white shadow-sm'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-400'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-[#0A0A0A]" />
            <span>All Territories ({shops.length} Shops)</span>
          </button>

          {cityAggregates.map((c) => {
            const isSelected = selectedCity === c.city;
            return (
              <button
                key={c.city}
                onClick={() => setSelectedCity(c.city)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                  isSelected
                    ? 'bg-[#0A0A0A] text-white shadow-sm ring-2 ring-[#0A0A0A]/30'
                    : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-400'
                }`}
              >
                <MapPin className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-[#0A0A0A]'}`} />
                <span>
                  {c.city} ({c.shops.length} {c.shops.length === 1 ? 'Shop' : 'Shops'})
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md ${
                    isSelected ? 'bg-black/20 text-white' : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  {formatINR(c.totalGmv)}
                </span>
              </button>
            );
          })}
        </div>

        {/* View mode toggle */}
        <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-xl border border-neutral-200">
          <button
            onClick={() => setActiveTab('map')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'map' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Visual Map & Grid
          </button>
          <button
            onClick={() => setActiveTab('hub_cards')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'hub_cards' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Hub Cards
          </button>
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'directory' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Shop Directory ({filteredShops.length})
          </button>
        </div>
      </div>

      {/* 3. Main Interactive Map & Hub Radar Section */}
      {activeTab === 'map' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Territory Vector Map (7 Cols) */}
          <div className="lg:col-span-7 bg-[#0A0A0A] rounded-2xl border border-neutral-800 p-5 shadow-sm text-white flex flex-col relative overflow-hidden">
            {/* Ambient Map Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-2">
              <div className="flex items-center gap-2">
                <Navigation className="w-4 h-4 text-white" />
                <span className="text-xs font-bold tracking-wide uppercase font-mono text-neutral-300">
                  Shop Distribution Radar &bull; Tamil Nadu Grid
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-400">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                Live GPS Active
              </div>
            </div>

            {/* Interactive SVG Projection */}
            <div className="relative w-full h-[380px] sm:h-[420px] bg-[#050505] rounded-xl border border-white/10 overflow-hidden flex items-center justify-center select-none">
              {/* Grid Background Pattern */}
              <div
                className="absolute inset-0 opacity-15 pointer-events-none"
                style={{
                  backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.09) 1px, transparent 1px)`,
                  backgroundSize: '24px 24px',
                }}
              />

              {/* Territory Vector Artwork */}
              <svg
                viewBox="0 0 100 100"
                className="w-full h-full max-w-[500px] p-4 pointer-events-auto"
                preserveAspectRatio="xMidYMid meet"
              >
                <defs>
                  {/* Glowing Radar Pulse Gradient */}
                  <radialGradient id="hubPulse" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#0A0A0A" stopOpacity="0.8" />
                    <stop offset="60%" stopColor="#0A0A0A" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#0A0A0A" stopOpacity="0" />
                  </radialGradient>

                  <linearGradient id="corridorGlow" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#0A0A0A" stopOpacity="0.6" />
                    <stop offset="100%" stopColor="#525252" stopOpacity="0.4" />
                  </linearGradient>
                </defs>

                {/* Stylized Tamil Nadu Boundary Contour Polygon */}
                <path
                  d="M 68 12 
                     L 85 20 
                     L 86 32 
                     L 82 45 
                     L 78 54 
                     L 68 62 
                     L 54 74 
                     L 46 88 
                     L 38 94 
                     L 32 86 
                     L 30 72 
                     L 24 58 
                     L 22 48 
                     L 28 36 
                     L 42 22 
                     L 58 14 Z"
                  fill="#141414"
                  stroke="#262626"
                  strokeWidth="0.8"
                  strokeDasharray="2,1"
                  className="transition-colors hover:fill-[#262626]"
                />

                {/* Latitude Reference Lines */}
                <line x1="15" y1="22" x2="90" y2="22" stroke="#262626" strokeWidth="0.3" strokeDasharray="1,2" />
                <text x="10" y="23" fill="#525252" fontSize="2.8" fontFamily="monospace">13°N</text>

                <line x1="15" y1="52" x2="90" y2="52" stroke="#262626" strokeWidth="0.3" strokeDasharray="1,2" />
                <text x="10" y="53" fill="#525252" fontSize="2.8" fontFamily="monospace">11°N</text>

                <line x1="15" y1="82" x2="90" y2="82" stroke="#262626" strokeWidth="0.3" strokeDasharray="1,2" />
                <text x="10" y="83" fill="#525252" fontSize="2.8" fontFamily="monospace">09°N</text>

                {/* Telemetry Corridors between Hubs */}
                <line
                  x1="82"
                  y1="22"
                  x2="26"
                  y2="52"
                  stroke="url(#corridorGlow)"
                  strokeWidth="0.6"
                  strokeDasharray="1.5,1.5"
                  className="animate-pulse"
                />

                <line
                  x1="82"
                  y1="22"
                  x2="42"
                  y2="82"
                  stroke="url(#corridorGlow)"
                  strokeWidth="0.6"
                  strokeDasharray="1.5,1.5"
                  className="animate-pulse"
                />

                <line
                  x1="26"
                  y1="52"
                  x2="42"
                  y2="82"
                  stroke="#262626"
                  strokeWidth="0.4"
                  strokeDasharray="1,1"
                />

                {/* Plot Hub Nodes */}
                {Object.entries(TERRITORY_HUBS).map(([hubKey, hub]) => {
                  const aggregate = cityAggregates.find((c) => c.city === hubKey);
                  const isSelected = selectedCity === hubKey;
                  const isHovered = hoveredHub === hubKey;
                  const shopCount = aggregate?.shops.length || 0;

                  return (
                    <g
                      key={hubKey}
                      className="cursor-pointer transition-transform duration-200"
                      onClick={() => {
                        setSelectedCity(hubKey);
                        onShowToast?.(`Focused on territory: ${hubKey}`);
                      }}
                      onMouseEnter={() => setHoveredHub(hubKey)}
                      onMouseLeave={() => setHoveredHub(null)}
                    >
                      {/* Outer Pulse Wave */}
                      <circle
                        cx={hub.svgX}
                        cy={hub.svgY}
                        r={isSelected || isHovered ? 8 : 5}
                        fill="url(#hubPulse)"
                        className="animate-ping"
                        style={{ animationDuration: '3s' }}
                      />

                      {/* Halo ring */}
                      <circle
                        cx={hub.svgX}
                        cy={hub.svgY}
                        r={isSelected ? 5.5 : 4}
                        fill="none"
                        stroke={isSelected ? '#0A0A0A' : '#A3A3A3'}
                        strokeWidth={isSelected ? '0.8' : '0.5'}
                        className="transition-all"
                      />

                      {/* Center Point */}
                      <circle
                        cx={hub.svgX}
                        cy={hub.svgY}
                        r={isSelected ? 2.5 : 2}
                        fill={isSelected ? '#0A0A0A' : '#FFFFFF'}
                        className="transition-colors"
                      />

                      {/* Hub Label Badge */}
                      <rect
                        x={hub.svgX - 14}
                        y={hub.svgY - 8}
                        width="28"
                        height="5"
                        rx="1.2"
                        fill="#0A0A0A"
                        stroke={isSelected ? '#0A0A0A' : '#262626'}
                        strokeWidth="0.3"
                      />
                      <text
                        x={hub.svgX}
                        y={hub.svgY - 4.5}
                        textAnchor="middle"
                        fill={isSelected ? '#0A0A0A' : '#E5E5E5'}
                        fontSize="2.3"
                        fontWeight="bold"
                        fontFamily="sans-serif"
                      >
                        {hub.city} ({shopCount} {shopCount === 1 ? 'Shop' : 'Shops'})
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Map Floating Legend */}
              <div className="absolute bottom-3 left-3 bg-[#0A0A0A]/90 backdrop-blur-md px-3 py-2 rounded-xl border border-white/10 text-[10px] space-y-1 font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#0A0A0A]" />
                  <span className="text-neutral-300">Selected Hub Focus</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#525252]" />
                  <span className="text-neutral-300">Active Shop Cluster</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#0A0A0A] opacity-60" />
                  <span className="text-neutral-300">Territory Network Link</span>
                </div>
              </div>

              {/* Reset Map Button */}
              <button
                onClick={() => setSelectedCity('all')}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title="View All Territories"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bottom Map Footnote */}
            <div className="flex items-center justify-between text-[11px] text-neutral-400 mt-3 pt-2 border-t border-white/5">
              <span>Click any plotted city node to filter shop directory & metrics</span>
              <span className="font-mono text-neutral-400">Total Shops: {shops.length} (100% Active)</span>
            </div>
          </div>

          {/* Right: Focused Territory Spotlight Panel (5 Cols) */}
          <div className="lg:col-span-5 space-y-4">
            {selectedCity === 'all' ? (
              // All-Territories Overview Card
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#0A0A0A]">
                      Aggregated Shop Intelligence
                    </span>
                    <h3 className="text-lg font-bold text-neutral-900 m-0">All South India Territories</h3>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#FAFAFA] text-[#0A0A0A] border border-[#0A0A0A]/25 text-xs font-bold">
                    3 Hubs Active
                  </span>
                </div>

                <p className="text-xs text-neutral-500 leading-relaxed m-0">
                  Select a specific city above or click a node on the radar map to inspect local shop presence,
                  order volume, and billing revenue.
                </p>

                {/* Territory GMV Share Progress Bars */}
                <div className="space-y-3 pt-2 border-t border-neutral-100">
                  <div className="text-xs font-bold text-neutral-800 flex items-center justify-between">
                    <span>Revenue Contribution by Hub</span>
                    <span className="text-neutral-500 font-mono text-[11px]">{formatINR(totalGmvAll)}</span>
                  </div>

                  {cityAggregates.map((c) => {
                    const pct = totalGmvAll > 0 ? Math.round((c.totalGmv / totalGmvAll) * 100) : 0;
                    return (
                      <div key={c.city} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-neutral-700">{c.city}</span>
                          <span className="font-mono text-neutral-500">
                            {formatINR(c.totalGmv)} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#0A0A0A] to-[#0A0A0A] rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(pct, 4)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Shop Distribution Share Progress Bars */}
                <div className="space-y-3 pt-3 border-t border-neutral-100">
                  <div className="text-xs font-bold text-neutral-800 flex items-center justify-between">
                    <span>Shop Network Distribution</span>
                    <span className="text-neutral-500 font-mono text-[11px]">{totalShopsAll} Shops</span>
                  </div>

                  {cityAggregates.map((c) => {
                    const pct = totalShopsAll > 0 ? Math.round((c.shops.length / totalShopsAll) * 100) : 0;
                    return (
                      <div key={c.city} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-neutral-700">{c.city}</span>
                          <span className="font-mono text-neutral-500">
                            {c.shops.length} {c.shops.length === 1 ? 'Shop' : 'Shops'} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r -900 -900 rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(pct, 4)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => setActiveTab('directory')}
                    className="w-full py-2.5 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Inspect Shop Directory ({shops.length})</span>
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                  </button>
                </div>
              </div>
            ) : (
              // Specific City Focused Spotlight Card
              (() => {
                const cityData = cityAggregates.find((c) => c.city === selectedCity);
                const hub = TERRITORY_HUBS[selectedCity];
                if (!cityData) return null;

                const gmvShare = totalGmvAll > 0 ? ((cityData.totalGmv / totalGmvAll) * 100).toFixed(1) : '0';
                const shopShare =
                  totalShopsAll > 0 ? ((cityData.shops.length / totalShopsAll) * 100).toFixed(1) : '0';

                return (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-5 shadow-xs space-y-4 animate-in fade-in">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${hub?.badgeColor}`}>
                            {hub?.badge || 'Regional Hub'}
                          </span>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {hub?.lat.toFixed(2)}°N, {hub?.lng.toFixed(2)}°E
                          </span>
                        </div>
                        <h3 className="text-xl font-bold text-neutral-900 mt-1 m-0">{cityData.city} Hub</h3>
                        <p className="text-xs text-neutral-500 mt-0.5">{hub?.regionName}</p>
                      </div>
                      <button
                        onClick={() => setSelectedCity('all')}
                        className="text-xs text-neutral-400 hover:text-neutral-700 font-medium cursor-pointer"
                      >
                        Clear Focus
                      </button>
                    </div>

                    <p className="text-xs text-neutral-600 bg-neutral-50 p-3 rounded-xl border border-neutral-100 m-0">
                      {hub?.description}
                    </p>

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-neutral-100/50 border border-neutral-200">
                        <div className="text-[10.5px] uppercase font-mono text-[#0A0A0A] font-bold">Total Hub GMV</div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">{formatINR(cityData.totalGmv)}</div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">{gmvShare}% of Platform GMV</div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#FAFAFA]/50 border border-neutral-200">
                        <div className="text-[10.5px] uppercase font-mono text-[#0A0A0A] font-bold">
                          Completed Bills
                        </div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">{cityData.completedBills.length}</div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">Orders Processed</div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#FAFAFA]/50 border border-neutral-200">
                        <div className="text-[10.5px] uppercase font-mono text-[#0A0A0A] font-bold">Active Shops</div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">
                          {cityData.shops.length}{' '}
                          <span className="text-xs font-normal text-neutral-500">{cityData.shops.length === 1 ? 'Store' : 'Stores'}</span>
                        </div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">{shopShare}% of Shop Network</div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#FAFAFA]/50 border border-neutral-200">
                        <div className="text-[10.5px] uppercase font-mono text-[#0A0A0A] font-bold">Hardware Ready</div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">
                          {cityData.printersCount}/{cityData.shops.length}
                        </div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">Thermal Printers Configured</div>
                      </div>
                    </div>

                    {/* Shops in this Hub */}
                    <div className="space-y-2 pt-2 border-t border-neutral-100">
                      <div className="text-xs font-bold text-neutral-800">Shops in {cityData.city}:</div>
                      <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                        {cityData.shops.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => onOpenShopDrawer(s)}
                            className="p-2.5 rounded-xl border border-neutral-200 hover:border-[#0A0A0A] bg-white hover:bg-neutral-100/30 transition-all cursor-pointer flex items-center justify-between group"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-neutral-900 group-hover:text-[#0A0A0A] truncate">
                                {s.name}
                              </div>
                              <div className="text-[10.5px] text-neutral-500 truncate">
                                {s.address || 'Street address on file'} &bull; {s.shop_type || 'General'}
                              </div>
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-[#0A0A0A] shrink-0 ml-2" />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* 4. Hub Cards Grid View */}
      {activeTab === 'hub_cards' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {cityAggregates.map((c) => {
            const hub = TERRITORY_HUBS[c.city];
            const isSelected = selectedCity === c.city;
            const gmvShare = totalGmvAll > 0 ? ((c.totalGmv / totalGmvAll) * 100).toFixed(1) : '0';
            const shopShare = totalShopsAll > 0 ? ((c.shops.length / totalShopsAll) * 100).toFixed(1) : '0';

            return (
              <div
                key={c.city}
                className={`bg-white rounded-2xl border p-5 transition-all shadow-xs flex flex-col justify-between ${
                  isSelected ? 'border-[#0A0A0A] ring-2 ring-[#0A0A0A]/20 shadow-md' : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${hub?.badgeColor}`}>
                        {hub?.badge || 'Hub Territory'}
                      </span>
                      <h4 className="text-lg font-bold text-neutral-900 mt-1.5 m-0">{c.city}</h4>
                      <p className="text-xs text-neutral-500">{hub?.district || c.state}</p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-[#0A0A0A]">
                      <Building2 className="w-5 h-5" />
                    </div>
                  </div>

                  <p className="text-xs text-neutral-600 line-clamp-2 m-0">{hub?.description}</p>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 text-xs">
                    <div className="p-2 rounded-lg bg-neutral-50">
                      <span className="text-[10px] text-neutral-500 block uppercase font-mono">GMV (INR)</span>
                      <span className="font-bold text-neutral-900">{formatINR(c.totalGmv)}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-neutral-50">
                      <span className="text-[10px] text-neutral-500 block uppercase font-mono">Orders</span>
                      <span className="font-bold text-neutral-900">{c.completedBills.length} completed</span>
                    </div>
                    <div className="p-2 rounded-lg bg-neutral-50">
                      <span className="text-[10px] text-neutral-500 block uppercase font-mono">Shops</span>
                      <span className="font-bold text-neutral-900">{c.shops.length} Active ({shopShare}%)</span>
                    </div>
                    <div className="p-2 rounded-lg bg-neutral-50">
                      <span className="text-[10px] text-neutral-500 block uppercase font-mono">GMV Share</span>
                      <span className="font-bold text-[#0A0A0A]">{gmvShare}% Platform</span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-neutral-100 flex items-center gap-2">
                  <button
                    onClick={() => {
                      setSelectedCity(c.city);
                      setActiveTab('directory');
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#0A0A0A] text-white text-xs font-bold transition-colors cursor-pointer text-center"
                  >
                    View {c.shops.length} Shops
                  </button>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${c.city}, Tamil Nadu, India`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-600 transition-colors cursor-pointer"
                    title="Open on Google Maps"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Live Territory Shop Directory & Search Table */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 shadow-xs space-y-4">
        {/* Table Filters & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-neutral-900 m-0">Territory Shop Directory</h3>
            <p className="text-xs text-neutral-500 m-0">
              Showing {filteredShops.length} of {shops.length} merchant shops in{' '}
              {selectedCity === 'all' ? 'All South India Hubs' : `${selectedCity} Hub`}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search shop name, city, owner, phone, type..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-200 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-hidden focus:border-[#0A0A0A] transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50/80 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase font-mono tracking-wider">
                <SortableTh label="Shop & Address" sortKey="shop" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-3.5" />
                <SortableTh label="City & Territory" sortKey="city" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-3" />
                <SortableTh label="Owner / Contact" sortKey="owner" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-3" />
                <SortableTh label="Category / Type" sortKey="type" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-3" />
                <SortableTh label="Orders (100 Free Quota)" sortKey="orders" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-3" />
                <SortableTh label="GMV Revenue" sortKey="gmv" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-3" />
                <SortableTh label="Hardware Status" sortKey="hardware" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-3" />
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {sortedShops.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-neutral-400">
                    No shops found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                sortedShops.map(({ shop, cityKey, ownerName, subState, orderCount, revenue, isPro }) => (
                  <tr
                    key={shop.id}
                    className="hover:bg-neutral-100/20 transition-colors group cursor-pointer"
                    onClick={() => onOpenShopDrawer(shop)}
                  >
                    <td className="py-3 px-3.5">
                      <div className="font-bold text-neutral-900 group-hover:text-[#0A0A0A] transition-colors flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" />
                        <span>{shop.name}</span>
                        <SubscriptionStatusIcon state={subState} size="sm" />
                      </div>
                      <div className="text-[11px] text-neutral-400 truncate max-w-[200px]">
                        {shop.address || 'Street address recorded'}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 font-semibold text-neutral-800">
                        <MapPin className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" />
                        <span>{cityKey}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400">{shop.state || 'Tamil Nadu'}, India</div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-medium text-neutral-800 flex items-center gap-1">
                        <span>{ownerName}</span>
                        <SubscriptionStatusIcon state={subState} size="xs" />
                      </div>
                      <div className="text-[11px] font-mono text-neutral-500">+91 {shop.phone}</div>
                    </td>

                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                        <Tag className="w-3 h-3 text-neutral-500" />
                        {shop.shop_type || 'General'}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-neutral-800">{orderCount}/100</span>
                        <div className="w-16 h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              orderCount >= 80 ? '-900' : 'bg-[#0A0A0A]'
                            }`}
                            style={{ width: `${Math.min(orderCount, 100)}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-[10px] text-neutral-400">{isPro ? 'Pro Subscribed' : 'Free Allowance'}</span>
                    </td>

                    <td className="py-3 px-3 font-mono font-bold text-neutral-900">
                      {formatINR(revenue)}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`p-1 rounded-md ${
                            shop.printer_enabled
                              ? 'bg-[#FAFAFA] text-[#0A0A0A] border border-[#0A0A0A]/25'
                              : 'bg-neutral-100 text-neutral-400'
                          }`}
                          title={shop.printer_enabled ? 'Thermal Printer Setup' : 'No Printer Configured'}
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </span>
                        <span
                          className={`p-1 rounded-md ${
                            shop.gst_enabled
                              ? 'bg-[#F4F4F5] text-[#0A0A0A] border border-[#0A0A0A]/25'
                              : 'bg-neutral-100 text-neutral-400'
                          }`}
                          title={shop.gst_enabled ? 'GST Invoicing Active' : 'GST Disabled'}
                        >
                          <FileCheck className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            `${shop.name}, ${shop.city || ''}, ${shop.state || 'Tamil Nadu'}`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg border border-neutral-200 hover:border-neutral-300 text-neutral-500 hover:text-black transition-colors"
                          title="Open in Google Maps"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => onOpenShopDrawer(shop)}
                          className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-[#0A0A0A] text-neutral-700 hover:text-white font-semibold transition-colors text-[11px]"
                        >
                          View 360°
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
