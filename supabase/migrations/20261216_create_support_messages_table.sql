-- Optional migration: create public.support_messages for Counter365 Mobile App Support Queries & Admin Replies
-- Note: The Counter365 Admin Console (/api/support/query) already persists tickets and replies via audit_logs
-- and local JSON fallback out of the box, and automatically uses this table once created.

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  shop_name TEXT,
  owner_name TEXT,
  contact_info TEXT,
  category TEXT DEFAULT 'general',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'hold', 'resolved')),
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_contact ON public.support_messages(contact_info);
CREATE INDEX IF NOT EXISTS idx_support_messages_shop_id ON public.support_messages(shop_id);
CREATE INDEX IF NOT EXISTS idx_support_messages_status ON public.support_messages(status);
CREATE INDEX IF NOT EXISTS idx_support_messages_created_at ON public.support_messages(created_at DESC);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for support_messages" ON public.support_messages;
CREATE POLICY "Allow all for support_messages"
  ON public.support_messages
  FOR ALL
  USING (true)
  WITH CHECK (true);
