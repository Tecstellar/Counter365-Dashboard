-- Optional schema extension for Customer Tracking enhanced response fields
ALTER TABLE IF EXISTS public.admin_responses
  ADD COLUMN IF NOT EXISTS deal_tier TEXT,
  ADD COLUMN IF NOT EXISTS customer_reason TEXT,
  ADD COLUMN IF NOT EXISTS business_type TEXT,
  ADD COLUMN IF NOT EXISTS incomplete_registration BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS quick_close_status TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_date DATE,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_hour TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_demo_min TEXT;
