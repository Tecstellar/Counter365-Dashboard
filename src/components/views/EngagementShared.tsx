'use client';

import React, { useMemo, useState } from 'react';
import {
  EngagementAudienceSegment,
  EngagementFilterMerchant,
  EngagementKpis,
} from '../../lib/engagementApi';
import { Search, Users, Bell, Sparkles, Activity } from 'lucide-react';

export const AUDIENCE_OPTIONS: Array<{
  value: EngagementAudienceSegment;
  label: string;
  helper: string;
}> = [
  {
    value: 'all',
    label: 'All users',
    helper: 'Every registered user/account',
  },
  {
    value: 'active_7d',
    label: 'Active users',
    helper: 'Opened the app in the last 7 days',
  },
  {
    value: 'inactive_7d',
    label: 'Inactive 7d',
    helper: 'No app open in the last 7 days',
  },
  {
    value: 'no_orders',
    label: 'No orders yet',
    helper: 'Zero bills created in this app',
  },
  {
    value: 'has_orders',
    label: 'Has created orders',
    helper: 'Completed core billing activity in this app',
  },
  {
    value: 'active_today',
    label: 'Active today',
    helper: 'App activity today',
  },
  {
    value: 'individual',
    label: 'Individual user',
    helper: 'One specific user/account',
  },
];

export function getAudienceLabel(segment: string): string {
  const found = AUDIENCE_OPTIONS.find((opt) => opt.value === segment);
  return found ? found.label : 'All users';
}

export function getAudienceHelper(segment: string): string {
  const found = AUDIENCE_OPTIONS.find((opt) => opt.value === segment);
  return found ? found.helper : '';
}

export function formatEngagementDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toLocalDateTimeInputValue(dateOrIso?: string | Date | null): string {
  const d = dateOrIso ? new Date(dateOrIso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function AudienceTargetingFields({
  audience,
  targetShopId,
  targetState,
  targetCity,
  states,
  cities,
  stateCityMap,
  merchants,
  onChangeShopId,
  onChangeState,
  onChangeCity,
}: {
  audience: EngagementAudienceSegment;
  targetShopId: string;
  targetState: string;
  targetCity: string;
  states: string[];
  cities: string[];
  stateCityMap?: Record<string, string[]>;
  merchants: EngagementFilterMerchant[];
  onChangeShopId: (val: string) => void;
  onChangeState: (val: string) => void;
  onChangeCity: (val: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return merchants.slice(0, 100);
    return merchants
      .filter(
        (m) =>
          (m.phone || '').toLowerCase().includes(q) ||
          (m.businessName || '').toLowerCase().includes(q) ||
          (m.ownerName || '').toLowerCase().includes(q)
      )
      .slice(0, 100);
  }, [merchants, searchQuery]);

  const availableCities = useMemo(() => {
    if (!targetState || targetState === 'all') return cities;
    if (stateCityMap && Array.isArray(stateCityMap[targetState])) {
      return stateCityMap[targetState];
    }
    const matching = new Set<string>();
    merchants.forEach((m) => {
      if (m.state === targetState && m.city) matching.add(m.city);
    });
    return Array.from(matching).sort((a, b) => a.localeCompare(b));
  }, [cities, merchants, stateCityMap, targetState]);

  if (audience === 'individual') {
    return (
      <div className="space-y-2.5 rounded-xl border border-line bg-page p-3 min-w-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Type mobile number / name to search..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
          />
        </div>
        <div>
          <select
            value={targetShopId}
            onChange={(e) => onChangeShopId(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
          >
            <option value="">
              Select user/account ({filteredMerchants.length} matching)
            </option>
            {filteredMerchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.phone || 'No Phone'} — {m.businessName}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
      <div className="min-w-0">
        <label className="block text-[11px] font-medium text-muted mb-1">
          State (Optional)
        </label>
        <select
          value={targetState || 'all'}
          onChange={(e) => {
            onChangeState(e.target.value);
            onChangeCity('all');
          }}
          className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
        >
          <option value="all">All States</option>
          {states.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0">
        <label className="block text-[11px] font-medium text-muted mb-1">
          City (Optional)
        </label>
        <select
          value={targetCity || 'all'}
          onChange={(e) => onChangeCity(e.target.value)}
          className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
        >
          <option value="all">All Cities</option>
          {availableCities.map((ct) => (
            <option key={ct} value={ct}>
              {ct}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function EngagementKpiCards({ kpis }: { kpis: EngagementKpis }) {
  return (
    <div className="space-y-3 min-w-0">
      {/* 4 Primary Monochrome KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-line rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Live In-App Pop-ups
            </p>
            <p className="text-2xl font-bold text-ink mt-1">{kpis.livePopups}</p>
            <p className="text-[11px] text-muted mt-0.5">{kpis.totalPopups} total configured</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-page border border-line flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-ink" />
          </div>
        </div>

        <div className="bg-white border border-line rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Push Broadcast
            </p>
            <p className="text-2xl font-bold text-ink mt-1">{kpis.pushBroadcasts}</p>
            <p className="text-[11px] text-muted mt-0.5">
              {kpis.scheduledBroadcasts} scheduled pending
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-page border border-line flex items-center justify-center">
            <Bell className="w-4 h-4 text-ink" />
          </div>
        </div>

        <div className="bg-white border border-line rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Registered Users
            </p>
            <p className="text-2xl font-bold text-ink mt-1">
              {kpis.registeredMerchants.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-muted mt-0.5">Active Counter365 accounts</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-page border border-line flex items-center justify-center">
            <Users className="w-4 h-4 text-ink" />
          </div>
        </div>

        <div className="bg-white border border-line rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              FCM Active Devices
            </p>
            <p className="text-2xl font-bold text-ink mt-1">
              {kpis.fcmActiveDevices.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-muted mt-0.5">
              {kpis.pushReachRate}% push reach · {kpis.withoutPushTokenCount} no token
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-page border border-line flex items-center justify-center">
            <Activity className="w-4 h-4 text-ink" />
          </div>
        </div>
      </div>

      {/* 4 Compact Snapshot Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-line rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted">App WAU / MAU</span>
          <span className="text-xs font-bold text-ink">
            {kpis.wau} / {kpis.mau}
          </span>
        </div>
        <div className="bg-white border border-line rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted">Inactive App 7d+</span>
          <span className="text-xs font-bold text-ink">{kpis.inactive7dCount}</span>
        </div>
        <div className="bg-white border border-line rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted">Zero Orders</span>
          <span className="text-xs font-bold text-ink">{kpis.zeroOrdersCount}</span>
        </div>
        <div className="bg-white border border-line rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted">Push Taps (Unique / Total)</span>
          <span className="text-xs font-bold text-ink">
            {kpis.totalUniqueOpens} / {kpis.totalPushOpens}
          </span>
        </div>
      </div>
    </div>
  );
}
