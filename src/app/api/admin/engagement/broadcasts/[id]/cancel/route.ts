import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeEngagementRequest,
  getEngagementSupabase,
} from '../../../../../../../lib/engagementServer';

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

    const supabase = getEngagementSupabase();
    const nowIso = new Date().toISOString();

    let { error } = await supabase
      .from('app_broadcasts')
      .update({ status: 'cancelled', updated_at: nowIso })
      .eq('id', id)
      .eq('status', 'scheduled');

    if (error) {
      const retry = await supabase
        .from('app_broadcasts')
        .update({ status: 'archived', updated_at: nowIso })
        .eq('id', id)
        .eq('status', 'scheduled');
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to cancel scheduled broadcast.' },
      { status: 500 }
    );
  }
}
