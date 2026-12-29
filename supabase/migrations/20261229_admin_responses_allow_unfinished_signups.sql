-- Unfinished signups have no shops row (the dashboard uses their profile id), so the FK rejected every response for them.
ALTER TABLE public.admin_responses DROP CONSTRAINT IF EXISTS admin_responses_shop_id_fkey;
