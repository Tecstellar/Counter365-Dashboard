-- Migration: 20261209_add_deal_tier_and_whatsapp_demo_followup.sql
-- Description:
--   Add `deal_tier` ('Hot Deal' | 'Average' | 'Okay') for Positive responses
--   and `whatsapp_demo_date`, `whatsapp_demo_hour`, `whatsapp_demo_min`
--   for WhatsApp Demo follow-up scheduling in `admin_responses`.

ALTER TABLE public.admin_responses
  ADD COLUMN IF NOT EXISTS deal_tier TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_date DATE,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_hour TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_min TEXT;

CREATE INDEX IF NOT EXISTS idx_admin_responses_deal_tier
  ON public.admin_responses(deal_tier);
