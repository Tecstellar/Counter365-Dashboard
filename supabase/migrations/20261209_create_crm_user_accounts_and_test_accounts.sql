-- Migration: 20261209_create_crm_user_accounts_and_test_accounts.sql
-- Description:
--   1. Create `crm_user_accounts` for top-bar Add User Account logins & module access control
--   2. Create `test_accounts` (and optional `shops.is_test_account` flag) to separate test accounts from Overview
--   3. Ensure `admin_responses` exists cleanly for Customer Tracking attribution

-- 1. CRM User Accounts Table
CREATE TABLE IF NOT EXISTS public.crm_user_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  crm_role TEXT NOT NULL DEFAULT 'staff', -- 'admin' | 'staff'
  access_type TEXT NOT NULL DEFAULT 'full', -- 'full' | 'strict'
  allowed_modules TEXT[] NOT NULL DEFAULT '{}',
  created_by TEXT DEFAULT 'info@tecstellar.com',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_user_accounts_email ON public.crm_user_accounts(lower(email));

ALTER TABLE public.crm_user_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select crm_user_accounts" ON public.crm_user_accounts;
CREATE POLICY "Allow select crm_user_accounts" ON public.crm_user_accounts
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert crm_user_accounts" ON public.crm_user_accounts;
CREATE POLICY "Allow insert crm_user_accounts" ON public.crm_user_accounts
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update crm_user_accounts" ON public.crm_user_accounts;
CREATE POLICY "Allow update crm_user_accounts" ON public.crm_user_accounts
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete crm_user_accounts" ON public.crm_user_accounts;
CREATE POLICY "Allow delete crm_user_accounts" ON public.crm_user_accounts
  FOR DELETE TO anon, authenticated USING (true);

-- 2. Test Accounts Table + Safe Flag on Shops
CREATE TABLE IF NOT EXISTS public.test_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL UNIQUE REFERENCES public.shops(id) ON DELETE CASCADE,
  shop_name TEXT,
  phone TEXT,
  reason TEXT DEFAULT 'Internal Counter365 test account',
  marked_by TEXT DEFAULT 'Super Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS is_test_account BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_test_accounts_shop_id ON public.test_accounts(shop_id);

ALTER TABLE public.test_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select test_accounts" ON public.test_accounts;
CREATE POLICY "Allow select test_accounts" ON public.test_accounts
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert test_accounts" ON public.test_accounts;
CREATE POLICY "Allow insert test_accounts" ON public.test_accounts
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update test_accounts" ON public.test_accounts;
CREATE POLICY "Allow update test_accounts" ON public.test_accounts
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete test_accounts" ON public.test_accounts;
CREATE POLICY "Allow delete test_accounts" ON public.test_accounts
  FOR DELETE TO anon, authenticated USING (true);

-- 3. Ensure `admin_responses` has required columns for Customer Tracking attribution
CREATE TABLE IF NOT EXISTS public.admin_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE,
  shop_name TEXT,
  employee_name TEXT NOT NULL DEFAULT 'Admin',
  employee_email TEXT,
  response_type TEXT NOT NULL DEFAULT 'Answered',
  outcome TEXT NOT NULL DEFAULT 'Positive',
  sentiment TEXT DEFAULT 'Positive',
  notes TEXT,
  customer_feedback TEXT,
  service_type TEXT,
  lead_source TEXT,
  demo_status TEXT,
  timer_duration TEXT,
  follow_up_date DATE,
  follow_up_priority TEXT DEFAULT 'Medium',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_responses ADD COLUMN IF NOT EXISTS employee_name TEXT NOT NULL DEFAULT 'Admin';
ALTER TABLE public.admin_responses ADD COLUMN IF NOT EXISTS employee_email TEXT;
ALTER TABLE public.admin_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select admin_responses" ON public.admin_responses;
CREATE POLICY "Allow select admin_responses" ON public.admin_responses
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert admin_responses" ON public.admin_responses;
CREATE POLICY "Allow insert admin_responses" ON public.admin_responses
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete admin_responses" ON public.admin_responses;
CREATE POLICY "Allow delete admin_responses" ON public.admin_responses
  FOR DELETE TO anon, authenticated USING (true);

-- 4. Seed & flag the permanent Counter365 Test Accounts (always isolated from Overview)
WITH matched_test_shops AS (
  SELECT DISTINCT
    s.id,
    s.name,
    s.phone
  FROM public.shops s
  LEFT JOIN public.shop_members sm ON sm.shop_id = s.id
  LEFT JOIN public.profiles p ON p.id = sm.user_id
  WHERE (
    (LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%kamalesh%' AND LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%chaiwala%')
    OR LOWER(TRIM(COALESCE(s.name, ''))) IN ('chaiwala', 'kamalesh chaiwala', 'd shop', 'divya d shop', 't son', 'naveen t son', 'k7 k7 brew')
    OR LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%demo reviewer%'
    OR LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%counter 365 demo%'
    OR LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%counter365 demo%'
    OR LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%demo kafo%'
    OR (LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%divya%' AND LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%d shop%')
    OR (LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%naveen%' AND LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%t son%')
    OR LOWER(COALESCE(s.name, '')) LIKE '%k7 brew%'
    OR LOWER(COALESCE(s.name, '')) LIKE '%teju tea stall%'
    OR (LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%priya%' AND LOWER(COALESCE(p.full_name, '') || ' ' || COALESCE(s.name, '')) LIKE '%teju%')
  )
)
INSERT INTO public.test_accounts (shop_id, shop_name, phone, reason, marked_by)
SELECT id, name, phone, 'Permanent Counter365 Test Account', 'System Default'
FROM matched_test_shops
ON CONFLICT (shop_id) DO NOTHING;

UPDATE public.shops
SET is_test_account = true
WHERE id IN (SELECT shop_id FROM public.test_accounts);
