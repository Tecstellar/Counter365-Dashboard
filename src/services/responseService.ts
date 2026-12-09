export interface AdminResponse {
  id: string;
  shop_id: string;
  shop_name?: string;
  employee_name: string;
  employee_email?: string;
  response_type: 'Answered' | 'No Answer' | 'Not Reachable' | string;
  outcome: 'Positive' | 'Negative' | string;
  sentiment: 'Positive' | 'Negative' | string;
  deal_tier?: 'Hot Deal' | 'Average' | 'Okay' | string;
  notes: string;
  customer_feedback?: string;
  service_type?: string;
  lead_source?: string;
  demo_status?: string;
  whatsapp_demo_date?: string;
  whatsapp_demo_hour?: string;
  whatsapp_demo_min?: string;
  timer_duration?: string;
  follow_up_date?: string;
  follow_up_priority?: string;
  created_at: string;
}

export function extractDealTier(
  resp?: Partial<AdminResponse> | { dealTier?: string; notes?: string; outcome?: string } | null
): 'Hot Deal' | 'Average' | 'Okay' | '' {
  if (!resp) return '';
  const raw = ((resp as any).deal_tier || (resp as any).dealTier || '').trim().toLowerCase();
  if (raw === 'hot deal' || raw === 'hot_deal') return 'Hot Deal';
  if (raw === 'average') return 'Average';
  if (raw === 'okay' || raw === 'ok') return 'Okay';

  const notes = (resp.notes || '').toLowerCase();
  const match = notes.match(/\[deal:\s*([^\]]+)\]/i);
  const tag = (match?.[1] || '').trim();
  if (tag === 'hot deal') return 'Hot Deal';
  if (tag === 'average') return 'Average';
  if (tag === 'okay' || tag === 'ok') return 'Okay';
  return '';
}

export function extractWhatsappDemoSchedule(
  resp?: Partial<AdminResponse> | {
    whatsappDemoDate?: string;
    whatsappDemoHour?: string;
    whatsappDemoMin?: string;
    notes?: string;
  } | null
): string {
  if (!resp) return '';
  const date = (resp as any).whatsapp_demo_date || (resp as any).whatsappDemoDate || '';
  const hour = (resp as any).whatsapp_demo_hour || (resp as any).whatsappDemoHour || '';
  const min = (resp as any).whatsapp_demo_min || (resp as any).whatsappDemoMin || '';
  if (date) {
    return `${String(date).slice(0, 10)}${hour ? ` ${hour}` : ''}${hour && min ? `:${min}` : ''}`.trim();
  }
  const match = (resp.notes || '').match(/WA Demo Follow-up:\s*([^|]+)/i);
  return match ? match[1].trim() : '';
}

export async function fetchAllResponses(shopId?: string): Promise<AdminResponse[]> {
  try {
    const url = shopId ? `/api/admin/responses?shop_id=${encodeURIComponent(shopId)}` : '/api/admin/responses';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data.responses || [];
  } catch (err) {
    console.warn('Failed to fetch responses from API:', err);
    // Fallback to local storage if API call fails
    try {
      const storageKey = shopId ? `counterpro_call_responses_${shopId}` : 'counterpro_all_responses';
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  }
}

export async function createResponse(payload: Omit<AdminResponse, 'id' | 'created_at'>): Promise<AdminResponse> {
  const res = await fetch('/api/admin/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Failed to save response (status ${res.status})`);
  }

  const data = await res.json();
  if (!data.success) {
    throw new Error(data.error || 'Failed to save response');
  }

  // Also cache locally for instant UI response
  try {
    const storageKey = `counterpro_call_responses_${payload.shop_id}`;
    const saved = localStorage.getItem(storageKey);
    const list: any[] = saved ? JSON.parse(saved) : [];
    list.unshift(data.response);
    localStorage.setItem(storageKey, JSON.stringify(list));
  } catch (e) {
    console.warn('Failed to cache response locally:', e);
  }

  return data.response;
}

export async function deleteResponseById(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/responses?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch (err) {
    console.warn('Failed to delete response from API:', err);
    return false;
  }
}
