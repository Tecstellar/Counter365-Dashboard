'use client';

import React from 'react';
import { Home } from 'lucide-react';

export type ExportFormat = 'csv' | 'excel' | 'json' | 'print';

interface HeaderProps {
  title: string;
  subtitle: string;
  onRefresh?: () => void;
  isLoading?: boolean;
  onExportFormat?: (format: ExportFormat) => void;
  adminUser?: { email: string; role: string; name?: string } | null;
  onLogout?: () => void;
  onOpenResetModal?: () => void;
  onAddUserAccount?: () => void;
  // Legacy optional props retained for seamless compatibility
  dateFilter?: string;
  onDateFilterChange?: (filter: string, customStart?: string, customEnd?: string) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchResults?: any;
  onSelectSearchResult?: (type: string, id: string) => void;
  onAddUser?: (user: { name: string; email: string; phone: string; role: string }) => void;
  onResetPassword?: (email: string) => void;
  onShowToast?: (msg: string) => void;
  shopsList?: { id: string; name: string }[];
}

export function Header({
  title,
  subtitle,
  adminUser,
  onLogout,
  onOpenResetModal,
  onAddUserAccount,
}: HeaderProps) {
  const displayInitial = (adminUser?.name || adminUser?.email || 'S').charAt(0).toUpperCase();
  const displayRole =
    String(adminUser?.role || '').toLowerCase() === 'staff'
      ? 'Staff'
      : String(adminUser?.role || '').toLowerCase() === 'admin'
      ? 'Admin'
      : 'Super Admin';

  return (
    <header className="flex items-center gap-4 px-[24px] py-[13px] bg-white border-b border-neutral-200 shadow-2xs flex-wrap sticky top-0 z-30">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
          COUNTER365 PLATFORM
        </div>
        <h1 className="m-0 text-[18px] sm:text-[20px] font-bold tracking-tight text-neutral-950">
          {title}
        </h1>
        {subtitle && (
          <div className="text-[11px] text-neutral-500 font-normal mt-0.5">
            {subtitle}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2.5 ml-auto flex-wrap">
        {/* Active Signed-in User Role Pill */}
        {adminUser?.email && (
          <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full border border-neutral-200 bg-neutral-50 shadow-2xs">
            <div className="w-6 h-6 rounded-full bg-neutral-950 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {displayInitial}
            </div>
            <div className="leading-tight pr-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-950">
                {displayRole}
              </div>
              <div className="text-[11px] font-medium text-neutral-600">{adminUser.email}</div>
            </div>
          </div>
        )}

        {/* Visit Website (Home) */}
        <a
          href="https://counter365.tecstellar.com"
          target="_blank"
          rel="noopener noreferrer"
          title="Visit Counter365 Website (counter365.tecstellar.com)"
          className="min-h-[32px] px-3.5 rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:text-neutral-950 hover:bg-neutral-100 hover:border-neutral-950 transition-all flex items-center gap-1.5 text-xs font-bold shadow-2xs cursor-pointer group"
        >
          <Home className="w-4 h-4 text-neutral-950 group-hover:scale-110 transition-transform" />
          <span className="hidden sm:inline">Website</span>
        </a>

        {/* Add user account button */}
        {onAddUserAccount && (
          <button
            onClick={onAddUserAccount}
            className="min-h-[32px] px-3.5 rounded-lg border border-neutral-300 bg-white text-neutral-950 hover:bg-neutral-100 hover:border-neutral-950 transition-colors flex items-center gap-1.5 text-xs font-bold shadow-2xs cursor-pointer"
          >
            <span>+ Add user account</span>
          </button>
        )}

        {/* Reset password button */}
        {onOpenResetModal && (
          <button
            onClick={onOpenResetModal}
            title="Reset Password"
            className="min-h-[32px] px-3.5 rounded-lg border border-neutral-300 bg-white text-neutral-950 hover:bg-neutral-100 hover:border-neutral-950 transition-colors flex items-center gap-1.5 text-xs font-bold shadow-2xs cursor-pointer"
          >
            <span>Reset password</span>
          </button>
        )}

        {/* Sign Out Button */}
        {onLogout && (
          <button
            onClick={onLogout}
            title="Sign Out"
            className="min-h-[32px] px-3.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white transition-colors flex items-center gap-1.5 text-xs font-bold shadow-2xs cursor-pointer"
          >
            <span>Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}
