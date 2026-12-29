'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ExternalLink,
  Globe,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
  Users,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface GAAnalyticsPayload {
  success: boolean;
  period: string;
  gtmId: string;
  websiteUrl: string;
  firstParty: {
    totalPageviews: number;
    uniqueVisitors: number;
    uniqueSessions: number;
    todayPageviews: number;
    todayVisitors: number;
    botHitsFiltered: number;
    dailyTrend: Array<{
      dateKey: string;
      label: string;
      pageviews: number;
      visitors: number;
    }>;
    topPages: Array<{ pagePath: string; views: number; uniqueVisitors: number }>;
    topSources: Array<{ source: string; views: number; uniqueVisitors: number }>;
    topLocations: Array<{
      label: string;
      city: string;
      country: string;
      views: number;
      uniqueVisitors: number;
    }>;
    devices: Array<{ label: string; views: number; uniqueVisitors: number }>;
    browsers: Array<{ label: string; views: number; uniqueVisitors: number }>;
    recentVisits: Array<{
      id: string;
      visitorId: string;
      sessionId: string;
      pagePath: string;
      pageTitle: string | null;
      source: string;
      utmCampaign: string | null;
      city: string | null;
      region: string | null;
      country: string | null;
      deviceType: string;
      os: string;
      browser: string;
      shopId: string | null;
      shopName: string | null;
      createdAt: string;
    }>;
  };
  ga4: {
    configured: boolean;
    propertyId: string | null;
    error: string | null;
    summary: {
      activeUsers: number;
      sessions: number;
      pageViews: number;
      bounceRatePct: number;
      avgSessionSeconds: number;
    } | null;
    topPages: Array<{ path: string; views: number; users: number }>;
    countries: Array<{ country: string; users: number; sessions: number }>;
    sources: Array<{ source: string; sessions: number; users: number }>;
  };
}

interface GAAnalyticsViewProps {
  onShowToast?: (msg: string) => void;
}

type PeriodOption = 'today' | '7d' | '30d' | '90d' | 'all';

function formatIstDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return '—';
  }
}

