import { NextRequest, NextResponse } from 'next/server';
import {
  deleteServerResponseById,
  getMergedServerResponses,
  persistServerResponse,
} from '../../../../lib/adminResponsesStore';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const shopId = searchParams.get('shop_id');

  try {
    const mergedList = await getMergedServerResponses(shopId);
    return NextResponse.json({ success: true, responses: mergedList });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.shop_id) {
      return NextResponse.json({ success: false, error: 'shop_id is required' }, { status: 400 });
    }
    const newResponse = await persistServerResponse(body);
    return NextResponse.json({ success: true, response: newResponse });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'id parameter is required' }, { status: 400 });
    }

    await deleteServerResponseById(id);
    return NextResponse.json({ success: true, message: 'Response deleted' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
