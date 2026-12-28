'use client';

export type EngagementAudienceSegment =
  | 'all'
  | 'active_7d'
  | 'inactive_7d'
  | 'no_orders'
  | 'has_orders'
  | 'active_today'
  | 'individual';

export type PopupPlacement = 'full_screen_75' | 'banner_25';
export type PopupDisplayType = 'single_image' | 'carousel';
export type PopupFrequency = 'once_ever' | 'once_per_day' | 'every_launch';

export interface EngagementKpis {
  livePopups: number;
  totalPopups: number;
  pushBroadcasts: number;
  scheduledBroadcasts: number;
  registeredMerchants: number;
  fcmActiveDevices: number;
  withoutPushTokenCount: number;
  pushReachRate: number;
  wau: number;
  mau: number;
  inactive7dCount: number;
  zeroOrdersCount: number;
  totalUniqueOpens: number;
  totalPushOpens: number;
}

export interface EngagementFilterMerchant {
  id: string;
  businessName: string;
  ownerName: string;
  phone: string;
  city: string;
  state: string;
}

export interface BackendInAppPopup {
  id: string;
  title?: string | null;
  offerText?: string | null;
  callNumber?: string | null;
  targetAudience: EngagementAudienceSegment;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
  placement: PopupPlacement;
  displayType: PopupDisplayType;
  frequency: PopupFrequency;
  images: string[];
  dismissible: boolean;
  startDate: string;
  endDate: string;
  isActive: boolean;
  viewsCount: number;
  createdBy?: string | null;
  createdAt: string;
}

export interface BackendPushBroadcast {
  id: string;
  title: string;
  message: string;
  targetAudience: EngagementAudienceSegment;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
  imageUrl?: string | null;
  deliveryMode: 'immediate' | 'scheduled';
  scheduledAt?: string | null;
  sentAt?: string | null;
  status: 'scheduled' | 'processing' | 'sent' | 'cancelled' | 'failed';
  matchedUsers: number;
  pushSentCount: number;
  usersWithoutToken: number;
  failedDeliveries: number;
  uniqueOpens: number;
  totalOpens: number;
  createdBy?: string | null;
  createdAt: string;
}

export interface BackendEngagementOverview {
  kpis: EngagementKpis;
  popups: BackendInAppPopup[];
  broadcasts: BackendPushBroadcast[];
  filters: {
    states: string[];
    cities: string[];
    stateCityMap: Record<string, string[]>;
    merchants: EngagementFilterMerchant[];
  };
}

function compressFileForUpload(file: File): Promise<{ mimeType: string; dataBase64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const allowedMime =
        file.type === 'image/png' ||
        file.type === 'image/jpeg' ||
        file.type === 'image/webp' ||
        file.type === 'image/gif'
          ? file.type
          : 'image/jpeg';

      if (file.size <= 1_100_000) {
        const commaIdx = result.indexOf(',');
        resolve({
          mimeType: allowedMime,
          dataBase64: commaIdx !== -1 ? result.slice(commaIdx + 1) : result,
        });
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const commaIdx = result.indexOf(',');
          resolve({
            mimeType: allowedMime,
            dataBase64: commaIdx !== -1 ? result.slice(commaIdx + 1) : result,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.84);
        const commaIdx = compressed.indexOf(',');
        resolve({
          mimeType: 'image/jpeg',
          dataBase64: commaIdx !== -1 ? compressed.slice(commaIdx + 1) : compressed,
        });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadEngagementImage(
  file: File
): Promise<{ success: boolean; url?: string; message?: string }> {
  try {
    const encoded = await compressFileForUpload(file);
    const res = await fetch('/api/admin/engagement/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name || 'image.jpg',
        mimeType: encoded.mimeType,
        dataBase64: encoded.dataBase64,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.data?.url) {
      return { success: false, message: json?.message || 'Upload failed' };
    }
    return { success: true, url: json.data.url };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Image upload failed' };
  }
}

export async function fetchEngagementOverview(): Promise<BackendEngagementOverview | null> {
  try {
    const res = await fetch(`/api/admin/engagement/overview?_ts=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data || null;
  } catch {
    return null;
  }
}

export interface UpsertPopupPayload {
  title?: string | null;
  offerText?: string | null;
  callNumber?: string | null;
  targetAudience: EngagementAudienceSegment;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
  placement: PopupPlacement;
  displayType: PopupDisplayType;
  frequency: PopupFrequency;
  images: string[];
  dismissible: boolean;
  isActive: boolean;
  startDate: string;
  endDate: string;
}

export async function createInAppPopup(
  payload: UpsertPopupPayload
): Promise<{ success: boolean; data?: BackendInAppPopup; message?: string }> {
  try {
    const res = await fetch('/api/admin/engagement/popups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return {
      success: res.ok && Boolean(json?.success),
      data: json?.data,
      message: json?.message,
    };
  } catch {
    return { success: false, message: 'Failed to create promo pop-up.' };
  }
}

export async function updateInAppPopup(
  id: string,
  payload: UpsertPopupPayload
): Promise<{ success: boolean; data?: BackendInAppPopup; message?: string }> {
  try {
    const res = await fetch(`/api/admin/engagement/popups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return {
      success: res.ok && Boolean(json?.success),
      data: json?.data,
      message: json?.message,
    };
  } catch {
    return { success: false, message: 'Failed to update promo pop-up.' };
  }
}

export async function toggleInAppPopup(id: string, isActive: boolean): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/engagement/popups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteInAppPopup(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/engagement/popups/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function createPushBroadcast(payload: {
  title?: string | null;
  message?: string | null;
  targetAudience: EngagementAudienceSegment;
  targetShopId?: string | null;
  targetState?: string | null;
  targetCity?: string | null;
  imageUrl?: string | null;
  deliveryMode: 'immediate' | 'scheduled';
  scheduledAt?: string | null;
}): Promise<{ success: boolean; data?: BackendPushBroadcast; message?: string }> {
  try {
    const res = await fetch('/api/admin/engagement/broadcasts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return {
      success: res.ok && Boolean(json?.success),
      data: json?.data,
      message: json?.message,
    };
  } catch {
    return { success: false, message: 'Failed to save push broadcast.' };
  }
}

export async function updateScheduledPushBroadcast(
  id: string,
  payload: { title: string; message: string; scheduledAt: string }
): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`/api/admin/engagement/broadcasts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return {
      success: res.ok && Boolean(json?.success),
      message: json?.message,
    };
  } catch {
    return { success: false, message: 'Failed to update scheduled push.' };
  }
}

export async function cancelPushBroadcast(id: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/admin/engagement/broadcasts/${encodeURIComponent(id)}/cancel`,
      { method: 'PATCH' }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deletePushBroadcast(id: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/admin/engagement/broadcasts/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch {
    return false;
  }
}
