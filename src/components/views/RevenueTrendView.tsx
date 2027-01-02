'use client';

import React, { useState, useMemo } from 'react';
import { Subscription, Shop } from '../../types/database';
import { formatINR } from '../../lib/adminData';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';
import { Select } from 'antd';
import { resolveSubscriptionRupees } from '../../constants/subscriptionPricing';
import {
  COUNTER365_LAUNCH_YEAR,
  getAvailableLaunchYears,
  getLaunchBoundedMonthsForYear,
  isActivePaidSubscriptionForRevenue,
  resolveAppLaunchYm,
  toIstDateKeySafe,
  toIstYearMonthSafe,
} from '../../utils/overviewAnalytics';

interface RevenueTrendViewProps {
  subscriptions?: Subscription[];
  shops?: Shop[];
  onShowToast?: (msg: string) => void;
}

type Granularity = 'month' | 'week' | 'day';

export function RevenueTrendView({
  subscriptions = [],
  shops = [],
  onShowToast,
}: RevenueTrendViewProps) {
  // Tab state matching IronDrobe: Month over month | Weekly (in month) | Daily (calendar week)
  const [granularity, setGranularity] = useState<Granularity>('month');
  const launchYm = useMemo(() => resolveAppLaunchYm(shops, subscriptions), [shops, subscriptions]);
  const availableYears = useMemo(() => getAvailableLaunchYears(launchYm), [launchYm]);
  const [selectedYear, setSelectedYear] = useState(() => String(availableYears[0] || COUNTER365_LAUNCH_YEAR));
  const boundedMonthsForYear = useMemo(
    () => getLaunchBoundedMonthsForYear(parseInt(selectedYear, 10) || COUNTER365_LAUNCH_YEAR, launchYm),
    [selectedYear, launchYm]
  );
  const [selectedMonth, setSelectedMonth] = useState(
    () => boundedMonthsForYear[boundedMonthsForYear.length - 1]?.value || '10'
  );
  const [selectedWeek, setSelectedWeek] = useState('W42');
  const [compareMode, setCompareMode] = useState('previous');
  const [sortState, setSortState] = useState<TableSortState | null>(null);

  React.useEffect(() => {
    if (!availableYears.some((y) => String(y) === selectedYear)) {
      setSelectedYear(String(availableYears[0] || COUNTER365_LAUNCH_YEAR));
    }
  }, [availableYears, selectedYear]);

  React.useEffect(() => {
    if (
      boundedMonthsForYear.length > 0 &&
      !boundedMonthsForYear.some((m) => m.value === selectedMonth)
    ) {
      setSelectedMonth(boundedMonthsForYear[boundedMonthsForYear.length - 1].value);
    }
  }, [boundedMonthsForYear, selectedMonth]);

  // Month labels
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  // Helper to extract date timestamp from a subscription
  const getSubDate = (s: Subscription): Date => {
    const raw =
      s.current_period_start ||
      s.subscription_start_at ||
      (s as any).subscription_start_date ||
      s.created_at;
    return raw ? new Date(raw) : new Date();
  };

  // Helper to get subscription amount
  const getSubAmount = (s: Subscription): number => resolveSubscriptionRupees(s);

  // Helper to determine if subscription is real paid Pro subscription
  const isPaidSub = (s: Subscription): boolean => isActivePaidSubscriptionForRevenue(s);

  // 1. Generate periods and revenue data strictly starting from app launch month (Oct 2026+)
  const periodsData = useMemo(() => {
    const yr = parseInt(selectedYear, 10) || COUNTER365_LAUNCH_YEAR;
    const mo = Math.max(0, (parseInt(selectedMonth, 10) || 10) - 1);
    const nowYm = toIstYearMonthSafe(new Date()) || `${yr}-12`;

    if (granularity === 'month') {
      // Month over month strictly from actual launch month (e.g., Oct, Nov, Dec for 2026)
      return boundedMonthsForYear.map((slot) => {
        const monthSubs = subscriptions.filter((s) => {
          if (!isPaidSub(s)) return false;
          const d = getSubDate(s);
          const ym = toIstYearMonthSafe(d);
          return ym === slot.ym;
        });

        const rev = monthSubs.reduce((acc, s) => acc + getSubAmount(s), 0);
        return {
          id: `M${slot.monthIndex + 1}`,
          label: slot.label,
          revenue: rev,
          count: monthSubs.length,
          isCurrent: slot.ym === nowYm,
        };
      });
    }

    if (granularity === 'week') {
      // Weekly in selected month (e.g., Week 1 to Week 5)
      const weeks = [
        { label: 'Week 1', startDay: 1, endDay: 7 },
        { label: 'Week 2', startDay: 8, endDay: 14 },
        { label: 'Week 3', startDay: 15, endDay: 21 },
        { label: 'Week 4', startDay: 22, endDay: 28 },
        { label: 'Week 5', startDay: 29, endDay: 31 },
      ];

      return weeks.map((w) => {
        const weekSubs = subscriptions.filter((s) => {
          if (!isPaidSub(s)) return false;
          const d = getSubDate(s);
          const inMonth = d.getFullYear() === yr && d.getMonth() === mo;
          const day = d.getDate();
          return inMonth && day >= w.startDay && day <= w.endDay;
        });

        const rev = weekSubs.reduce((acc, s) => acc + getSubAmount(s), 0);
        return {
          id: w.label,
          label: w.label,
          revenue: rev,
          count: weekSubs.length,
          isCurrent: false,
        };
      });
    }

    // Daily (calendar week) - Mon to Sun
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const now = new Date();
    const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
    const monday = new Date(now);
    monday.setDate(now.getDate() - currentDayOfWeek);

    return dayNames.map((name, idx) => {
      const targetDate = new Date(monday);
      targetDate.setDate(monday.getDate() + idx);
      const targetStr = toIstDateKeySafe(targetDate);

      const daySubs = subscriptions.filter((s) => {
        if (!isPaidSub(s)) return false;
        const dStr = toIstDateKeySafe(getSubDate(s));
        return dStr === targetStr;
      });

      const rev = daySubs.reduce((acc, s) => acc + getSubAmount(s), 0);
      return {
        id: name,
        label: name,
        revenue: rev,
        count: daySubs.length,
        isCurrent: idx === currentDayOfWeek,
      };
    });
  }, [granularity, selectedYear, selectedMonth, subscriptions, boundedMonthsForYear]);

  // 2. Compute Table Rows with Change and Growth %
  const tableRows = useMemo(() => {
    return periodsData.map((curr, idx) => {
      const prev = idx > 0 ? periodsData[idx - 1] : null;
      let changeVal: number | null = null;
      let growthVal: number | null = null;

      if (prev !== null) {
        changeVal = curr.revenue - prev.revenue;
        if (prev.revenue > 0) {
          growthVal = Math.round((changeVal / prev.revenue) * 100);
        } else if (curr.revenue > 0) {
          growthVal = 100;
        } else {
          growthVal = 0;
        }
      }

      return {
        ...curr,
        changeVal,
        growthVal,
      };
    });
  }, [periodsData]);

  const sortedTableRows = useMemo(() => {
    if (!sortState) return tableRows;
    return sortByAccessors(tableRows, sortState, {
      period: (r) => r.label,
      revenue: (r) => r.revenue,
      change: (r) => r.changeVal ?? Number.NEGATIVE_INFINITY,
      growth: (r) => r.growthVal ?? Number.NEGATIVE_INFINITY,
    });
  }, [tableRows, sortState]);

  // 3. KPI Metrics
  // Total Revenue across periods
  const totalRevenue = useMemo(
    () => periodsData.reduce((acc, p) => acc + p.revenue, 0),
    [periodsData]
  );

  // Latest Period Revenue
  const latestPeriod = useMemo(() => {
    // Pick the current period or the last one with activity
    const activePeriods = periodsData.filter((p) => p.revenue > 0);
    if (activePeriods.length > 0) {
      return activePeriods[activePeriods.length - 1];
    }
    const currentPeriod = periodsData.find((p) => p.isCurrent);
    return currentPeriod || periodsData[periodsData.length - 1];
  }, [periodsData]);

  // Growth vs Previous Period
  const growthVsPrev = useMemo(() => {
    const idx = periodsData.findIndex((p) => p.id === latestPeriod.id);
    if (idx > 0) {
      const prev = periodsData[idx - 1];
      if (prev.revenue > 0) {
        const pct = (((latestPeriod.revenue - prev.revenue) / prev.revenue) * 100).toFixed(1);
        return `${Number(pct) > 0 ? '+' : ''}${pct}%`;
      }
      if (latestPeriod.revenue > 0) return '+100%';
    }
    return '-';
  }, [periodsData, latestPeriod]);

  // Best Period
  const bestPeriod = useMemo(() => {
    const sorted = [...periodsData].sort((a, b) => b.revenue - a.revenue);
    return sorted[0]?.label || 'Oct';
  }, [periodsData]);

  // 4. Smooth SVG Chart Coordinates Generator
  const chartHeight = 240;
  const chartWidth = 900;
  const paddingLeft = 60;
  const paddingRight = 30;
  const paddingTop = 25;
  const paddingBottom = 40;

  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  const maxRevenue = Math.max(...periodsData.map((p) => p.revenue), 10000);

  // Y-axis ticks (e.g. ₹10,000, ₹7,500, ₹5,000, ₹2,500, ₹0)
  const yTicks = [
    { value: maxRevenue, y: paddingTop },
    { value: Math.round(maxRevenue * 0.75), y: paddingTop + innerHeight * 0.25 },
    { value: Math.round(maxRevenue * 0.5), y: paddingTop + innerHeight * 0.5 },
    { value: Math.round(maxRevenue * 0.25), y: paddingTop + innerHeight * 0.75 },
    { value: 0, y: paddingTop + innerHeight },
  ];

  // Coordinates for each point
  const points = useMemo(() => {
    const n = periodsData.length;
    return periodsData.map((p, idx) => {
      const x = paddingLeft + (idx / Math.max(n - 1, 1)) * innerWidth;
      const y = paddingTop + innerHeight - (p.revenue / maxRevenue) * innerHeight;
      return { x, y, ...p };
    });
  }, [periodsData, innerWidth, innerHeight, maxRevenue]);

  // Smooth SVG Bezier Path
  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  }, [points]);

  // Area Path
  const areaPath = useMemo(() => {
    if (!linePath || points.length === 0) return '';
    const lastPoint = points[points.length - 1];
    const firstPoint = points[0];
    const bottomY = paddingTop + innerHeight;
    return `${linePath} L ${lastPoint.x} ${bottomY} L ${firstPoint.x} ${bottomY} Z`;
  }, [linePath, points, innerHeight]);

  // Subtitle matching launch window
  const subtitleText =
    granularity === 'month'
      ? `Month over month — ${boundedMonthsForYear.map((m) => m.label).join(', ')} ${selectedYear} (since Oct 2026 launch)`
      : granularity === 'week'
      ? `Weekly (in month) — ${monthNames[(parseInt(selectedMonth, 10) || 10) - 1]} ${selectedYear}`
      : `Daily (calendar week) — ${selectedWeek} ${selectedYear}`;

  return (
    <div className="space-y-6 font-sans select-none animate-in fade-in duration-150">
      {/* Main Revenue Growth Card Wrapper Matching IronDrobe */}
      <div className="crm-panel p-6 sm:p-8">
        {/* Header Title & Subtitle */}
        <div className="flex flex-col gap-1 mb-6">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] m-0">
            Revenue Growth
          </h1>
          <p className="text-xs text-neutral-500 m-0">
            {subtitleText}
          </p>
        </div>

        {/* Controls Bar: Pill Tabs on Left, Select Dropdowns on Right */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-neutral-100">
          {/* Pill Tabs */}
          <div className="inline-flex p-1 bg-neutral-100 rounded-xl border border-neutral-200/60 w-fit">
            <button
              onClick={() => setGranularity('month')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                granularity === 'month'
                  ? 'bg-white text-neutral-900 font-bold shadow-2xs'
                  : 'text-neutral-500 hover:text-neutral-900 font-medium'
              }`}
            >
              Month over month
            </button>
            <button
              onClick={() => setGranularity('week')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                granularity === 'week'
                  ? 'bg-white text-neutral-900 font-bold shadow-2xs'
                  : 'text-neutral-500 hover:text-neutral-900 font-medium'
              }`}
            >
              Weekly (in month)
            </button>
            <button
              onClick={() => setGranularity('day')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                granularity === 'day'
                  ? 'bg-white text-neutral-900 font-bold shadow-2xs'
                  : 'text-neutral-500 hover:text-neutral-900 font-medium'
              }`}
            >
              Daily (calendar week)
            </button>
          </div>

          {/* Right Select Dropdowns */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Year Dropdown */}
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-400 font-medium mb-0.5">Year</span>
              <Select
                size="small"
                value={selectedYear}
                onChange={(val) => setSelectedYear(val)}
                style={{ minWidth: 85 }}
                options={availableYears.map((y) => ({
                  value: String(y),
                  label: String(y),
                }))}
              />
            </div>

            {/* Month Dropdown */}
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-400 font-medium mb-0.5">Month</span>
              <Select
                size="small"
                value={selectedMonth}
                onChange={(val) => setSelectedMonth(val)}
                disabled={granularity === 'month'}
                style={{ minWidth: 85 }}
                options={boundedMonthsForYear.map((m) => ({
                  value: m.value,
                  label: m.label,
                }))}
              />
            </div>

            {/* Calendar Week Dropdown */}
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-400 font-medium mb-0.5">Calendar week</span>
              <Select
                size="small"
                value={selectedWeek}
                onChange={(val) => setSelectedWeek(val)}
                disabled={granularity !== 'day'}
                style={{ minWidth: 85 }}
                options={['W42', 'W41', 'W40', 'W39'].map((w) => ({ value: w, label: w }))}
              />
            </div>

            {/* Compare Dropdown */}
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-400 font-medium mb-0.5">Compare</span>
              <Select
                size="small"
                value={compareMode}
                onChange={(val) => setCompareMode(val)}
                style={{ minWidth: 145 }}
                options={[
                  { value: 'previous', label: 'Previous period' },
                  { value: 'year', label: 'Previous year' },
                  { value: 'none', label: 'None' },
                ]}
              />
            </div>
          </div>
        </div>

        {/* 4 Metric Cards Matching IronDrobe Layout */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 my-6">
          {/* Total Revenue */}
          <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-200/60 shadow-2xs">
            <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
              Total revenue
            </div>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-[#0A0A0A]">
              {formatINR(totalRevenue)}
            </div>
          </div>

          {/* Latest Period */}
          <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-200/60 shadow-2xs">
            <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
              Latest period
            </div>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-[#0A0A0A]">
              {formatINR(latestPeriod.revenue)}
            </div>
          </div>

          {/* Growth vs Prev */}
          <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-200/60 shadow-2xs">
            <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
              Growth vs prev
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold tracking-tight ${
                growthVsPrev.startsWith('+')
                  ? 'text-[#0A0A0A]'
                  : growthVsPrev.startsWith('-')
                  ? 'text-neutral-800'
                  : 'text-neutral-600'
              }`}
            >
              {growthVsPrev}
            </div>
          </div>

          {/* Best Period */}
          <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-200/60 shadow-2xs">
            <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
              Best period
            </div>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-[#0A0A0A]">
              {bestPeriod}
            </div>
          </div>
        </div>

        {/* Detailed Table (Matching IronDrobe Table Columns: Period, Revenue, Change, Growth %) */}
        <div className="mt-6">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-100 text-[11.5px] font-semibold text-neutral-500">
                  <SortableTh label="Period" sortKey="period" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                  <SortableTh label="Revenue" sortKey="revenue" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-4 text-center sm:text-left" />
                  <SortableTh label="Change" sortKey="change" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="center" className="py-3 px-4" />
                  <SortableTh label="Growth %" sortKey="growth" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" align="right" className="py-3 px-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {sortedTableRows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-50/70 transition-colors">
                    {/* Period */}
                    <td className="py-3 px-4 font-medium text-neutral-800">
                      {row.label}
                    </td>

                    {/* Revenue */}
                    <td className="py-3 px-4 font-mono font-bold text-neutral-900">
                      {formatINR(row.revenue)}
                    </td>

                    {/* Change */}
                    <td className="py-3 px-4 text-center font-mono text-neutral-500">
                      {row.changeVal !== null ? (
                        row.changeVal === 0 ? (
                          '—'
                        ) : row.changeVal > 0 ? (
                          <span className="text-[#0A0A0A] font-semibold">
                            +{formatINR(row.changeVal)}
                          </span>
                        ) : (
                          <span className="text-neutral-800 font-semibold">
                            -{formatINR(Math.abs(row.changeVal))}
                          </span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Growth % */}
                    <td className="py-3 px-4 text-right font-mono text-neutral-500">
                      {row.growthVal !== null ? (
                        row.growthVal === 0 ? (
                          '—'
                        ) : row.growthVal > 0 ? (
                          <span className="text-[#0A0A0A] font-semibold">
                            +{row.growthVal}%
                          </span>
                        ) : (
                          <span className="text-neutral-800 font-semibold">
                            {row.growthVal}%
                          </span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Smooth Area Line Chart Placed at the Bottom (Below all elements) */}
        <div className="w-full overflow-x-auto pt-8 border-t border-neutral-100">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="w-full h-auto min-w-[700px] select-none"
          >
            <defs>
              <linearGradient id="revenueAreaGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0A0A0A" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0A0A0A" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines & Y-Axis Labels */}
            {yTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={paddingLeft}
                  y1={tick.y}
                  x2={chartWidth - paddingRight}
                  y2={tick.y}
                  stroke="#E5E5E5"
                  strokeWidth="1"
                  strokeDasharray={i === yTicks.length - 1 ? 'none' : '3 3'}
                />
                <text
                  x={paddingLeft - 10}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  className="fill-neutral-400 text-[11px] font-mono"
                >
                  ₹{tick.value.toLocaleString('en-IN')}
                </text>
              </g>
            ))}

            {/* Gradient Area Fill */}
            {areaPath && (
              <path d={areaPath} fill="url(#revenueAreaGradient)" />
            )}

            {/* Brand Orange Curved Path */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#0A0A0A"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Data Point Dots & X-Axis Labels */}
            {points.map((pt, idx) => (
              <g key={idx} className="group cursor-pointer">
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="3.5"
                  fill="#0A0A0A"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="transition-transform group-hover:scale-150"
                />
                {/* Tooltip on hover */}
                <title>{`${pt.label}: ₹${pt.revenue.toLocaleString('en-IN')}`}</title>
                {/* X-axis label */}
                <text
                  x={pt.x}
                  y={paddingTop + innerHeight + 20}
                  textAnchor="middle"
                  className="fill-neutral-500 text-[11px] font-medium"
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
}
