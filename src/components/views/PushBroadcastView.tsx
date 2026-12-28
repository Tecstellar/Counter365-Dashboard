'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BackendEngagementOverview,
  BackendPushBroadcast,
  EngagementAudienceSegment,
  cancelPushBroadcast,
  createPushBroadcast,
  deletePushBroadcast,
  fetchEngagementOverview,
  updateScheduledPushBroadcast,
  uploadEngagementImage,
} from '../../lib/engagementApi';
import {
  AUDIENCE_OPTIONS,
  AudienceTargetingFields,
  EngagementKpiCards,
  formatEngagementDateTime,
  getAudienceHelper,
  getAudienceLabel,
  toLocalDateTimeInputValue,
} from './EngagementShared';

interface Props {
  initialMode?: 'compose' | 'scheduled_dashboard';
  defaultFilter?: 'all' | 'scheduled';
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function getMinScheduleInput(): string {
  return toLocalDateTimeInputValue(new Date(Date.now() + 60_000));
}

function StatusBadge({ status }: { status: BackendPushBroadcast['status'] }) {
  if (status === 'sent') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-ink text-white text-[10px] font-semibold">
        Sent
      </span>
    );
  }
  if (status === 'scheduled') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-page border border-ink text-ink text-[10px] font-semibold">
        <Clock className="w-2.5 h-2.5" />
        Scheduled
      </span>
    );
  }
  if (status === 'processing') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-page border border-line text-ink text-[10px] font-semibold">
        Sending
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-page border border-line text-ink text-[10px] font-semibold">
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-page border border-line text-muted text-[10px] font-semibold">
      Cancelled
    </span>
  );
}

function PushNotificationPreview({
  title,
  message,
  imageUrl,
}: {
  title: string;
  message: string;
  imageUrl: string;
}) {
  return (
    <div className="rounded-[28px] border-2 border-ink bg-ink text-white p-3.5 shadow-sm max-w-[280px] w-full mx-auto">
      {/* Status bar */}
      <div className="flex items-center justify-between text-[10px] font-semibold text-white/90 px-1 mb-5">
        <span>9:41</span>
        <span>5G · 100%</span>
      </div>

      {/* Live Floating Pop-Up Preview Card */}
      <div className="rounded-2xl bg-white text-ink p-3 shadow-md border border-line space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-md bg-ink text-white text-[10px] font-bold flex items-center justify-center">
              C
            </span>
            <span className="text-[11px] font-bold text-ink">Counter365</span>
          </div>
          <span className="text-[10px] text-muted">now</span>
        </div>

        <div>
          <p className="text-xs font-bold text-ink leading-snug line-clamp-2">
            {title.trim() || 'Notification Title'}
          </p>
          <p className="text-[11px] text-muted leading-snug line-clamp-3 mt-0.5">
            {message.trim() || 'Live floating pop-up notification preview appears here as you type.'}
          </p>
        </div>

        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="w-full h-24 rounded-xl object-cover border border-line"
          />
        ) : null}
      </div>

      <p className="text-center text-[10px] text-white/60 mt-4">Live Floating Pop-Up Preview</p>
    </div>
  );
}

