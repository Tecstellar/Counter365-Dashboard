import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '../../../../../lib/session';
import { SUPABASE_URL } from '../../../../../lib/supabase';

export const dynamic = 'force-dynamic';

const ALLOWED_PREFIXES = ['rest/v1/', 'storage/v1/'];

async function handleProxy(
  req: NextRequest,
  context: { params: { path?: string[] } }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.' },
      { status: 500 }
    );
  }

  const segments = context.params?.path || [];
  const subpath = segments.join('/');
  if (
    !subpath ||
    subpath.includes('..') ||
    !ALLOWED_PREFIXES.some((prefix) => subpath.startsWith(prefix))
  ) {
    return NextResponse.json({ success: false, error: 'Invalid proxy path' }, { status: 400 });
  }

  const targetUrl = `${SUPABASE_URL}/${subpath}${req.nextUrl.search}`;
  const forwardHeaders = new Headers();
  forwardHeaders.set('apikey', serviceRoleKey);
  forwardHeaders.set('Authorization', `Bearer ${serviceRoleKey}`);

  const passthroughHeaders = [
    'accept',
    'content-type',
    'prefer',
    'range',
    'range-unit',
    'accept-profile',
    'content-profile',
    'x-client-info',
  ];
  for (const h of passthroughHeaders) {
    const val = req.headers.get(h);
    if (val) forwardHeaders.set(h, val);
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  const upstreamRes = await fetch(targetUrl, {
    method: req.method,
    headers: forwardHeaders,
    body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    cache: 'no-store',
  });

  const resHeaders = new Headers();
  const contentType = upstreamRes.headers.get('content-type');
  if (contentType) resHeaders.set('Content-Type', contentType);
  const contentRange = upstreamRes.headers.get('content-range');
  if (contentRange) resHeaders.set('Content-Range', contentRange);

  const resBuf = await upstreamRes.arrayBuffer();
  return new NextResponse(resBuf, {
    status: upstreamRes.status,
    headers: resHeaders,
  });
}

export async function GET(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function POST(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function PUT(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function PATCH(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}

export async function DELETE(req: NextRequest, context: { params: { path?: string[] } }) {
  return handleProxy(req, context);
}
