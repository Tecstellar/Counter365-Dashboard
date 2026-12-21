import React, { useState } from 'react';
import { Store, Users } from 'lucide-react';
import { ShopsDirectoryView } from './ShopsDirectoryView';
import { ShopStaffView } from './ShopStaffView';
import { Shop, Profile, Staff, Customer, Bill, Payment, Appointment, AccountDeletion, SupportMessage } from '../../types/database';

export interface ShopsCombinedViewProps {
  shops: Shop[];
  profiles: Profile[];
  staff: Staff[];
  customers: Customer[];
  bills: Bill[];
  payments: Payment[];
  subscriptions?: any[];
  appointments?: Appointment[];
  deletions?: AccountDeletion[];
  supportMessages?: SupportMessage[];
  loading?: boolean;
  selectedShop?: Shop | null;
  onClearSelectedShop?: () => void;
  onRefresh?: () => void;
  onSelectSalon?: (shop: Shop) => void;
  onSelectShop?: (shop: Shop) => void;
  initialTab?: 'directory' | 'staff' | 'stylists';
  initialModalTab?: 'overview' | 'staff' | 'services' | 'billing' | 'settings' | 'telemetry';
}
export type SalonsCombinedViewProps = ShopsCombinedViewProps;

export const ShopsCombinedView: React.FC<ShopsCombinedViewProps> = ({
  shops,
  staff,
  subscriptions = [],
  loading = false,
  selectedShop,
  onClearSelectedShop,
  onRefresh,
  onSelectSalon,
  onSelectShop,
  initialTab = 'directory',
  initialModalTab = 'overview',
}) => {
  const [activeTab, setActiveTab] = useState<'directory' | 'staff'>(
    initialTab === 'stylists' ? 'staff' : (initialTab as any) || 'directory'
  );
  const [modalShop, setModalShop] = useState<Shop | null>(null);

  const handleSelectShopCallback = onSelectShop || onSelectSalon;

  const handleSelectShopFromStaff = (shop: Shop) => {
    if (handleSelectShopCallback) {
      handleSelectShopCallback(shop);
    } else {
      setModalShop(shop);
      setActiveTab('directory');
    }
  };

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 pb-3 text-xs">
        <button
          onClick={() => setActiveTab('directory')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
            activeTab === 'directory'
              ? 'bg-[#0A0A0A] text-white shadow-xs font-bold border border-[#0A0A0A]'
              : 'text-neutral-600 hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/10 border border-transparent'
          }`}
        >
          <Store className="w-4 h-4" />
          <span>Shops Directory ({shops.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('staff')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
            activeTab === 'staff'
              ? 'bg-[#0A0A0A] text-white shadow-xs font-bold border border-[#0A0A0A]'
              : 'text-neutral-600 hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/10 border border-transparent'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Staff &amp; Access ({staff.length})</span>
        </button>
      </div>

      {activeTab === 'directory' && (
        <ShopsDirectoryView
          shops={shops}
          subscriptions={subscriptions}
          loading={loading}
          selectedShop={selectedShop || modalShop}
          onClearSelectedShop={() => {
            setModalShop(null);
            onClearSelectedShop?.();
          }}
          onSelectSalon={handleSelectShopCallback}
          onSelectShop={handleSelectShopCallback}
          onStaffChange={onRefresh}
          initialModalTab={initialModalTab}
        />
      )}

      {activeTab === 'staff' && (
        <ShopStaffView
          staff={staff}
          shops={shops}
          loading={loading}
          onRefresh={onRefresh}
          onSelectShop={handleSelectShopFromStaff}
        />
      )}
    </div>
  );
};
export const SalonsCombinedView = ShopsCombinedView;
