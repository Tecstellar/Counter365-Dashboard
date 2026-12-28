'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ImagePlus,
  Loader2,
  Pause,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BackendEngagementOverview,
  BackendInAppPopup,
  BackendPushBroadcast,
  EngagementAudienceSegment,
  PopupDisplayType,
  PopupFrequency,
  PopupPlacement,
  createInAppPopup,
  createPushBroadcast,
  deleteInAppPopup,
  deletePushBroadcast,
  fetchEngagementOverview,
  toggleInAppPopup,
  updateInAppPopup,
  uploadEngagementImage,
} from '../../lib/engagementApi';
import {
  AUDIENCE_OPTIONS,
  AudienceTargetingFields,
  formatEngagementDateTime,
  getAudienceLabel,
  toLocalDateTimeInputValue,
} from './EngagementShared';

interface Props {
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const DEFAULT_END_DATE = () => new Date(Date.now() + 7 * 86400000);

function formatFrequencyLabel(freq: PopupFrequency): string {
  if (freq === 'once_per_day') return 'Show Once Per Day';
  if (freq === 'every_launch') return 'Show Every Open';
  return 'Show Once Ever';
}

export function InAppPopupsView({ onShowToast }: Props) {
  const [activeTab, setActiveTab] = useState<'popups' | 'push_broadcast'>('popups');
  const [overview, setOverview] = useState<BackendEngagementOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Promo Popups view mode: list vs form (create/edit)
  const [popupMode, setPopupMode] = useState<'list' | 'form'>('list');
  const [editingPopupId, setEditingPopupId] = useState<string | null>(null);
  const [popupSubmitting, setPopupSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingPopupId, setDeletingPopupId] = useState<string | null>(null);

  // Promo Popup exact form fields
  const [title, setTitle] = useState('');
  const [offerText, setOfferText] = useState('');
  const [callNumber, setCallNumber] = useState('');
  const [audience, setAudience] = useState<EngagementAudienceSegment>('all');
  const [targetShopId, setTargetShopId] = useState('');
  const [targetState, setTargetState] = useState('all');
  const [targetCity, setTargetCity] = useState('all');
  const [placement, setPlacement] = useState<PopupPlacement>('full_screen_75');
  const [displayType, setDisplayType] = useState<PopupDisplayType>('single_image');
  const [frequency, setFrequency] = useState<PopupFrequency>('once_ever');
  const [images, setImages] = useState<string[]>([]);
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [startsAt, setStartsAt] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [endsAt, setEndsAt] = useState(() => toLocalDateTimeInputValue(DEFAULT_END_DATE()));
  const [canDismiss, setCanDismiss] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const popupFileRef = useRef<HTMLInputElement>(null);

  // Push Broadcast Tab state (inside Broadcast System)
  const [broadcastMode, setBroadcastMode] = useState<'list' | 'form'>('list');
  const [bTitle, setBTitle] = useState('');
  const [bMessage, setBMessage] = useState('');
  const [bAudience, setBAudience] = useState<EngagementAudienceSegment>('all');
  const [bShopId, setBShopId] = useState('');
  const [bState, setBState] = useState('all');
  const [bCity, setBCity] = useState('all');
  const [bImageUrl, setBImageUrl] = useState('');
  const [bUploading, setBUploading] = useState(false);
  const [bSubmitting, setBSubmitting] = useState(false);
  const broadcastFileRef = useRef<HTMLInputElement>(null);

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    const data = await fetchEngagementOverview();
    if (data) setOverview(data);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const resetPopupForm = () => {
    setEditingPopupId(null);
    setTitle('');
    setOfferText('');
    setCallNumber('');
    setAudience('all');
    setTargetShopId('');
    setTargetState('all');
    setTargetCity('all');
    setPlacement('full_screen_75');
    setDisplayType('single_image');
    setFrequency('once_ever');
    setImages([]);
    setPreviewSlideIdx(0);
    setStartsAt(toLocalDateTimeInputValue(new Date()));
    setEndsAt(toLocalDateTimeInputValue(DEFAULT_END_DATE()));
    setCanDismiss(true);
    setIsActive(true);
  };

  const openCreatePopup = () => {
    resetPopupForm();
    setPopupMode('form');
  };

  const openEditPopup = (p: BackendInAppPopup) => {
    setEditingPopupId(p.id);
    setTitle(p.title || '');
    setOfferText(p.offerText || '');
    setCallNumber(p.callNumber || '');
    setAudience(p.targetAudience || 'all');
    setTargetShopId(p.targetShopId || '');
    setTargetState(p.targetState || 'all');
    setTargetCity(p.targetCity || 'all');
    setPlacement(p.placement || 'full_screen_75');
    setDisplayType(p.displayType || 'single_image');
    setFrequency(p.frequency || 'once_ever');
    setImages(Array.isArray(p.images) ? p.images : []);
    setPreviewSlideIdx(0);
    setStartsAt(toLocalDateTimeInputValue(p.startDate));
    setEndsAt(toLocalDateTimeInputValue(p.endDate));
    setCanDismiss(p.dismissible !== false);
    setIsActive(p.isActive !== false);
    setPopupMode('form');
  };

  const handlePopupFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingImages(true);
    const uploadedUrls: string[] = [];
    for (const file of files) {
      const res = await uploadEngagementImage(file);
      if (res.success && res.url) {
        uploadedUrls.push(res.url);
      } else {
        onShowToast?.(res.message || 'Image upload failed', 'error');
      }
    }
    setUploadingImages(false);

    if (uploadedUrls.length > 0) {
      setImages((prev) => {
        const next = displayType === 'single_image' ? [uploadedUrls[0]] : [...prev, ...uploadedUrls].slice(0, 10);
        return next;
      });
      setPreviewSlideIdx(0);
    }
  };

