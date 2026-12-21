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
import { Button, Input } from 'antd';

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
    <div className="space-y-4 font-sans text-neutral-900 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 m-0">
            CRM Added Users
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5 m-0">
            Manage admin &amp; staff team logins, role permissions, and module visibility limits.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isAdminOrSuperAdmin && onOpenAddModal && (
            <Button
              size="small"
              type="primary"
              icon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={onOpenAddModal}
            >
              Add User
            </Button>
          )}
          <Button
            size="small"
            icon={<RefreshCw className={`w-3.5 h-3.5 text-[#0A0A0A] ${loading ? 'animate-spin' : ''}`} />}
            onClick={loadAccounts}
          >
            Refresh
          </Button>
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
                  ? 'bg-[#0A0A0A] text-white shadow-xs'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#0A0A0A]/40'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <Input
          size="small"
          allowClear
          prefix={<Search className="w-3.5 h-3.5 text-neutral-400" />}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name or email..."
          style={{ width: 250 }}
        />
      </div>

      {/* CRM Users Table */}
      <div className="bg-white rounded-xl border border-neutral-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                <SortableTh label="USER" sortKey="user" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="CRM ROLE" sortKey="role" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="ACCESS LIMITS & ALLOWED MODULES" sortKey="modules" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-4" />
                <SortableTh label="CREATED BY" sortKey="created_by" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} className="py-3 px-4" />
                <SortableTh label="CREATED AT" sortKey="created_at" sort={sortState} onSort={(k, d) => setSortState((prev) => nextSortState(prev, k, d))} defaultDir="desc" className="py-3 px-4" />
                <th className="py-3 px-4 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {visibleAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400">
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
                    <tr key={rowKey} className="hover:bg-[#FAFAFA]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#F4F4F5] text-[#262626] font-bold text-xs flex items-center justify-center shrink-0">
                            {(acc.name || acc.email || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-neutral-900">{acc.name}</span>
                              {isCurrentUser && (
                                <span className="px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#262626] text-[9.5px] font-bold uppercase tracking-wider">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-500">{acc.email}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase ${
                            acc.crm_role === 'admin'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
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
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-neutral-100 text-neutral-950 border border-neutral-200 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Full Role Access</span>
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-950 border border-neutral-200 text-[10.5px] font-bold">
                              <Lock className="w-3 h-3" />
                              <span>Strict Limits ({mods.length} pages)</span>
                            </span>
                            <div className="flex flex-wrap gap-1 items-center">
                              {shownMods.map((mId) => (
                                <span
                                  key={mId}
                                  className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px] font-medium"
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
                                  className="px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#262626] text-[10px] font-bold cursor-pointer hover:bg-[#FED7AA]"
                                >
                                  {isChipsExpanded ? 'Show Less' : `+${hiddenCount} more`}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-neutral-600 text-[11.5px] whitespace-nowrap">
                        {acc.created_by || 'System'}
                      </td>

                      <td className="py-3 px-4 text-neutral-500 text-[11.5px] whitespace-nowrap">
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
                            className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-[#0A0A0A]/50 hover:bg-[#F4F4F5]/40 text-neutral-600 hover:text-neutral-900 transition-colors cursor-pointer shadow-2xs"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              className={`absolute right-0 w-36 bg-white rounded-xl border border-neutral-200 shadow-lg z-40 py-1 ${
                                openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuRowKey(null);
                                  openEditModal(acc);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-neutral-700 hover:bg-[#F4F4F5]/50 hover:text-[#262626] flex items-center gap-2 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#0A0A0A]" />
                                <span>Edit</span>
                              </button>

                              {!isRoot && !isCurrentUser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuRowKey(null);
                                    setDeleteTargetUser(acc);
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-neutral-800 hover:bg-neutral-100 flex items-center gap-2 cursor-pointer"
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
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-neutral-200 overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold m-0">Edit CRM User Account</h3>
                <p className="text-[11px] text-neutral-300 m-0">{editingUser.email}</p>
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
                <div className="p-2.5 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-950 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-neutral-700 block">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-neutral-700 block">CRM Role *</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as 'admin' | 'staff')}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#0A0A0A] cursor-pointer"
                  >
                    <option value="staff">Staff (No Manual Plan Upgrade)</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-neutral-700 block">
                  Reset Password <span className="font-normal text-neutral-400">(optional)</span>
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    placeholder="Leave blank to keep existing password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#0A0A0A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  >
                    {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-neutral-700 block">Module Access Mode</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditAccessType('full')}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      editAccessType === 'full'
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-neutral-700 border-neutral-200'
                    }`}
                  >
                    Full Role Access
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditAccessType('strict')}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      editAccessType === 'strict'
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-neutral-700 border-neutral-200'
                    }`}
                  >
                    Strict Module Limits
                  </button>
                </div>

                {editAccessType === 'strict' && (
                  <div className="grid grid-cols-2 gap-1.5 p-3 rounded-xl border border-neutral-200 bg-neutral-50 max-h-48 overflow-y-auto">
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
                            className="accent-[#0A0A0A] cursor-pointer"
                          />
                          <span className="text-[11px] text-neutral-800 truncate">{mod.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>

            <div className="px-5 py-3 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-700 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-crm-user-form"
                disabled={savingEdit}
                className="px-5 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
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
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-neutral-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2 text-neutral-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Delete User Account</span>
              </div>
              <button
                type="button"
                onClick={() => !isDeletingUser && setDeleteTargetUser(null)}
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 text-xs text-neutral-600">
              <p className="m-0">
                Are you sure you want to permanently delete account{' '}
                <strong className="text-neutral-900">
                  {deleteTargetUser.name} ({deleteTargetUser.email})
                </strong>
                ?
              </p>
              <p className="m-0 text-neutral-500">
                This will remove their login credentials and revoke CRM access immediately.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-lg bg-neutral-950 hover:bg-neutral-950 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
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
