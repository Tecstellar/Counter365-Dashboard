import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tziqjkklqtmjlncoraba.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_CkIw1TkmOb9qbIVd8Lb0RA_8FCAHfli';

export function createServiceSupabase() {
  if (typeof window !== 'undefined') {
    throw new Error('createServiceSupabase must only be used on the server.');
  }
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_PUBLISHABLE_KEY;
  return createClient(SUPABASE_URL, serverKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createPublicAnonSupabase() {
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

const isBrowser = typeof window !== 'undefined';
const clientUrl = isBrowser
  ? `${window.location.origin}/api/admin/supabase-proxy`
  : SUPABASE_URL;
const clientKey = isBrowser
  ? SUPABASE_PUBLISHABLE_KEY
  : process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_PUBLISHABLE_KEY;

export const supabase = createClient(clientUrl, clientKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});
