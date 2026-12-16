import { SupportMessage } from '../types/database';
import { supabase } from './supabase';

export interface NotificationDeliveryResult {
  attempted: boolean;
  broadcastCreated: boolean;
  tokensFound: number;
  expoDeliveredCount: number;
}

export async function fetchSupportMessages(filters?: {
  phone?: string;
  shopId?: string;
  status?: string;
}): Promise<{ data: SupportMessage[]; error: string | null }> {
  try {
    const params = new URLSearchParams();
    if (filters?.phone) params.set('phone', filters.phone);
    if (filters?.shopId) params.set('shop_id', filters.shopId);
    if (filters?.status && filters.status !== 'all') params.set('status', filters.status);

    const qs = params.toString();
    const res = await fetch(`/api/support/query${qs ? `?${qs}` : ''}`, {
      cache: 'no-store',
    });

    if (!res.ok) {
      return { data: [], error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return {
      data: Array.isArray(data.tickets) ? data.tickets : [],
      error: null,
    };
  } catch (err: any) {
    console.warn('Error fetching support messages:', err);
    return { data: [], error: err?.message || 'Failed to fetch support messages' };
  }
}

export function subscribeToSupportMessages(callback: () => void) {
  const channel = supabase
    .channel('support_audit_changes')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'audit_logs' },
      (payload) => {
        if (String((payload.new as any)?.action || '').startsWith('support_query.')) {
          callback();
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function createSupportQuery(params: {
  phone: string;
  message: string;
  shopId?: string;
  category?: string;
  shopName?: string;
  ownerName?: string;
  source?: string;
}): Promise<SupportMessage> {
  const res = await fetch('/api/support/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: params.phone,
      message: params.message,
      shop_id: params.shopId || undefined,
      category: params.category || 'general',
      shop_name: params.shopName || undefined,
      owner_name: params.ownerName || undefined,
      source: params.source || 'admin_console',
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to create support ticket');
  }
  return data.ticket;
}

export async function updateSupportMessageStatus(
  messageId: string,
  status: 'open' | 'in_progress' | 'hold' | 'resolved',
  adminName?: string
): Promise<SupportMessage | null> {
  try {
    const res = await fetch('/api/support/query', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticket_id: messageId,
        status,
        admin_name: adminName || 'Counter365 Admin',
        send_notification: false,
      }),
    });
    const data = await res.json();
    return data.success ? data.ticket : null;
  } catch (err) {
    console.warn('Error updating support status:', err);
    return null;
  }
}

export async function submitSupportMessageAnswer(params: {
  messageId: string;
  shopId: string;
  answerText: string;
  adminName?: string;
  newStatus?: 'open' | 'in_progress' | 'hold' | 'resolved';
  sendNotification?: boolean;
}): Promise<{
  ticket: SupportMessage;
  notificationResult?: NotificationDeliveryResult;
}> {
  const res = await fetch('/api/support/query', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticket_id: params.messageId,
      answer: params.answerText,
      status: params.newStatus || 'in_progress',
      admin_name: params.adminName || 'Counter365 Admin',
      send_notification: params.sendNotification !== false,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to submit support reply');
  }

  return {
    ticket: data.ticket,
    notificationResult: data.notificationResult,
  };
}
