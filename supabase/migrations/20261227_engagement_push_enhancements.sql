-- Migration: 20261227_engagement_push_enhancements.sql
-- Purpose: Ensure app_broadcasts, broadcast_interactions, in_app_popup_dismissals,
-- and device_push_tokens support monochrome Engagement Pop-ups, Push Notifications,
-- Scheduled Pushes, frequency rules, delivery stats, and open/view telemetry.

ALTER TABLE public.device_push_tokens
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.app_broadcasts
  ADD COLUMN IF NOT EXISTS placement TEXT DEFAULT 'full_screen',
  ADD COLUMN IF NOT EXISTS display_type TEXT DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS target_state TEXT DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS frequency TEXT DEFAULT 'once_ever',
  ADD COLUMN IF NOT EXISTS offer_text TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS call_number TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS views_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS push_sent_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS matched_users INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS users_without_token INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failed_deliveries INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_opens INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_opens INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin';

ALTER TABLE public.app_broadcasts
  DROP CONSTRAINT IF EXISTS app_broadcasts_status_check;

ALTER TABLE public.app_broadcasts
  ADD CONSTRAINT app_broadcasts_status_check CHECK (
    status IN ('draft', 'scheduled', 'processing', 'sent', 'cancelled', 'failed', 'archived')
  );

ALTER TABLE public.app_broadcasts
  DROP CONSTRAINT IF EXISTS app_broadcasts_target_audience_check;

ALTER TABLE public.app_broadcasts
  ADD CONSTRAINT app_broadcasts_target_audience_check CHECK (
    target_audience IN (
      'all',
      'all_users',
      'active_7d',
      'inactive_7d',
      'no_orders',
      'has_orders',
      'active_today',
      'individual',
      'individual_user',
      'specific_shop',
      'specific_city',
      'free_plan',
      'pro_plan'
    )
  );

CREATE TABLE IF NOT EXISTS public.in_app_popup_dismissals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  popup_id UUID NOT NULL REFERENCES public.app_broadcasts(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (popup_id, shop_id)
);

CREATE INDEX IF NOT EXISTS idx_in_app_popup_dismissals_shop
  ON public.in_app_popup_dismissals (shop_id, popup_id);

ALTER TABLE public.in_app_popup_dismissals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'in_app_popup_dismissals'
      AND policyname = 'Allow authenticated shop popup dismissals'
  ) THEN
    CREATE POLICY "Allow authenticated shop popup dismissals"
      ON public.in_app_popup_dismissals
      FOR ALL
      TO authenticated, anon
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
