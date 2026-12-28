import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { authorizeEngagementRequest, getEngagementSupabase } from '../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'engagement-assets';

function sanitizeExt(mimeType: string, filename: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/gif') return 'gif';
  const extFromName = (filename.split('.').pop() || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(extFromName)) return extFromName;
  return 'jpg';
}

export async function POST(req: NextRequest) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const filename = String(body?.filename || 'upload.jpg').trim();
    const mimeType = String(body?.mimeType || 'image/jpeg').trim();
    const rawBase64 = String(body?.dataBase64 || '').trim();

    if (!rawBase64) {
      return NextResponse.json(
        { success: false, message: 'No image payload received.' },
        { status: 400 }
      );
    }

    const commaIdx = rawBase64.indexOf(',');
    const cleanBase64 = rawBase64.startsWith('data:') && commaIdx !== -1
      ? rawBase64.slice(commaIdx + 1)
      : rawBase64;

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 4_000_000) {
      return NextResponse.json(
        { success: false, message: 'Image must be valid and under 4 MB.' },
        { status: 400 }
      );
    }

    const supabase = getEngagementSupabase();
    const ext = sanitizeExt(mimeType, filename);
    const objectPath = `campaigns/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${ext}`;

    // Ensure bucket exists when running with service role
    try {
      const { data: buckets } = await supabase.storage.listBuckets();
      const exists = Array.isArray(buckets) && buckets.some((b) => b.name === BUCKET_NAME);
      if (!exists) {
        await supabase.storage.createBucket(BUCKET_NAME, { public: true });
      }
    } catch {
      // Ignore if anon key lacks listBuckets permission
    }

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (!uploadErr) {
      const { data: pub } = supabase.storage.from(BUCKET_NAME).getPublicUrl(objectPath);
      if (pub?.publicUrl) {
        return NextResponse.json({
          success: true,
          data: { url: pub.publicUrl },
        });
      }
    }

    // Fallback: return compact data URI if storage bucket write is restricted locally
    const fallbackUrl = `data:${mimeType};base64,${cleanBase64}`;
    return NextResponse.json({
      success: true,
      data: { url: fallbackUrl },
    });
  } catch (err: any) {
    console.error('[Engagement Upload] Error:', err);
    return NextResponse.json(
      { success: false, message: err?.message || 'Image upload failed.' },
      { status: 500 }
    );
  }
}
