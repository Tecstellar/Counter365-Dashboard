'use client';

import { SHOW_STAFF_ADMIN } from '../lib/featureFlags';
import React, { useState } from 'react';
import {
  LayoutDashboard,
  Layers,
  Users,
  Receipt,
  TrendingUp,
  PieChart,
  UserCheck,
  UserMinus,
  UserX,
  Activity,
  MousePointer,
  Bug,
  Store,
  CreditCard,
  ShieldCheck,
  History,
  Contact,
  Wallet,
  HeartPulse,
  BarChart3,
  UserPlus,
  KeyRound,
  MessageSquare,
  Radio,
  Clock,
  Bell,
  ChevronRight,
  LogOut,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Globe,
  Home,
  FlaskConical,
  Megaphone,
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
  shopCount: number;
  staffCount?: number;
  billsCount?: number;
  paymentAlertCount?: number;
  logCount?: number;
  deletionsCount: number;
  testAccountsCount?: number;
  lastUpdated: Date | null;
  hasSupportAlert?: boolean;
  adminUser?: {
    email: string;
    role: string;
    name?: string;
    access_type?: 'full' | 'strict';
    allowed_modules?: string[];
  } | null;
  onLogout?: () => void;
  onOpenPrivacy?: () => void;
  onOpenDeleteAccount?: () => void;
  onAddUserAccount?: () => void;
  onOpenResetModal?: () => void;
}

