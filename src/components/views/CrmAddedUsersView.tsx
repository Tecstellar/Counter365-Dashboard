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
} from 'lucide-react';
import {
  ALL_AVAILABLE_MODULES,
  CrmUserAccount,
  deleteCrmUserAccount,
  fetchCrmUserAccounts,
  updateCrmUserAccount,
} from '../../services/crmUserService';
import { useAuth } from '../../context/AuthContext';

interface CrmAddedUsersViewProps {
  onOpenAddModal?: () => void;
  onShowToast?: (msg: string) => void;
}

export function CrmAddedUsersView({ onOpenAddModal, onShowToast }: CrmAddedUsersViewProps) {
  const { isAdminOrSuperAdmin } = useAuth();
  const [accounts, setAccounts] = useState<CrmUserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleTab, setRoleTab] = useState<'all' | 'admin' | 'staff'>('all');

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
    if (roleTab === 'admin') return accounts.filter((a) => a.crm_role === 'admin');
    if (roleTab === 'staff') return accounts.filter((a) => a.crm_role !== 'admin');
    return accounts;
  }, [accounts, roleTab]);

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

  const handleDelete = async (acc: CrmUserAccount) => {
    if (acc.email.toLowerCase() === 'info@tecstellar.com') {
      onShowToast?.('Root Super Admin account cannot be deleted.');
      return;
    }
    if (!window.confirm(`Delete CRM access for ${acc.name} (${acc.email})?`)) return;
    await deleteCrmUserAccount(acc.id);
    onShowToast?.(`Removed CRM account for ${acc.email}`);
    await loadAccounts();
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

      {/* Filter Tabs */}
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

      {/* CRM Users Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">USER</th>
                <th className="py-3 px-4">CRM ROLE</th>
                <th className="py-3 px-4">ACCESS LIMITS &amp; ALLOWED MODULES</th>
                <th className="py-3 px-4">CREATED BY</th>
                <th className="py-3 px-4">CREATED AT</th>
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
                visibleAccounts.map((acc) => {
                  const isRoot = acc.email.toLowerCase() === 'info@tecstellar.com';
                  return (
                    <tr key={acc.id || acc.email} className="hover:bg-[#F8F3F0]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#FFEDD5] text-[#C2410C] font-bold text-xs flex items-center justify-center shrink-0">
                            {(acc.name || acc.email || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{acc.name}</div>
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
                              <span>Strict Limits ({acc.allowed_modules?.length || 0} pages)</span>
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {(acc.allowed_modules || []).slice(0, 5).map((mId) => (
                                <span
                                  key={mId}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                                >
                                  {moduleLabelMap.get(mId) || mId}
                                </span>
                              ))}
                              {(acc.allowed_modules || []).length > 5 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                                  +{(acc.allowed_modules || []).length - 5} more
                                </span>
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
                        {isAdminOrSuperAdmin && !isRoot ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(acc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-[#FFEDD5] text-slate-800 text-[11px] font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-[#EA580C]" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(acc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Protected</span>
                        )}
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
    </div>
  );
}
