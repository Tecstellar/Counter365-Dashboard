import {
  fetchAllPaged,
  fetchAdminDashboardTotals,
  AdminDashboardTotals,
} from './supabase';
import {
  Shop,
  Profile,
  ShopMember,
  Bill,
  BillItem,
  Payment,
  MenuItem,
  MenuCategory,
  Expense,
  Subscription,
  Customer,
  AccountDeletion,
} from '../types/database';

export interface AdminDataState {
  shops: Shop[];
  profiles: Profile[];
  shopMembers: ShopMember[];
  bills: Bill[];
  billItems: BillItem[];
  payments: Payment[];
  menuItems: MenuItem[];
  menuCategories: MenuCategory[];
  expenses: Expense[];
  subscriptions: Subscription[];
  customers: Customer[];
  accountDeletions: AccountDeletion[];
  serverTotals?: AdminDashboardTotals | null;
  lastFetched: Date;
}

export async function fetchAdminData(): Promise<AdminDataState> {
  const [
    shopsRes,
    profilesRes,
    membersRes,
    billsRes,
    billItemsRes,
    paymentsRes,
    menuItemsRes,
    menuCatsRes,
    expensesRes,
    subsRes,
    customersRes,
    deletionsRes,
    serverTotals,
  ] = await Promise.all([
    fetchAllPaged<Shop>('shops', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Profile>('profiles', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<ShopMember>('shop_members', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Bill>('bills', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<BillItem>('bill_items', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Payment>('payments', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<MenuItem>('menu_items', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<MenuCategory>('menu_categories', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Expense>('expenses', { orderBy: 'expense_date', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Subscription>('subscriptions', { orderBy: 'updated_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<Customer>('customers', { orderBy: 'created_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAllPaged<AccountDeletion>('account_deletions', { orderBy: 'deleted_at', ascending: false, secondaryOrderBy: 'id' }),
    fetchAdminDashboardTotals(),
  ]);

  if (shopsRes.error) console.error('Error fetching shops:', shopsRes.error);
  if (billsRes.error) console.error('Error fetching bills:', billsRes.error);
  if (deletionsRes.error) console.error('Error fetching account deletions:', deletionsRes.error);

  return {
    shops: shopsRes.data || [],
    profiles: profilesRes.data || [],
    shopMembers: membersRes.data || [],
    bills: billsRes.data || [],
    billItems: billItemsRes.data || [],
    payments: paymentsRes.data || [],
    menuItems: menuItemsRes.data || [],
    menuCategories: menuCatsRes.data || [],
    expenses: expensesRes.data || [],
    subscriptions: subsRes.data || [],
    customers: customersRes.data || [],
    accountDeletions: deletionsRes.data || [],
    serverTotals,
    lastFetched: new Date(),
  };
}

export function formatINR(val: number): string {
  if (isNaN(val) || val === null || val === undefined) return '₹0';
  return '₹' + Math.round(val).toLocaleString('en-IN');
}

export function formatLakhs(val: number): string {
  if (isNaN(val) || val === null || val === undefined) return '₹0';
  if (val >= 10000000) {
    return '₹' + (val / 10000000).toFixed(1) + 'Cr';
  }
  if (val >= 100000) {
    return '₹' + (val / 100000).toFixed(val >= 1000000 ? 0 : 1) + 'L';
  }
  return formatINR(val);
}

export function timeAgo(dateString?: string | null): string {
  if (!dateString) return '—';
  const now = new Date();
  const past = new Date(dateString);
  const diffSec = Math.floor((now.getTime() - past.getTime()) / 1000);

  if (diffSec < 0) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} mo ago`;
  return past.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  const d = new Date(dateString);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatTime(dateString?: string | null): string {
  if (!dateString) return '—';
  const d = new Date(dateString);
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