  const handleSavePopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (images.length === 0) {
      onShowToast?.('Please upload at least one Creative Image.', 'error');
      return;
    }
    if (audience === 'individual' && !targetShopId) {
      onShowToast?.('Please select an individual user.', 'error');
      return;
    }

    setPopupSubmitting(true);
    const payload = {
      title: title.trim() || null,
      offerText: offerText.trim() || null,
      callNumber: callNumber.trim() || null,
      targetAudience: audience,
      targetShopId: audience === 'individual' ? targetShopId : null,
      targetState: audience === 'individual' ? 'all' : targetState,
      targetCity: audience === 'individual' ? 'all' : targetCity,
      placement,
      displayType,
      frequency,
      images: displayType === 'single_image' ? images.slice(0, 1) : images,
      dismissible: canDismiss,
      isActive,
      startDate: new Date(startsAt).toISOString(),
      endDate: new Date(endsAt).toISOString(),
    };

    const res = editingPopupId
      ? await updateInAppPopup(editingPopupId, payload)
      : await createInAppPopup(payload);

    setPopupSubmitting(false);

    if (!res.success) {
      onShowToast?.(res.message || 'Could not save promo popup.', 'error');
      return;
    }

    if (res.data) {
      const savedPopup = res.data;
      setOverview((prev) => {
        if (!prev) return prev;
        const exists = prev.popups.some((item) => item.id === savedPopup.id);
        const nextPopups = exists
          ? prev.popups.map((item) => (item.id === savedPopup.id ? savedPopup : item))
          : [savedPopup, ...prev.popups];
        return { ...prev, popups: nextPopups };
      });
    }
    onShowToast?.(editingPopupId ? 'Promo popup updated.' : 'Promo popup created.', 'success');
    resetPopupForm();
    setPopupMode('list');
    await loadOverview(true);
  };

  const handleTogglePopup = async (p: BackendInAppPopup, nextActive: boolean) => {
    setTogglingId(p.id);
    const ok = await toggleInAppPopup(p.id, nextActive);
    setTogglingId(null);
    if (ok) {
      onShowToast?.(nextActive ? 'Popup set Live now.' : 'Popup stopped.', 'success');
      void loadOverview(true);
    } else {
      onShowToast?.('Failed to update popup status.', 'error');
    }
  };

  const handleDeletePopup = async (id: string) => {
    if (!confirm('Delete this promo popup permanently?')) return;
    setDeletingPopupId(id);
    const ok = await deleteInAppPopup(id);
    setDeletingPopupId(null);
    if (ok) {
      onShowToast?.('Promo popup deleted.', 'success');
      void loadOverview(true);
    } else {
      onShowToast?.('Failed to delete popup.', 'error');
    }
  };

  // Push Broadcast tab handlers
  const handleBroadcastImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBUploading(true);
    const res = await uploadEngagementImage(file);
    setBUploading(false);
    if (res.success && res.url) {
      setBImageUrl(res.url);
    } else {
      onShowToast?.(res.message || 'Image upload failed', 'error');
    }
  };

  const handleSendBroadcastFromTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() && !bMessage.trim()) {
      onShowToast?.('Please enter a Title or Message.', 'error');
      return;
    }
    if (bAudience === 'individual' && !bShopId) {
      onShowToast?.('Please select an individual user.', 'error');
      return;
    }

    setBSubmitting(true);
    const res = await createPushBroadcast({
      title: bTitle.trim() || null,
      message: bMessage.trim() || null,
      targetAudience: bAudience,
      targetShopId: bAudience === 'individual' ? bShopId : null,
      targetState: bAudience === 'individual' ? 'all' : bState,
      targetCity: bAudience === 'individual' ? 'all' : bCity,
      imageUrl: bImageUrl || null,
      deliveryMode: 'immediate',
    });
    setBSubmitting(false);

    if (!res.success) {
      onShowToast?.(res.message || 'Failed to send broadcast.', 'error');
      return;
    }

    if (res.data) {
      const created = res.data;
      setOverview((prev) => {
        if (!prev) return prev;
        const nextBroadcasts = [
          created,
          ...prev.broadcasts.filter((item) => item.id !== created.id),
        ];
        return {
          ...prev,
          broadcasts: nextBroadcasts,
          kpis: { ...prev.kpis, pushBroadcasts: nextBroadcasts.length },
        };
      });
    }
    onShowToast?.(
      res.data && res.data.pushSentCount > 0
        ? `Push broadcast delivered to ${res.data.pushSentCount} device(s).`
        : 'Push broadcast sent.',
      'success'
    );
    setBTitle('');
    setBMessage('');
    setBImageUrl('');
    setBroadcastMode('list');
    await loadOverview(true);
  };

  const handleReuseBroadcast = (b: BackendPushBroadcast) => {
    setBTitle(b.title || '');
    setBMessage(b.message || '');
    setBAudience(b.targetAudience || 'all');
    setBShopId(b.targetShopId || '');
    setBState(b.targetState || 'all');
    setBCity(b.targetCity || 'all');
    setBImageUrl(b.imageUrl || '');
    setBroadcastMode('form');
  };

  const handleDeleteBroadcast = async (id: string) => {
    if (!confirm('Delete this push broadcast record?')) return;
    const ok = await deletePushBroadcast(id);
    if (ok) {
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              broadcasts: prev.broadcasts.filter((item) => item.id !== id),
            }
          : prev
      );
      onShowToast?.('Broadcast deleted.', 'success');
      await loadOverview(true);
    } else {
      onShowToast?.('Failed to delete broadcast.', 'error');
    }
  };

  const popups = overview?.popups || [];
  const broadcasts = overview?.broadcasts || [];
  const filters = overview?.filters || { states: [], cities: [], stateCityMap: {}, merchants: [] };

  const activeSlideImage =
    images.length > 0 ? images[Math.min(previewSlideIdx, images.length - 1)] : null;

  return (
    <div className="space-y-6 overflow-x-hidden min-w-0">
      {/* Page Header & Top Segmented Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-ink tracking-tight">Broadcast System</h1>
          <p className="text-xs text-muted mt-0.5">
            Configure promo popups and targeted push broadcasts.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-page border border-line self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('popups');
              setPopupMode('list');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'popups'
                ? 'bg-ink text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            Promo Popups
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('push_broadcast');
              setBroadcastMode('list');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'push_broadcast'
                ? 'bg-ink text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            Push Broadcast
          </button>
        </div>
      </div>

      {/* TAB 1: PROMO POPUPS */}
      {activeTab === 'popups' && (
        <>
          {popupMode === 'list' ? (
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={openCreatePopup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Popup
                </button>
              </div>

              <div className="bg-white border border-line rounded-xl overflow-hidden min-w-0">
                {/* Dark Header Bar */}
                <div className="bg-ink text-white px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wide">
                    All Popups ({popups.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => loadOverview(true)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/20 text-[11px] font-medium text-white hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {/* 12-Col Responsive Grid Header */}
                <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-4 py-2.5 bg-page border-b border-line text-[11px] font-semibold text-muted uppercase tracking-wider">
                  <div className="col-span-3">Title &amp; Offer</div>
                  <div className="col-span-2">Audience &amp; Placement</div>
                  <div className="col-span-2">Type, Freq &amp; Media</div>
                  <div className="col-span-2">Schedule &amp; Status</div>
                  <div className="col-span-3 text-right">Actions</div>
                </div>

                {loading ? (
                  <div className="p-8 flex items-center justify-center text-xs text-muted gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading promo popups...
                  </div>
                ) : popups.length === 0 ? (
                  <div className="p-10 text-center text-xs text-muted">
                    No promo popups created yet. Click <span className="font-semibold text-ink">+ New Popup</span> to create one.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {popups.map((p) => {
                      const geoLabel =
                        p.targetAudience === 'individual'
                          ? 'Individual'
                          : [
                              p.targetState && p.targetState !== 'all' ? p.targetState : 'All States',
                              p.targetCity && p.targetCity !== 'all' ? p.targetCity : 'All Cities',
                            ].join(' · ');

                      return (
                        <div
                          key={p.id}
                          className="grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 py-3.5 items-start lg:items-center text-xs hover:bg-page/60 transition-colors min-w-0"
                        >
                          {/* 1. Title & Offer */}
                          <div className="lg:col-span-3 min-w-0 space-y-1">
                            <p className="font-bold text-ink truncate">{p.title || 'Untitled'}</p>
                            {p.offerText ? (
                              <p className="text-[11px] text-muted line-clamp-2">{p.offerText}</p>
                            ) : null}
                            {p.callNumber ? (
                              <p className="inline-flex items-center gap-1 text-[11px] font-mono text-ink bg-page border border-line px-1.5 py-0.5 rounded">
                                <Phone className="w-3 h-3" />
                                {p.callNumber}
                              </p>
                            ) : null}
                          </div>

                          {/* 2. Audience & Placement */}
                          <div className="lg:col-span-2 min-w-0 space-y-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-page border border-line text-[11px] font-semibold text-ink">
                              {getAudienceLabel(p.targetAudience)}
                            </span>
                            <p className="text-[11px] text-muted truncate">{geoLabel}</p>
                            <p className="text-[11px] font-medium text-ink">
                              {p.placement === 'banner_25' ? 'Home Offer Banner' : 'Fullscreen Popup'}
                            </p>
                          </div>

                          {/* 3. Type, Freq & Media */}
                          <div className="lg:col-span-2 min-w-0 space-y-1">
                            <p className="text-[11px] font-medium text-ink">
                              {p.displayType === 'carousel' ? 'Multiple Slides' : 'Single Image'}
                            </p>
                            <p className="text-[11px] text-muted">{formatFrequencyLabel(p.frequency)}</p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[11px] text-muted">Images: {p.images.length}</span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-ink text-white text-[10px] font-semibold">
                                Views: {p.viewsCount}
                              </span>
                            </div>
                          </div>

                          {/* 4. Schedule & Status */}
                          <div className="lg:col-span-2 min-w-0 space-y-1">
                            <div>
                              {p.isActive ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-ink text-white text-[11px] font-semibold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                  Live now
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-page border border-line text-muted text-[11px] font-semibold">
                                  Stopped
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-muted leading-snug">
                              Scheduled: {formatEngagementDateTime(p.startDate)} →{' '}
                              {formatEngagementDateTime(p.endDate)}
                            </p>
                            <p className="text-[10px] text-muted">
                              Created: {formatEngagementDateTime(p.createdAt)}
                            </p>
                          </div>

                          {/* 5. Actions: 4 Separate Responsive Buttons */}
                          <div className="lg:col-span-3 flex flex-wrap items-center justify-start lg:justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={p.isActive || togglingId === p.id}
                              onClick={() => handleTogglePopup(p, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Play className="w-3 h-3" />
                              Push
                            </button>
                            <button
                              type="button"
                              disabled={!p.isActive || togglingId === p.id}
                              onClick={() => handleTogglePopup(p, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Pause className="w-3 h-3" />
                              Stop
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditPopup(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingPopupId === p.id}
                              onClick={() => handleDeletePopup(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors disabled:opacity-40"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* MODE 2: CREATE / EDIT PROMO POPUP */
            <div className="space-y-4 min-w-0">
              <button
                type="button"
                onClick={() => {
                  resetPopupForm();
                  setPopupMode('list');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to list
              </button>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
                {/* 7-col Form */}
                <form
                  onSubmit={handleSavePopup}
                  className="lg:col-span-7 bg-white border border-line rounded-xl p-5 space-y-4 min-w-0"
                >
                  <h2 className="text-sm font-bold text-ink">
                    {editingPopupId ? 'Edit Promo Popup' : 'Create Promo Popup'}
                  </h2>

                  {/* 1. Title (optional) */}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Title (optional)
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Festive Billing Offer"
                      className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                    />
                  </div>

                  {/* 2. Offer Text (optional) */}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Offer Text (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={offerText}
                      onChange={(e) => setOfferText(e.target.value)}
                      placeholder="Describe the offer or callout text..."
                      className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink resize-none"
                    />
                  </div>

                  {/* 3. Call Number (optional) */}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Call Number (optional)
                    </label>
                    <input
                      type="tel"
                      value={callNumber}
                      onChange={(e) => setCallNumber(e.target.value)}
                      placeholder="e.g. +91 98765 43210"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                    />
                  </div>

                  {/* 4. Audience + Geo/Individual */}
                  <div className="space-y-2.5">
                    <label className="block text-xs font-semibold text-ink">Audience</label>
                    <select
                      value={audience}
                      onChange={(e) => {
                        const val = e.target.value as EngagementAudienceSegment;
                        setAudience(val);
                        if (val === 'individual') {
                          setTargetState('all');
                          setTargetCity('all');
                        } else {
                          setTargetShopId('');
                        }
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                    >
                      {AUDIENCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <AudienceTargetingFields
                      audience={audience}
                      targetShopId={targetShopId}
                      targetState={targetState}
                      targetCity={targetCity}
                      states={filters.states}
                      cities={filters.cities}
                      stateCityMap={filters.stateCityMap}
                      merchants={filters.merchants}
                      onChangeShopId={setTargetShopId}
                      onChangeState={setTargetState}
                      onChangeCity={setTargetCity}
                    />
                  </div>

                  {/* 5. 3-column row: Placement | Display Type | Frequency */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Placement</label>
                      <select
                        value={placement}
                        onChange={(e) => setPlacement(e.target.value as PopupPlacement)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                      >
                        <option value="banner_25">Home Offer Banner</option>
                        <option value="full_screen_75">Fullscreen Popup</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Display Type
                      </label>
                      <select
                        value={displayType}
                        onChange={(e) => {
                          const next = e.target.value as PopupDisplayType;
                          setDisplayType(next);
                          if (next === 'single_image' && images.length > 1) {
                            setImages((prev) => prev.slice(0, 1));
                            setPreviewSlideIdx(0);
                          }
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                      >
                        <option value="single_image">Single Image</option>
                        <option value="carousel">Multiple Slides</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Frequency</label>
                      <select
                        value={frequency}
                        onChange={(e) => setFrequency(e.target.value as PopupFrequency)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                      >
                        <option value="once_ever">Show Once Ever</option>
                        <option value="once_per_day">Show Once Per Day</option>
                        <option value="every_launch">Show Every Open</option>
                      </select>
                    </div>
                  </div>

                  {/* 6. Creative Image(s) * — Choose File */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-ink">
                      Creative Image(s) *
                    </label>
                    <input
                      ref={popupFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple={displayType === 'carousel'}
                      onChange={handlePopupFilesSelected}
                      className="hidden"
                    />
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={uploadingImages}
                        onClick={() => popupFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-page text-xs font-semibold text-ink hover:bg-white transition-colors disabled:opacity-50"
                      >
                        {uploadingImages ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        Choose File
                      </button>
                      <span className="text-[11px] text-muted">
                        {displayType === 'carousel'
                          ? 'Upload 1–10 slides (JPG, PNG, WEBP, GIF)'
                          : 'Upload 1 creative image'}
                      </span>
                    </div>

                    {images.length > 0 && (
                      <div className="flex flex-wrap gap-2.5 pt-1">
                        {images.map((url, idx) => (
                          <div
                            key={`${idx}-${url.slice(0, 24)}`}
                            onClick={() => setPreviewSlideIdx(idx)}
                            className={`relative w-16 h-16 rounded-lg border overflow-hidden cursor-pointer ${
                              previewSlideIdx === idx ? 'border-2 border-ink' : 'border-line'
                            }`}
                          >
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setImages((prev) => prev.filter((_, i) => i !== idx));
                                setPreviewSlideIdx(0);
                              }}
                              className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-ink text-white flex items-center justify-center text-[10px]"
                              title="Remove image"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 7. Starts At & Ends At */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Starts At</label>
                      <input
                        type="datetime-local"
                        value={startsAt}
                        onChange={(e) => setStartsAt(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Ends At</label>
                      <input
                        type="datetime-local"
                        value={endsAt}
                        onChange={(e) => setEndsAt(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                      />
                    </div>
                  </div>

                  {/* 8. Checkboxes */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={canDismiss}
                        onChange={(e) => setCanDismiss(e.target.checked)}
                        className="rounded border-line accent-ink"
                      />
                      User can dismiss popup
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="rounded border-line accent-ink"
                      />
                      Active (Live now)
                    </label>
                  </div>

                  {/* 9. Submit + Cancel */}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={popupSubmitting || uploadingImages}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-50"
                    >
                      {popupSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {editingPopupId ? 'Save Changes' : 'Create Popup'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetPopupForm();
                        setPopupMode('list');
                      }}
                      className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-page"
                    >
                      Cancel
                    </button>
                  </div>
                </form>

                {/* 5-col Live Mobile Preview */}
                <div className="lg:col-span-5 bg-white border border-line rounded-xl p-5 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between mb-4">
                    <span className="text-xs font-bold text-ink">Live Mobile Preview</span>
                    <span className="text-[11px] text-muted">
                      {placement === 'banner_25' ? 'Home Offer Banner' : 'Fullscreen Popup'}
                    </span>
                  </div>

                  <div className="w-full max-w-[260px] rounded-[28px] border-2 border-ink bg-page p-3 shadow-sm">
                    {/* Status Bar */}
                    <div className="flex items-center justify-between px-2 pb-2 text-[10px] font-semibold text-ink">
                      <span>9:41</span>
                      <div className="w-14 h-3 rounded-full bg-ink" />
                      <span>100%</span>
                    </div>

                    {placement === 'full_screen_75' ? (
                      <div className="relative rounded-2xl bg-white border border-line overflow-hidden h-[270px] flex flex-col">
                        {canDismiss && (
                          <span className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-white/90 border border-line text-ink flex items-center justify-center text-xs font-bold">
                            ×
                          </span>
                        )}
                        <div className="relative h-[145px] bg-page flex items-center justify-center overflow-hidden">
                          {activeSlideImage ? (
                            <img
                              src={activeSlideImage}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] text-muted">Creative Preview</span>
                          )}

                          {displayType === 'carousel' && images.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSlideIdx((i) => (i - 1 + images.length) % images.length)
                                }
                                className="absolute left-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/90 border border-line flex items-center justify-center text-ink"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPreviewSlideIdx((i) => (i + 1) % images.length)}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/90 border border-line flex items-center justify-center text-ink"
                              >
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>

                        <div className="p-3 flex-1 flex flex-col justify-between">
                          <div>
                            <p className="text-xs font-bold text-ink line-clamp-1">
                              {title.trim() || 'Offer Title'}
                            </p>
                            <p className="text-[10px] text-muted mt-0.5 line-clamp-2">
                              {offerText.trim() || 'Offer description preview will appear here.'}
                            </p>
                          </div>
                          {callNumber.trim() ? (
                            <div className="w-full py-1.5 px-2.5 rounded-lg bg-ink text-white text-[10px] font-semibold text-center flex items-center justify-center gap-1">
                              <Phone className="w-3 h-3" />
                              Call {callNumber.trim()}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      /* Home Offer Banner Preview */
                      <div className="h-[270px] flex flex-col justify-end">
                        <div className="relative rounded-xl bg-white border border-line p-2.5 flex items-center gap-2.5 shadow-sm">
                          {canDismiss && (
                            <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-page border border-line text-ink flex items-center justify-center text-[10px]">
                              ×
                            </span>
                          )}
                          <div className="w-12 h-12 rounded-lg bg-page border border-line overflow-hidden flex-shrink-0 flex items-center justify-center">
                            {activeSlideImage ? (
                              <img
                                src={activeSlideImage}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[9px] text-muted">Img</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 pr-4">
                            <p className="text-[11px] font-bold text-ink truncate">
                              {title.trim() || 'Home Offer Banner'}
                            </p>
                            <p className="text-[10px] text-muted line-clamp-2">
                              {offerText.trim() || 'Compact banner offer details.'}
                            </p>
                            {callNumber.trim() ? (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-ink text-white text-[9px] font-semibold">
                                <Phone className="w-2.5 h-2.5" />
                                Call {callNumber.trim()}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: PUSH BROADCAST */}
      {activeTab === 'push_broadcast' && (
        <>
          {broadcastMode === 'list' ? (
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setBTitle('');
                    setBMessage('');
                    setBAudience('all');
                    setBShopId('');
                    setBState('all');
                    setBCity('all');
                    setBImageUrl('');
                    setBroadcastMode('form');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Broadcast
                </button>
              </div>

              <div className="bg-white border border-line rounded-xl overflow-hidden min-w-0">
                <div className="bg-ink text-white px-4 py-3 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide">
                    Push Broadcasts ({broadcasts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => loadOverview(true)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/20 text-[11px] font-medium text-white hover:bg-white/10"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-4 py-2.5 bg-page border-b border-line text-[11px] font-semibold text-muted uppercase tracking-wider">
                  <div className="col-span-4">Title &amp; Message</div>
                  <div className="col-span-2">Audience</div>
                  <div className="col-span-2">Image &amp; Status</div>
                  <div className="col-span-2">Deliveries &amp; Date</div>
                  <div className="col-span-2 text-right">Actions</div>
                </div>

                {broadcasts.length === 0 ? (
                  <div className="p-10 text-center text-xs text-muted">
                    No push broadcasts sent yet.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {broadcasts.map((b) => (
                      <div
                        key={b.id}
                        className="grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 py-3.5 items-start lg:items-center text-xs hover:bg-page/60"
                      >
                        <div className="lg:col-span-4 min-w-0">
                          <p className="font-bold text-ink truncate">{b.title}</p>
                          <p className="text-[11px] text-muted line-clamp-2 mt-0.5">{b.message}</p>
                        </div>

                        <div className="lg:col-span-2 min-w-0">
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-page border border-line text-[11px] font-semibold text-ink">
                            {getAudienceLabel(b.targetAudience)}
                          </span>
                          <p className="text-[11px] text-muted mt-1 truncate">
                            {b.targetAudience === 'individual'
                              ? 'Single Account'
                              : `${b.targetState || 'All States'} · ${b.targetCity || 'All Cities'}`}
                          </p>
                        </div>

                        <div className="lg:col-span-2 min-w-0 space-y-1">
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-page border border-line text-[10px] font-semibold text-ink uppercase">
                            {b.status}
                          </span>
                          <p className="text-[11px] text-muted">
                            {b.imageUrl ? 'With image' : 'Text only'}
                          </p>
                        </div>

                        <div className="lg:col-span-2 min-w-0 space-y-0.5">
                          <p className="text-[11px] font-semibold text-ink">
                            {b.pushSentCount} sent / {b.matchedUsers} matched
                          </p>
                          <p className="text-[10px] text-muted">
                            {formatEngagementDateTime(b.sentAt || b.scheduledAt || b.createdAt)}
                          </p>
                        </div>

                        <div className="lg:col-span-2 flex flex-wrap items-center justify-start lg:justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReuseBroadcast(b)}
                            className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page"
                          >
                            Reuse
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBroadcast(b.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* COMPOSE PUSH BROADCAST */
            <div className="space-y-4 min-w-0">
              <button
                type="button"
                onClick={() => setBroadcastMode('list')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to list
              </button>

              <form
                onSubmit={handleSendBroadcastFromTab}
                className="max-w-2xl bg-white border border-line rounded-xl p-5 space-y-4"
              >
                <h2 className="text-sm font-bold text-ink">Compose Push Broadcast</h2>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Title (optional)
                  </label>
                  <input
                    type="text"
                    value={bTitle}
                    onChange={(e) => setBTitle(e.target.value)}
                    placeholder="Broadcast title..."
                    className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Message (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={bMessage}
                    onChange={(e) => setBMessage(e.target.value)}
                    placeholder="Write push broadcast message..."
                    className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-ink">Audience</label>
                  <select
                    value={bAudience}
                    onChange={(e) => {
                      const val = e.target.value as EngagementAudienceSegment;
                      setBAudience(val);
                      if (val === 'individual') {
                        setBState('all');
                        setBCity('all');
                      } else {
                        setBShopId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                  >
                    {AUDIENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <AudienceTargetingFields
                    audience={bAudience}
                    targetShopId={bShopId}
                    targetState={bState}
                    targetCity={bCity}
                    states={filters.states}
                    cities={filters.cities}
                    stateCityMap={filters.stateCityMap}
                    merchants={filters.merchants}
                    onChangeShopId={setBShopId}
                    onChangeState={setBState}
                    onChangeCity={setBCity}
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-ink">
                    Image (optional) — Choose File
                  </label>
                  <input
                    ref={broadcastFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleBroadcastImageSelected}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={bUploading}
                      onClick={() => broadcastFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-page text-xs font-semibold text-ink hover:bg-white"
                    >
                      {bUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      Choose File
                    </button>
                    {bImageUrl && (
                      <button
                        type="button"
                        onClick={() => setBImageUrl('')}
                        className="text-xs font-semibold text-muted hover:text-ink"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {bImageUrl && (
                    <img
                      src={bImageUrl}
                      alt=""
                      className="w-24 h-16 rounded-lg border border-line object-cover"
                    />
                  )}
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={bSubmitting || bUploading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-50"
                  >
                    {bSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Send Broadcast
                  </button>
                  <button
                    type="button"
                    onClick={() => setBroadcastMode('list')}
                    className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-page"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