export function Sidebar({
  currentView,
  onSelectView,
  shopCount,
  staffCount = 0,
  billsCount = 0,
  deletionsCount = 0,
  testAccountsCount = 0,
  lastUpdated,
  hasSupportAlert = false,
  adminUser,
  onLogout,
  onOpenPrivacy,
  onOpenDeleteAccount,
  onAddUserAccount,
  onOpenResetModal,
}: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isAppActivityOpen, setIsAppActivityOpen] = useState(
    currentView === 'app_telemetry' ||
      currentView === 'diagnostic_logs'
  );
  const [isShopAnalyticsOpen, setIsShopAnalyticsOpen] = useState(
    currentView === 'salons_360' ||
      currentView === 'shops' ||
      currentView === 'subscription_plans' ||
      currentView === 'staff_access' ||
      currentView === 'staff' ||
      currentView === 'platform_audit' ||
      currentView === 'logs' ||
      currentView === 'user_details' ||
      currentView === 'purchases' ||
      currentView === 'payments' ||
      currentView === 'system_health' ||
      currentView === 'health' ||
      currentView === 'reports_bi' ||
      currentView === 'reports'
  );

  const canAccess = (id: string) => {
    if (!adminUser || !adminUser.access_type || adminUser.access_type === 'full') return true;
    if (adminUser.access_type === 'strict' && Array.isArray(adminUser.allowed_modules)) {
      return adminUser.allowed_modules.includes(id);
    }
    return true;
  };

  const isCurrent = (id: string) => {
    if (currentView === id) return true;
    if (id === 'dashboard' && currentView === 'executive_kpis') return true;
    if (id === 'daily_bills' && currentView === 'orders') return true;
    if (id === 'salons_360' && currentView === 'shops') return true;
    if (id === 'staff_access' && currentView === 'staff') return true;
    if (id === 'platform_audit' && currentView === 'logs') return true;
    if (id === 'purchases' && currentView === 'payments') return true;
    if (id === 'system_health' && currentView === 'health') return true;
    if (id === 'reports_bi' && currentView === 'reports') return true;
    return false;
  };

  const isAppActivityActive =
    isCurrent('app_telemetry') || isCurrent('diagnostic_logs');

  const isShopAnalyticsActive =
    isCurrent('salons_360') ||
    isCurrent('subscription_plans') ||
    isCurrent('staff_access') ||
    isCurrent('platform_audit') ||
    isCurrent('user_details') ||
    isCurrent('purchases') ||
    isCurrent('system_health') ||
    isCurrent('reports_bi');

  const renderNavItem = (
    id: string,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    badge?: number | string,
    hasDot?: boolean
  ) => {
    if (!canAccess(id)) return null;
    const active = isCurrent(id);
    return (
      <button
        key={id}
        onClick={() => onSelectView(id)}
        title={isCollapsed ? label : undefined}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-all group relative text-left cursor-pointer ${
          active
            ? 'bg-white !text-neutral-950 font-bold shadow-xs'
            : 'text-neutral-400 hover:bg-white/10 hover:!text-white font-semibold'
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 transition-colors ${
            active ? '!text-neutral-950' : 'text-neutral-400 group-hover:!text-white'
          }`}
        />
        {!isCollapsed && (
          <div className="flex-1 flex items-center justify-between overflow-hidden">
            <span className={`truncate font-semibold ${active ? '!text-neutral-950' : 'text-neutral-300 group-hover:!text-white'}`}>
              {label}
            </span>
            <div className="flex items-center gap-1.5 ml-2">
              {hasDot && (
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-neutral-950' : 'bg-white'} animate-pulse`} />
              )}
              {badge !== undefined && Number(badge) > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold transition-colors ${
                    active
                      ? 'bg-neutral-950 text-white'
                      : 'bg-neutral-800 text-neutral-200 group-hover:bg-neutral-700'
                  }`}
                >
                  {badge}
                </span>
              )}
            </div>
          </div>
        )}
      </button>
    );
  };

  const renderSubmenuItem = (
    id: string,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    badge?: number | string
  ) => {
    if (!canAccess(id)) return null;
    const active = isCurrent(id);
    return (
      <button
        key={id}
        onClick={() => onSelectView(id)}
        title={isCollapsed ? label : undefined}
        className={`w-full flex items-center gap-2.5 ${
          isCollapsed ? 'px-3 justify-center' : 'pl-8 pr-3'
        } py-1.5 rounded-lg text-[12px] transition-all group relative text-left cursor-pointer ${
          active
            ? 'bg-white !text-neutral-950 font-bold shadow-xs'
            : 'text-neutral-400 hover:bg-white/10 hover:!text-white font-semibold'
        }`}
      >
        <Icon
          className={`w-3.5 h-3.5 shrink-0 ${
            active ? '!text-neutral-950' : 'text-neutral-400 group-hover:!text-white'
          }`}
        />
        {!isCollapsed && (
          <>
            <span className={`truncate font-semibold ${active ? '!text-neutral-950' : 'text-neutral-300 group-hover:!text-white'}`}>
              {label}
            </span>
            {badge !== undefined && Number(badge) > 0 && (
              <span
                className={`ml-auto px-2 py-0.5 rounded-full text-[9px] font-mono font-bold transition-colors ${
                  active
                    ? 'bg-neutral-950 text-white'
                    : 'bg-neutral-800 text-neutral-200 group-hover:bg-neutral-700'
                }`}
              >
                {badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`flex flex-col h-screen bg-[#0A0A0A] text-white select-none sticky top-0 transition-all duration-200 z-30 shrink-0 border-r border-neutral-800 ${
        isCollapsed ? 'w-[64px]' : 'w-[256px]'
      }`}
    >
      {/* Brand Header: Pure Monochrome Counter365 Wordmark */}
      <div className="px-4 py-3.5 border-b border-neutral-800 bg-[#0A0A0A] shrink-0">
        {!isCollapsed ? (
          <div className="flex items-center justify-between gap-2">
            <a
              href="https://counter365.tecstellar.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center min-w-0 hover:opacity-85 transition-opacity cursor-pointer"
              title="Visit Counter365 Website (counter365.tecstellar.com)"
            >
              <img
                src="/assets/counter365-dark-theme-logo.png"
                alt="Counter365 - A Tecstellar Product"
                className="h-7.5 w-auto max-w-[180px] object-contain brightness-0 invert"
              />
            </a>
            <button
              onClick={() => setIsCollapsed(true)}
              className="hidden lg:flex p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Collapse Sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-2 py-1">
            <a
              href="https://counter365.tecstellar.com"
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center"
              title="Visit Counter365 Website (counter365.tecstellar.com)"
            >
              <img
                src="/assets/counter365-dark-theme-emblem.png"
                alt="Counter365"
                className="w-7 h-7 object-contain brightness-0 invert"
              />
            </a>
          </div>
        )}
      </div>

      {/* Navigation Tree: Smoothly scrollable with visible monochrome scrollbar */}
      <nav className="flex-1 min-h-0 px-3 py-3 space-y-3 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.28)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/25 hover:[&::-webkit-scrollbar-thumb]:bg-white/45">
        {/* Section: WORKSPACE */}
        <div className="space-y-1">
          {!isCollapsed && (
            <div className="px-3 pb-1 text-[11px] font-bold tracking-[0.08em] text-neutral-500 uppercase font-mono">
              WORKSPACE
            </div>
          )}

          {renderNavItem('overview', 'Overview', PieChart)}
          {renderNavItem('daily_user_metrics', 'Daily User Metrics', Users)}
          {renderNavItem('daily_bills', 'Daily Order Metrics', Receipt, billsCount)}
          {renderNavItem('revenue_trend', 'Revenue Trend', TrendingUp)}
          {renderNavItem('spend_on_ads', 'Spend on Ads', Megaphone)}
          {renderNavItem('dashboard', 'Founder Dashboard', LayoutDashboard)}
          {renderNavItem('product_analytics', 'Product Analytics', Sparkles)}
          {renderNavItem('ga_analytics', 'GA Analytics', Globe)}
          {renderNavItem('customer_tracking', 'Customer Tracking', Users)}
          {renderNavItem('incomplete_signups', 'Incomplete signups', UserMinus)}
          {renderNavItem('account_deletions', 'Deleted users', UserX, deletionsCount)}

          {/* Submenu 1: App Activity */}
          <div className="pt-1">
            <button
              onClick={() => setIsAppActivityOpen(!isAppActivityOpen)}
              title={isCollapsed ? 'App Activity' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-all group cursor-pointer ${
                isAppActivityActive
                  ? 'text-white font-bold bg-white/10'
                  : 'text-white/85 hover:text-white hover:bg-white/10 font-semibold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Activity
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isAppActivityActive ? 'text-white' : 'text-white/75 group-hover:text-white'
                  }`}
                />
                {!isCollapsed && <span className="truncate">App Activity</span>}
              </div>
              {!isCollapsed && (
                <ChevronRight
                  className={`w-4 h-4 text-white/75 group-hover:text-white transition-transform duration-200 shrink-0 ${
                    isAppActivityOpen ? 'rotate-90 text-white' : ''
                  }`}
                />
              )}
            </button>

            {(isAppActivityOpen || isCollapsed) && (
              <div className="space-y-1 mt-1">
                {renderSubmenuItem('app_telemetry', 'Touch Heatmap', MousePointer)}
                {renderSubmenuItem('diagnostic_logs', 'App Bugs', Bug)}
              </div>
            )}
          </div>

          {/* Submenu 2: Shop Analytics */}
          <div className="pt-1">
            <button
              onClick={() => setIsShopAnalyticsOpen(!isShopAnalyticsOpen)}
              title={isCollapsed ? 'Shop Analytics' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-all group cursor-pointer ${
                isShopAnalyticsActive
                  ? 'text-white font-bold bg-white/10'
                  : 'text-white/85 hover:text-white hover:bg-white/10 font-semibold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Store
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isShopAnalyticsActive ? 'text-white' : 'text-white/75 group-hover:text-white'
                  }`}
                />
                {!isCollapsed && <span className="truncate">Shop Analytics</span>}
              </div>
              {!isCollapsed && (
                <ChevronRight
                  className={`w-4 h-4 text-white/75 group-hover:text-white transition-transform duration-200 shrink-0 ${
                    isShopAnalyticsOpen ? 'rotate-90 text-white' : ''
                  }`}
                />
              )}
            </button>

            {(isShopAnalyticsOpen || isCollapsed) && (
              <div className="space-y-1 mt-1">
                {renderSubmenuItem('salons_360', 'Shop Directory', Store, shopCount)}
                {renderSubmenuItem('subscription_plans', 'Subscription & 100 Quotas', CreditCard)}
                {SHOW_STAFF_ADMIN && renderSubmenuItem('staff_access', 'Staff Access Control', ShieldCheck, staffCount)}
                {renderSubmenuItem('platform_audit', 'Activity Logs', History)}
                {renderSubmenuItem('user_details', 'User Details', Contact)}
                {renderSubmenuItem('purchases', 'Payment History', Wallet)}
                {renderSubmenuItem('system_health', 'Shop Health', HeartPulse)}
                {renderSubmenuItem('reports_bi', 'Analytics', BarChart3)}
              </div>
            )}
          </div>

          {renderNavItem('crm_users', 'CRM added users', UserPlus)}
          {renderNavItem('test_accounts', 'Test Access', FlaskConical, testAccountsCount)}
        </div>

        {/* Section: ENGAGEMENT */}
        <div className="pt-2">
          {!isCollapsed && (
            <div className="px-3 pb-1 text-[11px] font-bold tracking-[0.08em] text-neutral-500 uppercase font-mono">
              ENGAGEMENT
            </div>
          )}
          <div className="space-y-1">
            {renderNavItem('support_messages', 'Support', MessageSquare, undefined, hasSupportAlert)}
            {renderNavItem('broadcasts', 'In-App Pop-ups', Radio)}
            {renderNavItem('push_notifications', 'Push Notifications', Bell)}
            {renderNavItem('scheduled_pushes', 'Scheduled Pushes', Clock)}
          </div>
        </div>
      </nav>

      {/* Footer Area: Signed-in User Card + Account Controls */}
      <div className="p-2.5 border-t border-neutral-800 bg-[#050505] shrink-0">
        {!isCollapsed ? (() => {
          const displayInitial = (adminUser?.name || adminUser?.email || 'S')
            .charAt(0)
            .toUpperCase();
          const roleLower = String(adminUser?.role || '').toLowerCase();
          const displayRole =
            roleLower === 'staff'
              ? 'Staff'
              : roleLower === 'admin'
              ? 'Admin'
              : 'Super Admin';
          const displayName = adminUser?.name || displayRole;
          const displayEmail = adminUser?.email || '';
          const showSeparateRoleBadge =
            displayName.trim().toLowerCase() !== displayRole.trim().toLowerCase();

          return (
            <div className="space-y-2.5 px-0.5">
              {/* Neat Account & Quick Actions Card */}
              <div className="rounded-xl bg-[#141414] border border-neutral-800 p-3 space-y-2.5">
                {/* 1. Signed-in User First */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white text-neutral-950 text-xs font-bold flex items-center justify-center shrink-0">
                    {displayInitial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[12.5px] font-bold text-white truncate">
                        {displayName}
                      </span>
                      {showSeparateRoleBadge && (
                        <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 border border-neutral-700 text-[9px] font-bold uppercase tracking-wider shrink-0">
                          {displayRole}
                        </span>
                      )}
                    </div>
                    {displayEmail && (
                      <div className="text-[11px] text-neutral-400 truncate" title={displayEmail}>
                        {displayEmail}
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Add User Icon, Reset Password Icon & Sign Out */}
                <div className="pt-2 border-t border-neutral-800 grid grid-cols-[34px_34px_1fr] gap-1.5 items-center">
                  {onAddUserAccount ? (
                    <button
                      type="button"
                      onClick={onAddUserAccount}
                      title="Add user account"
                      aria-label="Add user account"
                      className="h-8 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>
                  ) : (
                    <span />
                  )}

                  {onOpenResetModal ? (
                    <button
                      type="button"
                      onClick={onOpenResetModal}
                      title="Reset password"
                      aria-label="Reset password"
                      className="h-8 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                  ) : (
                    <span />
                  )}

                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      title="Sign out"
                      className="h-8 px-2.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-[11.5px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>Sign out</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clean Footer Links */}
              <div className="flex items-center justify-between px-1.5 text-[10.5px] text-neutral-400">
                <a
                  href="https://counter365.tecstellar.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-white transition-colors"
                  title="Counter365 Website (counter365.tecstellar.com)"
                >
                  <Home className="w-3 h-3" />
                  <span>Website</span>
                </a>
                <button
                  type="button"
                  onClick={onOpenPrivacy || (() => onSelectView('privacy'))}
                  className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                  title="Privacy Policy"
                >
                  <FileText className="w-3 h-3" />
                  <span>Privacy</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenDeleteAccount || (() => onSelectView('account_deletions'))}
                  className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                  title="Delete Account Management"
                >
                  <UserX className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })() : (
          <div className="flex flex-col items-center gap-2">
            {onAddUserAccount && (
              <button
                type="button"
                onClick={onAddUserAccount}
                className="p-2 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title="Add user account"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            )}
            {onOpenResetModal && (
              <button
                type="button"
                onClick={onOpenResetModal}
                className="p-2 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title="Reset password"
              >
                <KeyRound className="w-4 h-4" />
              </button>
            )}
            <a
              href="https://counter365.tecstellar.com"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
              title="Counter365 Website (counter365.tecstellar.com)"
            >
              <Home className="w-4 h-4" />
            </a>
            <button
              onClick={onLogout}
              className="p-2 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsCollapsed(false)}
              className="hidden lg:flex p-1.5 rounded-md hover:bg-white/10 text-white/80 hover:text-white transition-colors cursor-pointer mt-1"
              title="Expand Sidebar"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
