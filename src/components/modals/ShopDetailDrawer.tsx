'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Bill, Customer, Payment, Profile, Shop, Staff } from '../../types/database';
import { ShopDetailPage } from '../views/ShopDetailPage';

interface ShopDetailDrawerProps {
  shop: Shop | null;
  profiles: Profile[];
  staff: Staff[];
  customers: Customer[];
  bills: Bill[];
  payments: Payment[];
  subscriptions?: any[];
  onClose: () => void;
  onRefresh?: () => void;
}

export const ShopDetailDrawer: React.FC<ShopDetailDrawerProps> = ({
  shop,
  profiles,
  staff,
  customers,
  bills,
  payments,
  subscriptions = [],
  onClose,
  onRefresh,
}) => {
  useEffect(() => {
    if (!shop) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [shop, onClose]);

  if (!shop) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[90vh] bg-[#F5F5F5] rounded-2xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3 bg-[#0A0A0A] text-white flex items-center justify-between shrink-0 border-b border-white/10">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              COUNTER365 SHOP OVERVIEW POPUP
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white truncate m-0">
              {shop.name} <span className="text-neutral-400 font-normal text-xs">({shop.city || 'Tamil Nadu'})</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <ShopDetailPage
            shop={shop}
            profiles={profiles}
            staff={staff}
            customers={customers}
            bills={bills}
            appointments={[]}
            payments={payments}
            subscriptions={subscriptions}
            onBack={onClose}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </div>
  );
};