export function PushBroadcastView({
  initialMode,
  defaultFilter,
  onShowToast,
}: Props) {
  const resolvedInitialMode: 'compose' | 'scheduled_dashboard' =
    initialMode || (defaultFilter === 'scheduled' ? 'scheduled_dashboard' : 'compose');

  const [mode, setMode] = useState<'compose' | 'scheduled_dashboard'>(resolvedInitialMode);
  useEffect(() => {
    setMode(resolvedInitialMode);
  }, [resolvedInitialMode]);

  const [overview, setOverview] = useState<BackendEngagementOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Composer State
  const [deliveryMode, setDeliveryMode] = useState<'immediate' | 'scheduled'>('immediate');
  const [scheduledAt, setScheduledAt] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 30 * 60_000))
  );
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<EngagementAudienceSegment>('all');
  const [targetShopId, setTargetShopId] = useState('');
  const [targetState, setTargetState] = useState('all');
  const [targetCity, setTargetCity] = useState('all');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Scheduled Dashboard Filters + Pagination
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [appliedStatus, setAppliedStatus] = useState<string>('all');
  const [appliedDate, setAppliedDate] = useState<string>('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Edit Scheduled Modal
  const [editingItem, setEditingItem] = useState<BackendPushBroadcast | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    const data = await fetchEngagementOverview();
    if (data) setOverview(data);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    const res = await uploadEngagementImage(file);
    setUploadingImage(false);
    if (res.success && res.url) {
      setImageUrl(res.url);
    } else {
      onShowToast?.(res.message || 'Image upload failed', 'error');
    }
  };

  const handleSubmitPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onShowToast?.('Title and Message are required.', 'error');
      return;
    }
    if (audience === 'individual' && !targetShopId) {
      onShowToast?.('Please choose an individual user account.', 'error');
      return;
    }
    if (deliveryMode === 'scheduled') {
      const dt = new Date(scheduledAt);
      if (!scheduledAt || Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
        onShowToast?.('Send on time must be strictly in the future.', 'error');
        return;
      }
    }

    setSubmitting(true);
    const res = await createPushBroadcast({
      title: title.trim(),
      message: message.trim(),
      targetAudience: audience,
      targetShopId: audience === 'individual' ? targetShopId : null,
      targetState: audience === 'individual' ? 'all' : targetState,
      targetCity: audience === 'individual' ? 'all' : targetCity,
      imageUrl: imageUrl || null,
      deliveryMode,
      scheduledAt: deliveryMode === 'scheduled' ? new Date(scheduledAt).toISOString() : null,
    });
    setSubmitting(false);

    if (!res.success) {
      onShowToast?.(res.message || 'Failed to dispatch push notification.', 'error');
      return;
    }

    const createdRecord = res.data;
    if (createdRecord) {
      setOverview((prev) => {
        if (!prev) return prev;
        const nextBroadcasts = [
          createdRecord,
          ...prev.broadcasts.filter((item) => item.id !== createdRecord.id),
        ];
        return {
          ...prev,
          broadcasts: nextBroadcasts,
          kpis: {
            ...prev.kpis,
            pushBroadcasts: nextBroadcasts.length,
            scheduledBroadcasts: nextBroadcasts.filter((b) => b.status === 'scheduled').length,
          },
        };
      });
    }

    if (deliveryMode === 'scheduled') {
      onShowToast?.('Push notification scheduled on server.', 'success');
    } else if (createdRecord && createdRecord.pushSentCount > 0) {
      onShowToast?.(
        `Push notification delivered to ${createdRecord.pushSentCount} device(s).`,
        'success'
      );
    } else if (createdRecord && createdRecord.matchedUsers > 0) {
      onShowToast?.(
        `Notification saved, but 0 active push tokens found (${createdRecord.usersWithoutToken} without token).`,
        'success'
      );
    } else {
      onShowToast?.('Push notification dispatched.', 'success');
    }
    setTitle('');
    setMessage('');
    setImageUrl('');
    await loadData(true);
  };

  const handleReuse = (b: BackendPushBroadcast) => {
    setTitle(b.title || '');
    setMessage(b.message || '');
    setAudience(b.targetAudience || 'all');
    setTargetShopId(b.targetShopId || '');
    setTargetState(b.targetState || 'all');
    setTargetCity(b.targetCity || 'all');
    setImageUrl(b.imageUrl || '');
    setDeliveryMode('immediate');
    setMode('compose');
  };

  const handleCancelScheduled = async (id: string) => {
    if (!confirm('Cancel this scheduled push notification?')) return;
    const ok = await cancelPushBroadcast(id);
    if (ok) {
      setOverview((prev) => {
        if (!prev) return prev;
        const nextBroadcasts = prev.broadcasts.map((item) =>
          item.id === id ? { ...item, status: 'cancelled' as const } : item
        );
        return {
          ...prev,
          broadcasts: nextBroadcasts,
          kpis: {
            ...prev.kpis,
            scheduledBroadcasts: nextBroadcasts.filter((b) => b.status === 'scheduled').length,
          },
        };
      });
      onShowToast?.('Scheduled notification cancelled.', 'success');
      await loadData(true);
    } else {
      onShowToast?.('Could not cancel scheduled notification.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this notification record permanently?')) return;
    const ok = await deletePushBroadcast(id);
    if (ok) {
      setOverview((prev) => {
        if (!prev) return prev;
        const nextBroadcasts = prev.broadcasts.filter((item) => item.id !== id);
        return {
          ...prev,
          broadcasts: nextBroadcasts,
          kpis: {
            ...prev.kpis,
            pushBroadcasts: nextBroadcasts.length,
            scheduledBroadcasts: nextBroadcasts.filter((b) => b.status === 'scheduled').length,
          },
        };
      });
      onShowToast?.('Notification deleted.', 'success');
      await loadData(true);
    } else {
      onShowToast?.('Failed to delete notification.', 'error');
    }
  };

  const openEditModal = (b: BackendPushBroadcast) => {
    setEditingItem(b);
    setEditTitle(b.title || '');
    setEditMessage(b.message || '');
    setEditScheduledAt(toLocalDateTimeInputValue(b.scheduledAt || new Date(Date.now() + 600_000)));
  };

  const handleSaveScheduledEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const dt = new Date(editScheduledAt);
    if (!editTitle.trim() || !editMessage.trim()) {
      onShowToast?.('Title and Message are required.', 'error');
      return;
    }
    if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
      onShowToast?.('Send on time must be strictly in the future.', 'error');
      return;
    }

    setSavingEdit(true);
    const res = await updateScheduledPushBroadcast(editingItem.id, {
      title: editTitle.trim(),
      message: editMessage.trim(),
      scheduledAt: dt.toISOString(),
    });
    setSavingEdit(false);

    if (!res.success) {
      onShowToast?.(res.message || 'Failed to update scheduled push.', 'error');
      return;
    }

    const editedId = editingItem.id;
    const nextTitle = editTitle.trim();
    const nextMessage = editMessage.trim();
    const nextIso = dt.toISOString();
    setOverview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        broadcasts: prev.broadcasts.map((item) =>
          item.id === editedId
            ? { ...item, title: nextTitle, message: nextMessage, scheduledAt: nextIso }
            : item
        ),
      };
    });
    onShowToast?.('Scheduled push updated.', 'success');
    setEditingItem(null);
    await loadData(true);
  };

  const broadcasts = overview?.broadcasts || [];
  const kpis = overview?.kpis || {
    livePopups: 0,
    totalPopups: 0,
    pushBroadcasts: 0,
    scheduledBroadcasts: 0,
    registeredMerchants: 0,
    fcmActiveDevices: 0,
    withoutPushTokenCount: 0,
    pushReachRate: 0,
    wau: 0,
    mau: 0,
    inactive7dCount: 0,
    zeroOrdersCount: 0,
    totalUniqueOpens: 0,
    totalPushOpens: 0,
  };
  const filters = overview?.filters || { states: [], cities: [], stateCityMap: {}, merchants: [] };

  const activeQueue = useMemo(
    () => broadcasts.filter((b) => b.status === 'scheduled' || b.status === 'processing'),
    [broadcasts]
  );

  const filteredDashboardRows = useMemo(() => {
    return broadcasts.filter((b) => {
      if (appliedStatus !== 'all' && b.status !== appliedStatus) return false;
      if (appliedDate) {
        const refDate = (b.scheduledAt || b.sentAt || b.createdAt || '').slice(0, 10);
        if (refDate !== appliedDate) return false;
      }
      return true;
    });
  }, [broadcasts, appliedStatus, appliedDate]);

  const totalPages = Math.max(1, Math.ceil(filteredDashboardRows.length / PAGE_SIZE));
  const paginatedRows = filteredDashboardRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 overflow-x-hidden min-w-0">
      {/* Header with Compose / Scheduled dashboard toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-ink tracking-tight">
            {mode === 'compose' ? 'Push Notification System' : 'Scheduled Notifications'}
          </h1>
          <p className="text-xs text-muted mt-0.5">
            {mode === 'compose'
              ? 'Send immediately or schedule for later. Scheduled messages deliver on the server — no need to keep this page open.'
              : 'Filter, inspect, edit, or cancel scheduled and dispatched push notifications.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-page"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === 'compose' ? 'scheduled_dashboard' : 'compose')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
          >
            {mode === 'compose' ? (
              <>
                <Calendar className="w-3.5 h-3.5" />
                Scheduled dashboard
              </>
            ) : (
              <>
                <Bell className="w-3.5 h-3.5" />
                Compose
              </>
            )}
          </button>
        </div>
      </div>

      {/* MODE A: COMPOSE */}
      {mode === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
          {/* 8-col Main */}
          <div className="lg:col-span-8 space-y-6 min-w-0">
            {/* Composer + Live Floating Preview */}
            <div className="bg-white border border-line rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
              {/* Left 7-col Composer Form */}
              <form onSubmit={handleSubmitPush} className="lg:col-span-7 space-y-4 min-w-0">
                {/* 1. Segmented Control: Send now | Schedule */}
                <div className="grid grid-cols-2 p-1 rounded-xl bg-page border border-line">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('immediate')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      deliveryMode === 'immediate' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                    }`}
                  >
                    Send now
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('scheduled')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      deliveryMode === 'scheduled' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                    }`}
                  >
                    Schedule
                  </button>
                </div>

                {/* 2. Conditional Send on */}
                {deliveryMode === 'scheduled' && (
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Send on</label>
                    <input
                      type="datetime-local"
                      min={getMinScheduleInput()}
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                    />
                  </div>
                )}

                {/* 3. Title (required) */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter notification title..."
                    className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                {/* 4. Message (required 4-row) */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Message</label>
                  <textarea
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write push notification body..."
                    className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink resize-y"
                  />
                </div>

                {/* 5. Audience + Helper + Geo/Individual */}
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Audience</label>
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
                    <p className="text-[11px] text-muted mt-1">{getAudienceHelper(audience)}</p>
                  </div>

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

                {/* 6. Image (optional) */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-ink">Image (optional)</label>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-page text-xs font-semibold text-ink hover:bg-white"
                    >
                      {uploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      {imageUrl ? 'Replace Image' : 'Upload Image'}
                    </button>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-line text-xs font-semibold text-muted hover:text-ink"
                      >
                        <X className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* 7. Full-width primary button */}
                <button
                  type="submit"
                  disabled={submitting || uploadingImage}
                  className="w-full py-2.5 px-4 rounded-xl bg-ink text-white text-xs font-semibold hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : deliveryMode === 'scheduled' ? (
                    <Clock className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {deliveryMode === 'scheduled'
                    ? 'Schedule Push Notification'
                    : 'Send Push Notification'}
                </button>
              </form>

              {/* Right 5-col Live Preview */}
              <div className="lg:col-span-5 flex flex-col items-center justify-center pt-2">
                <PushNotificationPreview title={title} message={message} imageUrl={imageUrl} />
              </div>
            </div>

            {/* Scheduled & Active Progress Queue Card */}
            {activeQueue.length > 0 && (
              <div className="bg-white border border-line rounded-xl p-4 space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-ink" />
                    <h3 className="text-xs font-bold text-ink">
                      Scheduled &amp; Active Progress ({activeQueue.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('scheduled_dashboard')}
                    className="text-[11px] font-semibold text-ink underline"
                  >
                    Open full dashboard
                  </button>
                </div>

                <div className="divide-y divide-line">
                  {activeQueue.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={item.status} />
                          <span className="text-xs font-semibold text-ink truncate">
                            {item.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted mt-0.5">
                          {getAudienceLabel(item.targetAudience)} · Scheduled for{' '}
                          {formatEngagementDateTime(item.scheduledAt)}
                        </p>
                      </div>

                      {item.status === 'scheduled' && (
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="px-2.5 py-1 rounded-lg border border-line text-[11px] font-semibold text-ink hover:bg-page"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelScheduled(item.id)}
                            className="px-2.5 py-1 rounded-lg border border-line text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Notification History Dark-Header Table */}
            <div className="bg-white border border-line rounded-xl overflow-hidden min-w-0">
              <div className="bg-ink text-white px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Notification History ({broadcasts.length})
                </span>
              </div>

              <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-4 py-2.5 bg-page border-b border-line text-[11px] font-semibold text-muted uppercase tracking-wider">
                <div className="col-span-3">Title &amp; Message</div>
                <div className="col-span-2">Audience</div>
                <div className="col-span-1">Status</div>
                <div className="col-span-3">Delivery &amp; Opens</div>
                <div className="col-span-1">Date</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>

              {loading ? (
                <div className="p-8 flex items-center justify-center text-xs text-muted gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading notification history...
                </div>
              ) : broadcasts.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted">
                  No push notifications dispatched yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {broadcasts.slice(0, 30).map((b) => {
                    const tapPct =
                      b.matchedUsers > 0
                        ? Math.round((b.uniqueOpens / b.matchedUsers) * 100)
                        : 0;
                    return (
                      <div
                        key={b.id}
                        className="grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 py-3 items-start lg:items-center text-xs hover:bg-page/60"
                      >
                        <div className="lg:col-span-3 min-w-0">
                          <p className="font-bold text-ink truncate">{b.title}</p>
                          <p className="text-[11px] text-muted line-clamp-2">{b.message}</p>
                        </div>

                        <div className="lg:col-span-2 min-w-0">
                          <span className="inline-flex px-2 py-0.5 rounded bg-page border border-line text-[10px] font-semibold text-ink">
                            {getAudienceLabel(b.targetAudience)}
                          </span>
                        </div>

                        <div className="lg:col-span-1">
                          <StatusBadge status={b.status} />
                        </div>

                        <div className="lg:col-span-3 min-w-0 text-[11px] text-muted space-y-0.5">
                          <p className="text-ink font-medium">
                            {b.pushSentCount} delivered · {b.matchedUsers} matched
                          </p>
                          <p>
                            {b.usersWithoutToken} no token · {b.failedDeliveries} failed
                          </p>
                          <p className="text-ink font-semibold">
                            Opens: {b.uniqueOpens} unique ({tapPct}%) · {b.totalOpens} taps
                          </p>
                        </div>

                        <div className="lg:col-span-1 text-[10px] text-muted">
                          {formatEngagementDateTime(b.sentAt || b.scheduledAt || b.createdAt)}
                        </div>

                        <div className="lg:col-span-2 flex items-center justify-start lg:justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReuse(b)}
                            className="px-2.5 py-1 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page"
                          >
                            Reuse
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(b.id)}
                            className="px-2.5 py-1 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors"
                          >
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

          {/* 4-col Right Sidebar */}
          <div className="lg:col-span-4 space-y-5 min-w-0">
            {/* Push Reach Panel */}
            <div className="bg-white border border-line rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">Push reach</h3>
              <div className="space-y-2.5">
                <div className="rounded-xl bg-page border border-line p-3 flex items-center justify-between">
                  <span className="text-xs text-muted font-medium">Registered Users</span>
                  <span className="text-base font-bold text-ink">
                    {kpis.registeredMerchants.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="rounded-xl bg-page border border-line p-3 flex items-center justify-between">
                  <span className="text-xs text-muted font-medium">
                    Active Push Devices ({kpis.pushReachRate}%)
                  </span>
                  <span className="text-base font-bold text-ink">
                    {kpis.fcmActiveDevices.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="rounded-xl bg-page border border-line p-3 flex items-center justify-between">
                  <span className="text-xs text-muted font-medium">Without Push Token</span>
                  <span className="text-base font-bold text-ink">
                    {kpis.withoutPushTokenCount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Engagement Overview 2x2 grid */}
            <div className="bg-white border border-line rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Live Engagement Overview
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-page border border-line p-3">
                  <p className="text-[11px] text-muted">App WAU / MAU</p>
                  <p className="text-sm font-bold text-ink mt-1">
                    {kpis.wau} / {kpis.mau}
                  </p>
                </div>
                <div className="rounded-xl bg-page border border-line p-3">
                  <p className="text-[11px] text-muted">Inactive 7d+</p>
                  <p className="text-sm font-bold text-ink mt-1">{kpis.inactive7dCount}</p>
                </div>
                <div className="rounded-xl bg-page border border-line p-3">
                  <p className="text-[11px] text-muted">Zero Orders</p>
                  <p className="text-sm font-bold text-ink mt-1">{kpis.zeroOrdersCount}</p>
                </div>
                <div className="rounded-xl bg-page border border-line p-3">
                  <p className="text-[11px] text-muted">Push Opens (U / T)</p>
                  <p className="text-sm font-bold text-ink mt-1">
                    {kpis.totalUniqueOpens} / {kpis.totalPushOpens}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE B: SCHEDULED DASHBOARD */}
      {mode === 'scheduled_dashboard' && (
        <div className="space-y-5 min-w-0">
          {/* KPI Strip */}
          <EngagementKpiCards kpis={kpis} />

          {/* Filter Bar */}
          <div className="bg-white border border-line rounded-xl p-4 flex flex-wrap items-end gap-3 min-w-0">
            <div>
              <label className="block text-[11px] font-semibold text-muted mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
              >
                <option value="all">All</option>
                <option value="scheduled">Scheduled (Pending)</option>
                <option value="processing">Sending</option>
                <option value="sent">Sent</option>
                <option value="cancelled">Cancelled</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-muted mb-1">Date</label>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setAppliedStatus(statusFilter);
                setAppliedDate(dateFilter);
                setPage(1);
              }}
              className="px-4 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setDateFilter('');
                setAppliedStatus('all');
                setAppliedDate('');
                setPage(1);
              }}
              className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-page"
            >
              Clear
            </button>
          </div>

          {/* Paginated Table (10 per page) */}
          <div className="bg-white border border-line rounded-xl overflow-hidden min-w-0">
            <div className="bg-ink text-white px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold">
                Scheduled &amp; Dispatched Queue ({filteredDashboardRows.length})
              </span>
            </div>

            <div className="hidden lg:grid lg:grid-cols-12 gap-2 px-4 py-2.5 bg-page border-b border-line text-[11px] font-semibold text-muted uppercase tracking-wider">
              <div className="col-span-1"># / ID</div>
              <div className="col-span-2">Audience</div>
              <div className="col-span-2">Title</div>
              <div className="col-span-2">Message</div>
              <div className="col-span-1">Scheduled At</div>
              <div className="col-span-1">Status</div>
              <div className="col-span-1">Metrics</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            {paginatedRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted">
                No push notifications match the selected filters.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {paginatedRows.map((b, idx) => {
                  const rowNum = (page - 1) * PAGE_SIZE + idx + 1;
                  const openRate =
                    b.matchedUsers > 0 ? Math.round((b.uniqueOpens / b.matchedUsers) * 100) : 0;

                  return (
                    <div
                      key={b.id}
                      className="grid grid-cols-1 lg:grid-cols-12 gap-2 px-4 py-3 items-start lg:items-center text-xs hover:bg-page/60"
                    >
                      <div className="lg:col-span-1 min-w-0">
                        <span className="font-bold text-ink">#{rowNum}</span>
                        <p className="font-mono text-[10px] text-muted truncate">
                          {b.id.slice(0, 8)}
                        </p>
                      </div>

                      <div className="lg:col-span-2 min-w-0">
                        <span className="inline-flex px-2 py-0.5 rounded bg-page border border-line text-[10px] font-semibold text-ink">
                          {getAudienceLabel(b.targetAudience)}
                        </span>
                      </div>

                      <div className="lg:col-span-2 min-w-0 font-semibold text-ink truncate">
                        {b.title}
                      </div>

                      <div className="lg:col-span-2 min-w-0 text-[11px] text-muted line-clamp-2">
                        {b.message}
                      </div>

                      <div className="lg:col-span-1 text-[10px] text-muted">
                        {formatEngagementDateTime(b.scheduledAt || b.sentAt || b.createdAt)}
                      </div>

                      <div className="lg:col-span-1">
                        <StatusBadge status={b.status} />
                      </div>

                      <div className="lg:col-span-1 text-[11px] text-ink font-medium">
                        {b.pushSentCount} · {b.uniqueOpens} ({openRate}%)
                      </div>

                      <div className="lg:col-span-2 flex flex-wrap items-center justify-start lg:justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReuse(b)}
                          className="px-2 py-1 rounded border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page"
                        >
                          Reuse
                        </button>
                        {b.status === 'scheduled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(b)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-white text-[11px] font-semibold text-ink hover:bg-page"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelScheduled(b.id)}
                              className="px-2 py-1 rounded border border-line bg-white text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors"
                            >
                              Cancel schedule
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(b.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-white text-[11px] font-semibold text-ink hover:bg-ink hover:text-white transition-colors"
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

            {/* Pagination Footer */}
            {filteredDashboardRows.length > PAGE_SIZE && (
              <div className="px-4 py-3 border-t border-line flex items-center justify-between text-xs">
                <span className="text-muted">
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-line bg-white text-ink disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded border border-line bg-white text-ink disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT SCHEDULED NOTIFICATION MODAL */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-line rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">Edit Scheduled Notification</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1 rounded-lg text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveScheduledEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Message</label>
                <textarea
                  rows={3}
                  required
                  value={editMessage}
                  onChange={(e) => setEditMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Send on</label>
                <input
                  type="datetime-local"
                  required
                  min={getMinScheduleInput()}
                  value={editScheduledAt}
                  onChange={(e) => setEditScheduledAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-ink"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-page"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-50"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
