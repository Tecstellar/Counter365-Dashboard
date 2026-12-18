'use client';

import React, { useEffect, useState } from 'react';
import { Button, Checkbox, Input, Modal, Select, Tag } from 'antd';
import {
  CloseOutlined,
  ClockCircleOutlined,
  MessageOutlined,
  PhoneOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  AdminResponse,
  extractDealTier,
  formatDealTierBadge,
  normalizeResponseCategory,
} from '../../services/responseService';
import { submitCustomerTrackingResponse } from '../../services/customerTrackingService';

export const HEAR_ABOUT_COUNTER365_SOURCES = [
  'WhatsApp',
  'Google Search',
  'Instagram / Social Media',
  'Friend / Referral',
  'Cold Call / Direct Outreach',
  'Walk-in / Flyer',
  'Other',
] as const;

export const COUNTER365_BUSINESS_TYPES = [
  'Tea Shop',
  'Cafe',
  'Fast Food',
  'Restaurant',
  'Bakery',
  'Other',
] as const;

export const DEMO_STATUSES = ['WhatsApp Demo', 'Call Demo', 'No Demo'] as const;

export const POSITIVE_LEVEL_OPTIONS: Array<{
  value: 'Hot Deal' | 'Average' | 'Okay';
  label: string;
}> = [
  { value: 'Hot Deal', label: 'Hot Deal' },
  { value: 'Average', label: 'Average' },
  { value: 'Okay', label: 'Okay' },
];

const FOLLOWUP_HOURS = [
  '09 AM',
  '10 AM',
  '11 AM',
  '12 PM',
  '01 PM',
  '02 PM',
  '03 PM',
  '04 PM',
  '05 PM',
  '06 PM',
  '07 PM',
  '08 PM',
];

const FOLLOWUP_MINUTES = ['00', '15', '30', '45'];

