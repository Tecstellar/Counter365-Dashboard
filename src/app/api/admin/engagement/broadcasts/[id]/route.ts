import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  getEngagementSupabase,
  parseRowMeta,
} from '../../../../../../lib/engagementServer';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const id = String(context?.params?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Invalid broadcast ID.' }, { status: 400 });
    }

    const body = await req.json();
    const title = String(body?.title || '').trim();
    const message = String(body?.message || '').trim();
    const scheduledAtRaw = String(body?.scheduledAt || '').trim();

    if (!title || !message) {
      return NextResponse.json(
        { success: false, message: 'Title and Message are required.' },
        { status: 400 }
      );
    }

    const scheduledDate = new Date(scheduledAtRaw);
    if (!scheduledAtRaw || Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now()) {
      return NextResponse.json(
        { success: false, message: 'Send on time must be strictly in the future.' },
        { status: 400 }
      );
    }

    const supabase = getEngagementSupabase();
    const { data: existing, error: fetchErr } = await supabase
      .from('app_broadcasts')
      .select('id, status, message')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ success: false, message: 'Scheduled broadcast not found.' }, { status: 404 });
    }

    if (existing.status !== 'scheduled') {
      return NextResponse.json(
        { success: false, message: 'Only scheduled notifications can be edited.' },
        { status: 400 }
      );
    }

    const prevMeta = parseRowMeta(existing);
    const nextMeta = { ...prevMeta, title, text: message };

    const { error } = await supabase
      .from('app_broadcasts')
      .update({
        title,
        message: JSON.stringify(nextMeta),
        scheduled_for: scheduledDate.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'scheduled');

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to update scheduled broadcast.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await authorizeEngagementRequest(req, true);
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
  }

  try {
    const id = String(context?.params?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Invalid broadcast ID.' }, { status: 400 });
    }

    const supabase = getEngagementSupabase();
    const { error } = await supabase.from('app_broadcasts').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to delete broadcast.' },
      { status: 500 }
    );
  }
}
