-- Migration: 20261209_create_ad_spend_table.sql
-- Description:
--   Store daily advertising spend and South India regional breakdown
--   (Tamil Nadu, Kerala, Karnataka, Andhra, Telangana) for CPR calculations.

CREATE TABLE IF NOT EXISTS public.ad_spend (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spend_date DATE NOT NULL UNIQUE,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tamil_nadu_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  kerala_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  karnataka_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  andhra_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  telangana_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  updated_by TEXT DEFAULT 'Super Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_spend_date ON public.ad_spend(spend_date DESC);

ALTER TABLE public.ad_spend ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select ad_spend" ON public.ad_spend;
CREATE POLICY "Allow select ad_spend" ON public.ad_spend
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert ad_spend" ON public.ad_spend;
CREATE POLICY "Allow insert ad_spend" ON public.ad_spend
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update ad_spend" ON public.ad_spend;
CREATE POLICY "Allow update ad_spend" ON public.ad_spend
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete ad_spend" ON public.ad_spend;
CREATE POLICY "Allow delete ad_spend" ON public.ad_spend
  FOR DELETE TO anon, authenticated USING (true);