function formatLocalDateTimeInput(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function formatTimerDisplay(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatPreviewDateTime(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr.replace('T', ' ');
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function cleanPreviewNote(raw?: string, feedback?: string): string {
  if (feedback && feedback.trim()) return feedback.trim();
  if (!raw) return '—';
  const cleaned = raw
    .replace(/\[.*?\]/g, '')
    .replace(/Employee:\s*[^|]+(\||$)/gi, '')
    .replace(/Email:\s*[^|]+(\||$)/gi, '')
    .replace(/Timer:\s*[^|]+(\||$)/gi, '')
    .trim();
  return cleaned || '—';
}

export interface CustomerResponseModalProps {
  open: boolean;
  shopId: string;
  shopName: string;
  ownerName?: string;
  customerCode?: string;
  phone?: string;
  defaultBusinessType?: string;
  previousResponses: AdminResponse[];
  loggedInEmployeeName: string;
  loggedInEmployeeEmail: string;
  showMarkIncomplete?: boolean;
  onClose: () => void;
  onSaved: (saved: AdminResponse, meta: { markIncompleteOnly: boolean }) => void;
  onError?: (msg: string) => void;
}

export function CustomerResponseModal({
  open,
  shopId,
  shopName,
  ownerName,
  customerCode,
  phone,
  defaultBusinessType = '',
  previousResponses,
  loggedInEmployeeName,
  loggedInEmployeeEmail,
  showMarkIncomplete = true,
  onClose,
  onSaved,
  onError,
}: CustomerResponseModalProps) {
  const [callStatus, setCallStatus] = useState<'Answered' | 'No Answer' | 'Not Reachable'>('Answered');
  const [responseSentiment, setResponseSentiment] = useState<'Positive' | 'Negative' | 'No Response' | ''>('');
  const [dealTier, setDealTier] = useState<'Hot Deal' | 'Average' | 'Okay' | ''>('');
  const [leadSource, setLeadSource] = useState<string>('');
  const [demoStatus, setDemoStatus] = useState<'WhatsApp Demo' | 'Call Demo' | 'No Demo'>('No Demo');
  const [whatsappDemoDate, setWhatsappDemoDate] = useState<string>('');
  const [whatsappDemoHour, setWhatsappDemoHour] = useState<string>('10 AM');
  const [whatsappDemoMin, setWhatsappDemoMin] = useState<string>('00');
  const [businessType, setBusinessType] = useState<string>('');
  const [customerReason, setCustomerReason] = useState<string>('');
  const [customerFeedback, setCustomerFeedback] = useState<string>('');
  const [responseNotes, setResponseNotes] = useState<string>('');
  const [responseDate, setResponseDate] = useState<string>('');
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const [scheduleFollowUp, setScheduleFollowUp] = useState<boolean>(false);
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [followUpHour, setFollowUpHour] = useState<string>('');
  const [followUpMin, setFollowUpMin] = useState<string>('');
  const [followUpPriority, setFollowUpPriority] = useState<string>('Medium');
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [unsavedPromptOpen, setUnsavedPromptOpen] = useState<boolean>(false);

  // Initialize cleanly whenever opened
  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);

    setCallStatus('Answered');
    setResponseSentiment('');
    setDealTier('');
    setLeadSource('');
    setDemoStatus('No Demo');
    setWhatsappDemoDate(tomorrow.toISOString().slice(0, 10));
    setWhatsappDemoHour('10 AM');
    setWhatsappDemoMin('00');
    setBusinessType(defaultBusinessType || '');
    setCustomerReason('');
    setCustomerFeedback('');
    setResponseNotes('');
    setOpenedAt(now);
    setResponseDate(formatLocalDateTimeInput(now));
    setScheduleFollowUp(false);
    setFollowUpDate('');
    setFollowUpHour('');
    setFollowUpMin('');
    setFollowUpPriority('Medium');
    setTimerSeconds(0);
    setFormError('');
    setIsDirty(false);
    setUnsavedPromptOpen(false);
  }, [open, shopId, defaultBusinessType]);

  // Live call duration timer
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [open]);

  const requestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setUnsavedPromptOpen(true);
    } else {
      onClose();
    }
  };

  const handleSelectCallStatus = (status: 'Answered' | 'No Answer' | 'Not Reachable') => {
    setCallStatus(status);
    setIsDirty(true);
    setFormError('');
    if (status === 'Answered') {
      if (responseSentiment === 'No Response') {
        setResponseSentiment('');
      }
    } else {
      setResponseSentiment('No Response');
      setDealTier('');
    }
  };

  const persistResponse = async (markIncompleteOnly = false) => {
    let activeOutcome: 'Positive' | 'Negative' | 'No Response' =
      callStatus !== 'Answered'
        ? 'No Response'
        : responseSentiment === 'Negative'
        ? 'Negative'
        : responseSentiment === 'No Response'
        ? 'No Response'
        : 'Positive';

    if (markIncompleteOnly) {
      activeOutcome = 'No Response';
    } else if (callStatus === 'Answered' && !responseSentiment) {
      setFormError('Select Positive or Negative for Answered calls.');
      return false;
    }

    if (!markIncompleteOnly && activeOutcome === 'Positive' && !dealTier) {
      setFormError('Please select Hot Deal, Average, or Okay for Positive responses.');
      return false;
    }

    const isWhatsappDemo = callStatus === 'Answered' && demoStatus === 'WhatsApp Demo';
    if (!markIncompleteOnly && isWhatsappDemo && !whatsappDemoDate) {
      setFormError('Please select a WhatsApp demo follow-up date.');
      return false;
    }

    setFormError('');
    setIsSaving(true);

    try {
      const durationStr = timerSeconds > 0 ? formatTimerDisplay(timerSeconds) : '';

      const notesParts: string[] = [];
      if (markIncompleteOnly) {
        notesParts.push('[Incomplete Registration]');
      } else if (callStatus === 'Answered') {
        notesParts.push(`[${activeOutcome}]`);
        if (activeOutcome === 'Positive' && dealTier) {
          notesParts.push(`[Deal: ${dealTier}]`);
        }
      } else {
        notesParts.push(`[No Response - ${callStatus}]`);
      }

      if (!markIncompleteOnly && callStatus === 'Answered') {
        if (demoStatus && demoStatus !== 'No Demo') {
          notesParts.push(`Demo: ${demoStatus}`);
          if (isWhatsappDemo && whatsappDemoDate) {
            notesParts.push(`WA Demo Follow-up: ${whatsappDemoDate} ${whatsappDemoHour}:${whatsappDemoMin}`);
          }
        }
        if (leadSource) notesParts.push(`Source: ${leadSource}`);
        if (businessType) notesParts.push(`Business: ${businessType}`);
        if (customerReason.trim()) notesParts.push(`Why: ${customerReason.trim()}`);
        if (customerFeedback.trim()) notesParts.push(`Feedback: "${customerFeedback.trim()}"`);
      }

      if (responseNotes.trim()) notesParts.push(`Notes: ${responseNotes.trim()}`);
      notesParts.push(`Employee: ${loggedInEmployeeName} (${loggedInEmployeeEmail})`);
      if (durationStr) notesParts.push(`Timer: ${durationStr}`);
      if (scheduleFollowUp && followUpDate) {
        notesParts.push(
          `Follow-up: ${followUpDate}${followUpHour ? ` ${followUpHour}` : ''}${
            followUpMin ? `:${followUpMin}` : ''
          } [${followUpPriority}]`
        );
      }

      const openedInputStr = openedAt ? formatLocalDateTimeInput(openedAt) : '';
      const parsedTime =
        openedAt && responseDate === openedInputStr
          ? openedAt
          : responseDate
          ? new Date(responseDate)
          : new Date();
      const exactIso = !isNaN(parsedTime.getTime()) ? parsedTime.toISOString() : new Date().toISOString();

      const saved = await submitCustomerTrackingResponse({
        shop_id: shopId,
        shop_name: shopName,
        employee_name: loggedInEmployeeName,
        employee_email: loggedInEmployeeEmail,
        response_type: markIncompleteOnly ? 'No Answer' : callStatus,
        outcome: activeOutcome,
        sentiment: activeOutcome,
        deal_tier: activeOutcome === 'Positive' ? dealTier : undefined,
        notes: notesParts.join(' | '),
        customer_feedback: callStatus === 'Answered' ? customerFeedback.trim() || undefined : undefined,
        customer_reason: callStatus === 'Answered' ? customerReason.trim() || undefined : undefined,
        business_type: callStatus === 'Answered' ? businessType || undefined : undefined,
        incomplete_registration: markIncompleteOnly,
        lead_source: callStatus === 'Answered' ? leadSource || undefined : undefined,
        demo_status: callStatus === 'Answered' ? demoStatus || undefined : undefined,
        whatsapp_demo_date: isWhatsappDemo ? whatsappDemoDate : undefined,
        whatsapp_demo_hour: isWhatsappDemo ? whatsappDemoHour : undefined,
        whatsapp_demo_min: isWhatsappDemo ? whatsappDemoMin : undefined,
        timer_duration: durationStr || undefined,
        follow_up_date:
          scheduleFollowUp && followUpDate
            ? followUpDate
            : isWhatsappDemo
            ? whatsappDemoDate
            : undefined,
        follow_up_priority: followUpPriority,
        created_at: exactIso,
      });

      setIsDirty(false);
      setUnsavedPromptOpen(false);
      onSaved(saved, { markIncompleteOnly });
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Failed to save customer response.';
      setFormError(msg);
      onError?.(msg);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const isAnswered = callStatus === 'Answered';
  const cleanDigits = (phone || '').replace(/\D/g, '').slice(-10);
  const subtitleShop = (shopName || ownerName || customerCode || shopId).toUpperCase();

  return (
    <>
      <Modal
        open={open}
        onCancel={requestClose}
        footer={null}
        closable={false}
        width={940}
        centered
        destroyOnHidden
        className="cr-ant-modal"
        styles={{
          container: { padding: 0, overflow: 'hidden', borderRadius: 16 },
          body: { padding: 0 },
        }}
      >
        {/* Header Matching IronDrobe */}
        <div className="cr-modal-head">
          <div className="min-w-0">
            <h3>Add response</h3>
            <div className="cr-modal-subtitle">
              <span>{subtitleShop}</span>
              <span style={{ opacity: 0.6 }}>•</span>
              {phone ? (
                <a
                  href={`tel:${phone}`}
                  style={{ color: '#fff', textDecoration: 'underline' }}
                  title={`Dial ${phone}`}
                >
                  <PhoneOutlined style={{ marginRight: 4 }} />
                  {phone}
                </a>
              ) : (
                <span>No phone</span>
              )}
              {cleanDigits ? (
                <a
                  href={`https://wa.me/91${cleanDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#fff' }}
                  title="Chat on WhatsApp"
                >
                  <MessageOutlined />
                </a>
              ) : null}
              {customerCode ? (
                <>
                  <span style={{ opacity: 0.6 }}>•</span>
                  <span style={{ opacity: 0.9 }}>{customerCode}</span>
                </>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="cr-modal-close-btn"
            onClick={requestClose}
            disabled={isSaving}
            aria-label="Close"
            title="Close"
          >
            <CloseOutlined style={{ fontSize: 13 }} />
          </button>
        </div>

        {/* Two-Pane IronDrobe Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistResponse(false);
          }}
        >
          <div className="cr-modal-body">
            {/* LEFT PANE: Preview (N) */}
            <aside className="cr-modal-side">
              <section className="cr-prev-history" aria-label="Previous response history">
                <div className="cr-prev-history-head">
                  <h4>
                    Preview {previousResponses.length > 0 ? `(${previousResponses.length})` : '(0)'}
                  </h4>
                </div>
                {previousResponses.length > 0 ? (
                  <ul className="cr-prev-history-list">
                    {previousResponses.map((item) => {
                      const cat = normalizeResponseCategory(item) || item.outcome;
                      const isPos = cat === 'Positive';
                      const isNeg = cat === 'Negative';
                      const tier = formatDealTierBadge(extractDealTier(item));
                      return (
                        <li
                          key={item.id}
                          className={`cr-prev-history-item ${
                            isPos
                              ? 'cr-prev-history-item--positive'
                              : isNeg
                              ? 'cr-prev-history-item--negative'
                              : ''
                          }`}
                        >
                          <div className="cr-prev-history-top">
                            <div className="flex items-center gap-1 flex-wrap">
                              <Tag
                                color={isPos ? 'green' : isNeg ? 'red' : 'default'}
                                style={{ margin: 0, fontSize: 10, fontWeight: 700 }}
                              >
                                {cat || 'Recorded'}
                              </Tag>
                              {isPos && tier ? (
                                <Tag color="orange" style={{ margin: 0, fontSize: 10, fontWeight: 700 }}>
                                  {tier}
                                </Tag>
                              ) : null}
                            </div>
                            <span className="cr-prev-history-when">
                              {formatPreviewDateTime(item.created_at)}
                            </span>
                          </div>
                          <p className="cr-prev-history-notes">
                            &ldquo;{cleanPreviewNote(item.notes, item.customer_feedback)}&rdquo;
                          </p>
                          <p className="cr-prev-history-meta">
                            Call {item.response_type || '—'} · {item.employee_name || 'Support'}
                            {item.timer_duration ? ` · ${item.timer_duration}` : ''}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400 text-center my-auto py-8">
                    No previous responses yet.
                  </p>
                )}
              </section>
            </aside>

            {/* RIGHT PANE: Main Form */}
            <div className="cr-modal-main">
              {/* ROW 1: Call Status & Response / Positive Level */}
              <div className={`cr-two-col ${isAnswered ? 'cr-two-col--call-status' : ''}`}>
                <div>
                  <span className="cr-section-label">
                    Call Status <span className="text-rose-600">*</span>
                  </span>
                  <div className="cr-pill-group">
                    {(['Answered', 'No Answer', 'Not Reachable'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        className={`cr-pill-btn ${
                          callStatus === status ? 'cr-pill-btn--active' : ''
                        }`}
                        onClick={() => handleSelectCallStatus(status)}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                {isAnswered ? (
                  <div>
                    <span className="cr-section-label">
                      Response <span className="text-rose-600">*</span>
                    </span>
                    <div className="cr-pill-group">
                      <button
                        type="button"
                        className={`cr-pill-btn cr-pill-btn--positive ${
                          responseSentiment === 'Positive' ? 'cr-pill-btn--active' : ''
                        }`}
                        onClick={() => {
                          setResponseSentiment('Positive');
                          setIsDirty(true);
                          setFormError('');
                        }}
                      >
                        Positive
                      </button>
                      <button
                        type="button"
                        className={`cr-pill-btn cr-pill-btn--negative ${
                          responseSentiment === 'Negative' ? 'cr-pill-btn--active' : ''
                        }`}
                        onClick={() => {
                          setResponseSentiment('Negative');
                          setDealTier('');
                          setIsDirty(true);
                          setFormError('');
                        }}
                      >
                        Negative
                      </button>
                    </div>
                    {!responseSentiment ? (
                      <p className="text-[11px] text-slate-400 mt-1 mb-0">
                        Select Positive or Negative.
                      </p>
                    ) : null}

                    {responseSentiment === 'Positive' ? (
                      <div className="mt-2.5">
                        <span className="cr-section-label">
                          Positive Level <span className="text-rose-600">*</span>
                        </span>
                        <div className="cr-pill-group">
                          {POSITIVE_LEVEL_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              className={`cr-pill-btn cr-pill-btn--positive ${
                                dealTier === opt.value ? 'cr-pill-btn--active' : ''
                              }`}
                              onClick={() => {
                                setDealTier(dealTier === opt.value ? '' : opt.value);
                                setIsDirty(true);
                                setFormError('');
                              }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* ROW 2 & 3: Answered Fields */}
              {isAnswered ? (
                <>
                  <div className="cr-two-col">
                    <div>
                      <span className="cr-section-label">How did you hear about Counter365?</span>
                      <Select
                        value={leadSource || undefined}
                        placeholder="Select source"
                        allowClear
                        className="w-full"
                        onChange={(val) => {
                          setLeadSource(val || '');
                          setIsDirty(true);
                        }}
                        options={HEAR_ABOUT_COUNTER365_SOURCES.map((s) => ({
                          value: s,
                          label: s,
                        }))}
                      />
                    </div>

                    <div>
                      <span className="cr-section-label">Demo Status</span>
                      <div className="cr-pill-group">
                        {DEMO_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={`cr-pill-btn ${
                              demoStatus === st ? 'cr-pill-btn--active' : ''
                            }`}
                            onClick={() => {
                              setDemoStatus(demoStatus === st ? 'No Demo' : st);
                              setIsDirty(true);
                              setFormError('');
                            }}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      {demoStatus === 'WhatsApp Demo' ? (
                        <div className="mt-2 p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 grid grid-cols-3 gap-1.5">
                          <input
                            type="date"
                            value={whatsappDemoDate}
                            onChange={(e) => {
                              setWhatsappDemoDate(e.target.value);
                              setIsDirty(true);
                            }}
                            className="col-span-1 px-2 py-1 text-xs rounded border border-emerald-300 bg-white text-slate-800"
                            aria-label="WhatsApp demo date"
                          />
                          <Select
                            size="small"
                            value={whatsappDemoHour}
                            onChange={(val) => {
                              setWhatsappDemoHour(val);
                              setIsDirty(true);
                            }}
                            options={FOLLOWUP_HOURS.map((h) => ({ value: h, label: h }))}
                          />
                          <Select
                            size="small"
                            value={whatsappDemoMin}
                            onChange={(val) => {
                              setWhatsappDemoMin(val);
                              setIsDirty(true);
                            }}
                            options={FOLLOWUP_MINUTES.map((m) => ({ value: m, label: `:${m}` }))}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="cr-two-col cr-two-col--services">
                    <div>
                      <span className="cr-section-label">Business Type</span>
                      <div className="cr-pill-group">
                        {COUNTER365_BUSINESS_TYPES.map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            className={`cr-pill-btn ${
                              businessType === bt ? 'cr-pill-btn--active' : ''
                            }`}
                            onClick={() => {
                              setBusinessType(businessType === bt ? '' : bt);
                              setIsDirty(true);
                            }}
                          >
                            {bt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="cr-section-label">Response Timer</span>
                      <div className="cr-timer-box">
                        <ClockCircleOutlined style={{ marginRight: 6, color: '#EA580C' }} />
                        {formatTimerDisplay(timerSeconds)}
                      </div>
                    </div>
                  </div>
                </>
              ) : null}

              {/* ROW 4: Notes & Customer Feedback / Timer */}
              <div className="cr-two-col">
                <div>
                  <span className="cr-section-label">Notes</span>
                  <Input.TextArea
                    rows={2}
                    value={responseNotes}
                    onChange={(e) => {
                      setResponseNotes(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder={isAnswered ? 'Internal CRM notes...' : 'Optional notes'}
                  />
                </div>

                {isAnswered ? (
                  <div>
                    <span className="cr-section-label">Customer Feedback</span>
                    <Input.TextArea
                      rows={2}
                      value={customerFeedback}
                      onChange={(e) => {
                        setCustomerFeedback(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="What did the customer say?"
                    />
                  </div>
                ) : (
                  <div>
                    <span className="cr-section-label">Response Timer</span>
                    <div className="cr-timer-box">
                      <ClockCircleOutlined style={{ marginRight: 6, color: '#EA580C' }} />
                      {formatTimerDisplay(timerSeconds)}
                    </div>
                  </div>
                )}
              </div>

              {isAnswered ? (
                <div>
                  <span className="cr-section-label">Why / Conversion Reason (Optional)</span>
                  <Input
                    value={customerReason}
                    onChange={(e) => {
                      setCustomerReason(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Reason for positive/negative interest, competitor used, pricing feedback..."
                  />
                </div>
              ) : null}

              {/* ROW 5: Response Date & Reported By */}
              <div className="cr-two-col">
                <div>
                  <span className="cr-section-label">
                    Response Date <span className="text-rose-600">*</span>
                  </span>
                  <input
                    type="datetime-local"
                    value={responseDate}
                    onChange={(e) => {
                      setResponseDate(e.target.value);
                      setIsDirty(true);
                    }}
                    required
                    className="w-full h-[34px] px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>

                <div>
                  <span className="cr-section-label">Reported By</span>
                  <Input value={loggedInEmployeeName} disabled className="font-medium text-slate-700" />
                </div>
              </div>

              {/* ROW 6: Schedule follow-up */}
              <div className="cr-followup-card">
                <Checkbox
                  checked={scheduleFollowUp}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setScheduleFollowUp(checked);
                    setIsDirty(true);
                    if (!checked) {
                      setFollowUpDate('');
                      setFollowUpHour('');
                      setFollowUpMin('');
                    }
                  }}
                >
                  <span className="text-xs font-semibold text-slate-800">Schedule follow-up</span>
                </Checkbox>

                {scheduleFollowUp ? (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                    <div>
                      <span className="cr-section-label">Follow-up Date</span>
                      <input
                        type="date"
                        value={followUpDate}
                        onChange={(e) => {
                          setFollowUpDate(e.target.value);
                          setIsDirty(true);
                        }}
                        required={scheduleFollowUp}
                        className="w-full h-[34px] px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="cr-section-label">Hour</span>
                      <Select
                        className="w-full"
                        value={followUpHour || undefined}
                        placeholder="Hour"
                        disabled={!followUpDate}
                        onChange={(val) => {
                          setFollowUpHour(val || '');
                          setIsDirty(true);
                        }}
                        options={FOLLOWUP_HOURS.map((h) => ({ value: h, label: h }))}
                      />
                    </div>
                    <div>
                      <span className="cr-section-label">Min</span>
                      <Select
                        className="w-full"
                        value={followUpMin || undefined}
                        placeholder="Min"
                        disabled={!followUpDate}
                        onChange={(val) => {
                          setFollowUpMin(val || '');
                          setIsDirty(true);
                        }}
                        options={FOLLOWUP_MINUTES.map((m) => ({ value: m, label: `:${m}` }))}
                      />
                    </div>
                    <div>
                      <span className="cr-section-label">Priority</span>
                      <Select
                        className="w-full"
                        value={followUpPriority}
                        onChange={(val) => {
                          setFollowUpPriority(val);
                          setIsDirty(true);
                        }}
                        options={[
                          { value: 'Low', label: 'Low' },
                          { value: 'Medium', label: 'Medium' },
                          { value: 'High', label: 'High' },
                        ]}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {formError ? (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {formError}
                </div>
              ) : null}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="cr-modal-actions justify-between">
            <div>
              {showMarkIncomplete ? (
                <Button
                  size="small"
                  onClick={() => void persistResponse(true)}
                  disabled={isSaving}
                >
                  Mark Incomplete Reg.
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={requestClose} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="primary" htmlType="submit" loading={isSaving}>
                Save
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Unsaved Changes Confirmation Dialog */}
      <Modal
        open={unsavedPromptOpen}
        onCancel={() => setUnsavedPromptOpen(false)}
        footer={null}
        width={460}
        centered
        styles={{
          container: { padding: '20px 24px', borderRadius: 14 },
          body: { paddingTop: 10 },
        }}
        title={
          <span className="flex items-center gap-2 text-amber-600 font-bold text-sm">
            <WarningOutlined /> Unsaved Changes
          </span>
        }
      >
        <p className="text-xs text-slate-600 mb-5 leading-relaxed break-words">
          You have unsaved response details for{' '}
          <strong className="text-slate-900">{shopName || customerCode}</strong>. Do you want to save or discard them?
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button onClick={() => setUnsavedPromptOpen(false)} disabled={isSaving}>
            Keep editing
          </Button>
          <Button
            danger
            onClick={() => {
              setUnsavedPromptOpen(false);
              setIsDirty(false);
              onClose();
            }}
            disabled={isSaving}
          >
            Discard
          </Button>
          <Button
            type="primary"
            loading={isSaving}
            onClick={() => void persistResponse(false)}
          >
            Save
          </Button>
        </div>
      </Modal>
    </>
  );
}
