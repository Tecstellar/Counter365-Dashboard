'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  UserPlus,
  RefreshCw,
  Shield,
  Users,
  Pencil,
  Trash2,
  X,
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Search,
  AlertTriangle,
  MoreVertical,
} from 'lucide-react';
import {
  ALL_AVAILABLE_MODULES,
  CrmUserAccount,
  deleteCrmUserAccount,
  fetchCrmUserAccounts,
  updateCrmUserAccount,
} from '../../services/crmUserService';
import { useAuth } from '../../context/AuthContext';
import { SortableTh } from '../common/SortableTh';
import { nextSortState, sortByAccessors, TableSortState } from '../../utils/tableSort';

interface CrmAddedUsersViewProps {
  onOpenAddModal?: () => void;
  onShowToast?: (msg: string) => void;
}

export function CrmAddedUsersView({ onOpenAddModal, onShowToast }: CrmAddedUsersViewProps) {
  const { user, isAdminOrSuperAdmin } = useAuth();
  const [accounts, setAccounts] = useState<CrmUserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleTab, setRoleTab] = useState<'all' | 'admin' | 'staff'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedChips, setExpandedChips] = useState<Record<string, boolean>>({});
  const [openMenuRowKey, setOpenMenuRowKey] = useState<string | null>(null);
  const [sortState, setSortState] = useState<TableSortState>({ key: 'created_at', dir: 'desc' });

  // Close three-dot menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!openMenuRowKey) return;
    const closeMenu = () => setOpenMenuRowKey(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuRowKey(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuRowKey]);

  // Delete Modal State
  const [deleteTargetUser, setDeleteTargetUser] = useState<CrmUserAccount | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Edit Modal State
  const [editingUser, setEditingUser] = useState<CrmUserAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editRole, setEditRole] = useState<'admin' | 'staff'>('staff');
  const [editAccessType, setEditAccessType] = useState<'full' | 'strict'>('full');
  const [editModules, setEditModules] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCrmUserAccounts();
      setAccounts(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
    const onUpdate = () => loadAccounts();
    window.addEventListener('counterpro_crm_users_updated', onUpdate);
    return () => window.removeEventListener('counterpro_crm_users_updated', onUpdate);
  }, [loadAccounts]);

  const counts = useMemo(() => {
    const admins = accounts.filter((a) => a.crm_role === 'admin').length;
    const staff = accounts.filter((a) => a.crm_role !== 'admin').length;
    return { all: accounts.length, admins, staff };
  }, [accounts]);

  const visibleAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = accounts.filter((a) => {
      if (roleTab === 'admin' && a.crm_role !== 'admin') return false;
      if (roleTab === 'staff' && a.crm_role === 'admin') return false;
      if (q) {
        const hay = `${a.name || ''} ${a.email || ''} ${a.crm_role || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortByAccessors(filtered, sortState, {
      user: (a) => a.name || a.email || '',
      role: (a) => a.crm_role || '',
      modules: (a) => (a.crm_role === 'admin' ? Number.MAX_SAFE_INTEGER : (a.allowed_modules?.length ?? 0)),
      created_by: (a) => a.created_by || '',
      created_at: (a) => (a.created_at ? new Date(a.created_at).getTime() : 0),
    });
  }, [accounts, roleTab, searchQuery, sortState]);

  const openEditModal = (acc: CrmUserAccount) => {
    setEditingUser(acc);
    setEditName(acc.name);
    setEditPassword('');
    setShowEditPassword(false);
    setEditRole(acc.crm_role);
    setEditAccessType(acc.access_type || 'full');
    setEditModules(
      Array.isArray(acc.allowed_modules) && acc.allowed_modules.length > 0
        ? acc.allowed_modules
        : ALL_AVAILABLE_MODULES.map((m) => m.id)
    );
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editName.trim()) {
      setEditError('Name is required.');
      return;
    }
    if (editPassword.trim() && editPassword.trim().length < 6) {
      setEditError('New password must be at least 6 characters.');
      return;
    }
    if (editAccessType === 'strict' && editModules.length === 0) {
      setEditError('Select at least one allowed module for Strict Limits.');
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await updateCrmUserAccount({
        id: editingUser.id,
        email: editingUser.email,
        name: editName.trim(),
        password: editPassword.trim() || undefined,
        crm_role: editRole,
        access_type: editAccessType,
        allowed_modules:
          editAccessType === 'full' ? ALL_AVAILABLE_MODULES.map((m) => m.id) : editModules,
      });

      if (!res.success) {
        setEditError(res.error || 'Failed to update account.');
        return;
      }

      onShowToast?.(`Updated CRM account for ${editName.trim()}`);
      setEditingUser(null);
      await loadAccounts();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser || isDeletingUser) return;
    if (deleteTargetUser.email.toLowerCase() === 'info@tecstellar.com') {
      onShowToast?.('Root Super Admin account cannot be deleted.');
      setDeleteTargetUser(null);
      return;
    }
    setIsDeletingUser(true);
    try {
      await deleteCrmUserAccount(deleteTargetUser.id);
      onShowToast?.(`Removed CRM account for ${deleteTargetUser.email}`);
      setDeleteTargetUser(null);
      await loadAccounts();
    } finally {
      setIsDeletingUser(false);
    }
  };

  const moduleLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    ALL_AVAILABLE_MODULES.forEach((m) => map.set(m.id, m.label));
    return map;
  }, []);

  return (
    <div className="space-y-4 font-sans text-slate-900 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 m-0">
            CRM Added Users
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 m-0">
            Manage admin &amp; staff team logins, role permissions, and module visibility limits.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isAdminOrSuperAdmin && onOpenAddModal && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add User</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAccounts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#EA580C] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { key: 'all', label: `All (${counts.all})` },
            { key: 'admin', label: `Admins (${counts.admins})` },
            { key: 'staff', label: `Staff (${counts.staff})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setRoleTab(t.key as any)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                roleTab === t.key
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-[#EA580C]/40'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full sm:w-64 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#EA580C]"
          />
        </div>
      </div>

      {/* CRM Users Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                <SortableTh label="USER" sortKey="user" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="CRM ROLE" sortKey="role" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="ACCESS LIMITS & ALLOWED MODULES" sortKey="modules" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-4" />
                <SortableTh label="CREATED BY" sortKey="created_by" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="CREATED AT" sortKey="created_at" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-4" />
                <th className="py-3 px-4 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {loading ? 'Loading CRM accounts...' : 'No user accounts match this role filter.'}
                  </td>
                </tr>
              ) : (
                visibleAccounts.map((acc, rowIdx) => {
                  const isRoot = acc.email.toLowerCase() === 'info@tecstellar.com';
                  const isCurrentUser =
                    Boolean(user?.email) &&
                    acc.email.toLowerCase() === String(user?.email).toLowerCase();
                  const rowKey = acc.id || acc.email;
                  const isChipsExpanded = Boolean(expandedChips[rowKey]);
                  const mods = acc.allowed_modules || [];
                  const shownMods = isChipsExpanded ? mods : mods.slice(0, 3);
                  const hiddenCount = Math.max(0, mods.length - 3);
                  const isMenuOpen = openMenuRowKey === rowKey;
                  const openUpward = visibleAccounts.length > 2 && rowIdx >= visibleAccounts.length - 2;

                  return (
                    <tr key={rowKey} className="hover:bg-[#F8F3F0]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#FFEDD5] text-[#C2410C] font-bold text-xs flex items-center justify-center shrink-0">
                            {(acc.name || acc.email || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900">{acc.name}</span>
                              {isCurrentUser && (
                                <span className="px-1.5 py-0.5 rounded bg-[#FFEDD5] text-[#C2410C] text-[9.5px] font-bold uppercase tracking-wider">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">{acc.email}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase ${
                            acc.crm_role === 'admin'
                              ? 'bg-[#EA580C] text-white'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {acc.crm_role === 'admin' ? (
                            <Shield className="w-3 h-3" />
                          ) : (
                            <Users className="w-3 h-3" />
                          )}
                          <span>{acc.crm_role === 'admin' ? 'Admin' : 'Staff'}</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 max-w-md">
                        {acc.access_type !== 'strict' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Full Role Access</span>
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-bold">
                              <Lock className="w-3 h-3" />
                              <span>Strict Limits ({mods.length} pages)</span>
                            </span>
                            <div className="flex flex-wrap gap-1 items-center">
                              {shownMods.map((mId) => (
                                <span
                                  key={mId}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                                >
                                  ✓ {moduleLabelMap.get(mId) || mId}
                                </span>
                              ))}
                              {hiddenCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedChips((prev) => ({
                                      ...prev,
                                      [rowKey]: !isChipsExpanded,
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#FFEDD5] text-[#C2410C] text-[10px] font-bold cursor-pointer hover:bg-[#FED7AA]"
                                >
                                  {isChipsExpanded ? 'Show Less' : `+${hiddenCount} more`}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-slate-600 text-[11.5px] whitespace-nowrap">
                        {acc.created_by || 'System'}
                      </td>

                      <td className="py-3 px-4 text-slate-500 text-[11.5px] whitespace-nowrap">
                        {acc.created_at
                          ? new Date(acc.created_at).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div
                          className="relative inline-block text-left"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuRowKey((prev) => (prev === rowKey ? null : rowKey))
                            }
                            aria-label={`Actions for ${acc.name}`}
                            title="Actions"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#EA580C]/50 hover:bg-[#FFEDD5]/40 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer shadow-2xs"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              className={`absolute right-0 w-36 bg-white rounded-xl border border-slate-200 shadow-lg z-40 py-1 ${
                                openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuRowKey(null);
                                  openEditModal(acc);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#FFEDD5]/50 hover:text-[#C2410C] flex items-center gap-2 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#EA580C]" />
                                <span>Edit</span>
                              </button>

                              {!isRoot && !isCurrentUser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuRowKey(null);
                                    setDeleteTargetUser(acc);
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit CRM User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#181311] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold m-0">Edit CRM User Account</h3>
                <p className="text-[11px] text-stone-300 m-0">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="edit-crm-user-form"
              onSubmit={handleSaveEdit}
              className="p-5 space-y-4 overflow-y-auto flex-1 text-xs"
            >
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">CRM Role *</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as 'admin' | 'staff')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C] cursor-pointer"
                  >
                    <option value="staff">Staff (No Manual Plan Upgrade)</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">
                  Reset Password <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    placeholder="Leave blank to keep existing password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#EA580C]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-slate-700 block">Module Access Mode</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditAccessType('full')}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      editAccessType === 'full'
                        ? 'bg-[#EA580C] text-white border-[#EA580C]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Full Role Access
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditAccessType('strict')}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      editAccessType === 'strict'
                        ? 'bg-[#EA580C] text-white border-[#EA580C]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Strict Module Limits
                  </button>
                </div>

                {editAccessType === 'strict' && (
                  <div className="grid grid-cols-2 gap-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50 max-h-48 overflow-y-auto">
                    {ALL_AVAILABLE_MODULES.map((mod) => {
                      const checked = editModules.includes(mod.id);
                      return (
                        <label key={mod.id} className="flex items-center gap-2 cursor-pointer py-0.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditModules((prev) =>
                                prev.includes(mod.id)
                                  ? prev.filter((id) => id !== mod.id)
                                  : [...prev, mod.id]
                              )
                            }
                            className="accent-[#EA580C] cursor-pointer"
                          />
                          <span className="text-[11px] text-slate-800 truncate">{mod.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-crm-user-form"
                disabled={savingEdit}
                className="px-5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete CRM User Confirmation Modal */}
      {deleteTargetUser && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isDeletingUser && setDeleteTargetUser(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Delete User Account</span>
              </div>
              <button
                type="button"
                onClick={() => !isDeletingUser && setDeleteTargetUser(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <p className="m-0">
                Are you sure you want to permanently delete account{' '}
                <strong className="text-slate-900">
                  {deleteTargetUser.name} ({deleteTargetUser.email})
                </strong>
                ?
              </p>
              <p className="m-0 text-slate-500">
                This will remove their login credentials and revoke CRM access immediately.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeletingUser ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