export function GAAnalyticsView({ onShowToast }: GAAnalyticsViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [period, setPeriod] = useState<PeriodOption>('30d');
  const [data, setData] = useState<GAAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const loadAnalytics = useCallback(
    async (silent = false) => {
      try {
        if (silent) setRefreshing(true);
        else setLoading(true);
        setError(null);

        const res = await fetch(`/api/admin/ga-analytics?period=${period}`, {
          cache: 'no-store',
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        setData(json);
        if (silent) onShowToast?.('GA Analytics refreshed');
      } catch (err: any) {
        setError(err?.message || 'Failed to load GA Analytics');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period, onShowToast]
  );

  useEffect(() => {
    void loadAnalytics(false);
  }, [loadAnalytics]);

  const filteredVisits = useMemo(() => {
    const rows = data?.firstParty.recentVisits || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.pagePath.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q) ||
        (r.country || '').toLowerCase().includes(q) ||
        (r.shopName || '').toLowerCase().includes(q) ||
        r.browser.toLowerCase().includes(q) ||
        r.visitorId.toLowerCase().includes(q)
    );
  }, [data?.firstParty.recentVisits, searchQuery]);

  const handleExportCsv = () => {
    if (!filteredVisits.length) return;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const headers = [
      'Time (IST)',
      'Visitor ID',
      'Page Path',
      'Source',
      'Campaign',
      'City',
      'Country',
      'Device',
      'OS',
      'Browser',
      'Signed-in Shop',
    ];
    const csvRows = filteredVisits.map((r) =>
      [
        formatIstDateTime(r.createdAt),
        r.visitorId,
        r.pagePath,
        r.source,
        r.utmCampaign || '',
        r.city || '',
        r.country || '',
        r.deviceType,
        r.os,
        r.browser,
        r.shopName || '',
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...csvRows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `counter365-ga-visitors-${period}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.('Exported website visitor report CSV');
  };

  const fp = data?.firstParty;
  const ga4 = data?.ga4;
  const maxDailyViews = Math.max(1, ...(fp?.dailyTrend || []).map((d) => d.pageviews));

  return (
    <div className="text-black space-y-5 pb-12 font-sans">
      {/* 1. Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-black m-0">GA Analytics</h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Live website visitor tracking on counter365.tecstellar.com · Tag{' '}
            <span className="font-mono font-semibold text-neutral-800">GTM-TFR7DBFF</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-neutral-100 p-1 rounded-lg border border-neutral-200 gap-0.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  period === opt.id
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-black'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics(true)}
            disabled={loading || refreshing}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing || loading ? 'animate-spin' : ''}`} />
          </button>

          {isAdminOrSuperAdmin && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!filteredVisits.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          <a
            href="https://analytics.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-black text-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-800 transition-colors"
          >
            <span>Google Analytics</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      {/* 2. Tag & GA4 Connection Status Banner */}
      <div className="rounded-xl border border-neutral-200 bg-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-900 text-white">
              GTM-TFR7DBFF Active
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200">
              {ga4?.configured
                ? ga4.error
                  ? `GA4 API Error (${ga4.propertyId})`
                  : `GA4 Data API Connected · Property #${ga4.propertyId}`
                : 'First-Party Web Telemetry Active'}
            </span>
          </div>
          <p className="text-xs text-neutral-600 m-0">
            {ga4?.configured
              ? ga4.error
                ? `GA4 Data API error: ${ga4.error}`
                : 'Synced with Google Analytics Data API v1 + live Counter365 website visitor stream.'
              : 'Tracking real Counter365 website visitors live in this dashboard. To also sync official Google Analytics reports here, add GA4_PROPERTY_ID and GA4_SERVICE_ACCOUNT_JSON in Vercel environment settings.'}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-neutral-300 bg-neutral-50 p-4 text-xs text-neutral-900">
          Error loading analytics: {error}
        </div>
      )}

      {/* 3. KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Unique visitors</span>
            <Users className="w-4 h-4 text-neutral-700" />
          </div>
          <div className="text-3xl font-bold text-black mt-1 tabular-nums">
            {(fp?.uniqueVisitors ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {fp?.todayVisitors ?? 0} visited today
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Total pageviews</span>
            <Eye className="w-4 h-4 text-neutral-700" />
          </div>
          <div className="text-3xl font-bold text-black mt-1 tabular-nums">
            {(fp?.totalPageviews ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {fp?.todayPageviews ?? 0} views today
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Web sessions</span>
            <Activity className="w-4 h-4 text-neutral-700" />
          </div>
          <div className="text-3xl font-bold text-black mt-1 tabular-nums">
            {(fp?.uniqueSessions ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {fp?.botHitsFiltered ?? 0} bot hits filtered
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>{ga4?.summary ? 'GA4 Active Users' : 'Top traffic source'}</span>
            <Globe className="w-4 h-4 text-neutral-700" />
          </div>
          <div className="text-3xl font-bold text-black mt-1 tabular-nums truncate">
            {ga4?.summary
              ? ga4.summary.activeUsers.toLocaleString('en-IN')
              : fp?.topSources?.[0]?.source || 'Direct'}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 truncate">
            {ga4?.summary
              ? `Bounce ${ga4.summary.bounceRatePct}% · ${ga4.summary.sessions} sessions`
              : fp?.topSources?.[0]
              ? `${fp.topSources[0].views} views (${fp.topSources[0].uniqueVisitors} visitors)`
              : 'Waiting for website visits'}
          </div>
        </div>
      </section>

      {/* 4. Daily Traffic Trend */}
      <section className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-black m-0">Daily website traffic (IST)</h2>
            <p className="text-[11px] text-neutral-500 m-0">
              Pageviews and unique visitors over the last 14 active days
            </p>
          </div>
        </div>

        {!fp?.dailyTrend?.length ? (
          <p className="text-xs text-neutral-500 py-6 text-center m-0">
            No website visits recorded yet in this period. Deploy Counter365-Web to begin logging live traffic.
          </p>
        ) : (
          <ol className="flex items-end gap-2 h-36 list-none p-0 m-0 pt-4">
            {fp.dailyTrend.map((d) => {
              const barPct = Math.max(8, Math.round((d.pageviews / maxDailyViews) * 72));
              return (
                <li
                  key={d.dateKey}
                  title={`${d.label}: ${d.pageviews} views, ${d.visitors} visitors`}
                  className="flex-1 min-w-0 h-full flex flex-col justify-end items-center"
                >
                  <span className="text-[10px] font-semibold tabular-nums text-neutral-700 mb-1">
                    {d.pageviews}
                  </span>
                  <span
                    aria-hidden
                    className="w-full max-w-10 rounded-t bg-neutral-900"
                    style={{ height: `${barPct}%` }}
                  />
                  <span className="text-[10px] text-neutral-600 border-t border-neutral-200 w-full text-center pt-1 mt-1 truncate">
                    {d.label}
                  </span>
                  <span className="text-[9.5px] text-neutral-400">{d.visitors}u</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* 5. Breakdown Grid: Pages, Sources, Locations, Devices */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Top Pages */}
        <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50/70">
            <h3 className="text-xs font-bold text-black m-0">Top visited pages</h3>
          </div>
          <div className="divide-y divide-neutral-100">
            {(fp?.topPages?.length || 0) === 0 ? (
              <p className="p-4 text-xs text-neutral-500 m-0">No page views yet.</p>
            ) : (
              fp!.topPages.map((p) => (
                <div key={p.pagePath} className="px-4 py-2.5 flex items-center justify-between text-xs gap-2">
                  <span className="font-mono text-neutral-900 truncate">{p.pagePath}</span>
                  <span className="text-neutral-600 tabular-nums shrink-0">
                    <strong>{p.views}</strong> views · {p.uniqueVisitors} visitors
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Traffic Sources */}
        <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50/70">
            <h3 className="text-xs font-bold text-black m-0">Traffic sources &amp; referrers</h3>
          </div>
          <div className="divide-y divide-neutral-100">
            {(fp?.topSources?.length || 0) === 0 ? (
              <p className="p-4 text-xs text-neutral-500 m-0">No referrers recorded yet.</p>
            ) : (
              fp!.topSources.map((s) => (
                <div key={s.source} className="px-4 py-2.5 flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-neutral-900 truncate">{s.source}</span>
                  <span className="text-neutral-600 tabular-nums shrink-0">
                    <strong>{s.views}</strong> views · {s.uniqueVisitors} visitors
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Locations */}
        <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50/70">
            <h3 className="text-xs font-bold text-black m-0">Visitor locations (City / Country)</h3>
          </div>
          <div className="divide-y divide-neutral-100">
            {(fp?.topLocations?.length || 0) === 0 ? (
              <p className="p-4 text-xs text-neutral-500 m-0">No location data recorded yet.</p>
            ) : (
              fp!.topLocations.map((loc) => (
                <div key={loc.label} className="px-4 py-2.5 flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-neutral-900 truncate">{loc.label}</span>
                  <span className="text-neutral-600 tabular-nums shrink-0">
                    <strong>{loc.views}</strong> views · {loc.uniqueVisitors} visitors
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Devices & Browsers */}
        <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50/70">
            <h3 className="text-xs font-bold text-black m-0">Devices &amp; browsers</h3>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {(fp?.devices || []).map((dev) => (
                <span
                  key={dev.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 bg-neutral-50 text-xs"
                >
                  {dev.label === 'Mobile' ? (
                    <Smartphone className="w-3.5 h-3.5 text-neutral-700" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5 text-neutral-700" />
                  )}
                  <span className="font-semibold">{dev.label}</span>
                  <span className="text-neutral-500 tabular-nums">
                    ({dev.uniqueVisitors}u / {dev.views}v)
                  </span>
                </span>
              ))}
              {(!fp?.devices || fp.devices.length === 0) && (
                <span className="text-xs text-neutral-500">No device metrics yet.</span>
              )}
            </div>
            {(fp?.browsers?.length || 0) > 0 && (
              <div className="pt-2 border-t border-neutral-100 divide-y divide-neutral-100">
                {fp!.browsers.map((b) => (
                  <div key={b.label} className="py-1.5 flex items-center justify-between text-xs">
                    <span className="text-neutral-800">{b.label}</span>
                    <span className="text-neutral-600 tabular-nums">
                      {b.views} views · {b.uniqueVisitors} visitors
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6. Live Recent Visitors Table */}
      <section className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-neutral-50/70">
          <div>
            <h3 className="text-xs font-bold text-black m-0">
              Recent website visitors ({filteredVisits.length})
            </h3>
            <p className="text-[11px] text-neutral-500 m-0">
              Real-time stream of visitors opening counter365.tecstellar.com
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search page, city, source, shop..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-md bg-white focus:outline-none focus:border-black"
            />
          </div>
        </div>

        {filteredVisits.length === 0 ? (
          <p className="p-6 text-xs text-neutral-500 text-center m-0">
            No website visitor records found for this filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Time (IST)</th>
                  <th className="px-3 py-2.5 font-semibold">Visitor</th>
                  <th className="px-3 py-2.5 font-semibold">Page visited</th>
                  <th className="px-3 py-2.5 font-semibold">Source / UTM</th>
                  <th className="px-3 py-2.5 font-semibold">Location</th>
                  <th className="px-3 py-2.5 font-semibold">Device</th>
                  <th className="px-4 py-2.5 font-semibold">Shop (if signed in)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredVisits.slice(0, 60).map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-50/70">
                    <td className="px-4 py-2.5 whitespace-nowrap text-neutral-600">
                      {formatIstDateTime(row.createdAt)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-800">
                      {row.visitorId.slice(0, 12)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-900">{row.pagePath}</td>
                    <td className="px-3 py-2.5 text-neutral-700">
                      <span>{row.source}</span>
                      {row.utmCampaign && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700">
                          {row.utmCampaign}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-600">
                      {[row.city, row.country].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-600 whitespace-nowrap">
                      {row.deviceType} · {row.browser} ({row.os})
                    </td>
                    <td className="px-4 py-2.5 text-neutral-800 font-medium">
                      {row.shopName || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
