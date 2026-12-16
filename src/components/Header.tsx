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
    <header className="flex items-center gap-4 px-[24px] py-[13px] bg-white border-b border-[#EA580C]/20 shadow-xs flex-wrap sticky top-0 z-30">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C]">
          COUNTER365 PLATFORM
        </div>
        <h1 className="m-0 text-[18px] sm:text-[20px] font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        {subtitle && (
          <div className="text-[11px] text-slate-500 font-normal mt-0.5">
            {subtitle}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2.5 ml-auto flex-wrap">
        {/* Active Signed-in User Role Pill (IronDrobe Parity) */}
        {adminUser?.email && (
          <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full border border-slate-200 bg-[#F8F3F0] shadow-2xs">
            <div className="w-6 h-6 rounded-full bg-[#EA580C] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {displayInitial}
            </div>
            <div className="leading-tight pr-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                {displayRole}
              </div>
              <div className="text-[11px] font-medium text-slate-700">{adminUser.email}</div>
            </div>
          </div>
        )}

        {/* Visit Website (Home) */}
        <a
          href="https://counter365.tecstellar.com"
          target="_blank"
          rel="noopener noreferrer"
          title="Visit Counter365 Website (counter365.tecstellar.com)"
          className="min-h-[32px] px-3.5 rounded-lg border border-[#EA580C]/25 bg-white text-stone-700 hover:text-[#EA580C] hover:bg-[#FFEDD5] hover:border-[#EA580C] transition-all flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer group"
        >
          <Home className="w-4 h-4 text-[#EA580C] group-hover:scale-110 transition-transform" />
          <span className="hidden sm:inline">Website</span>
        </a>

        {/* Add user account button */}
        {onAddUserAccount && (
          <button
            onClick={onAddUserAccount}
            className="min-h-[32px] px-3.5 rounded-lg border border-[#EA580C]/25 bg-white text-black hover:bg-[#FFEDD5] transition-colors flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer"
          >
            <span>+ Add user account</span>
          </button>
        )}

        {/* Reset password button */}
        {onOpenResetModal && (
          <button
            onClick={onOpenResetModal}
            title="Reset Password"
            className="min-h-[32px] px-3.5 rounded-lg border border-[#EA580C]/25 bg-white text-black hover:bg-[#FFEDD5] transition-colors flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer"
          >
            <span>Reset password</span>
          </button>
        )}

        {/* Sign Out Button */}
        {onLogout && (
          <button
            onClick={onLogout}
            title="Sign Out"
            className="min-h-[32px] px-3.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white transition-colors flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer"
          >
            <span>Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}
