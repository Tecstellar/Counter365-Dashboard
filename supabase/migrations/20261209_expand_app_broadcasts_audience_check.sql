-- Migration: 20261209_expand_app_broadcasts_audience_check.sql
-- Description:
--   Allow all CRM target_audience values in app_broadcasts so granular segments
--   ('all_users', 'active_7d', 'no_orders', 'has_orders', 'active_today', 'individual_user')
--   are accepted directly alongside legacy values.

ALTER TABLE public.app_broadcasts
  DROP CONSTRAINT IF EXISTS app_broadcasts_target_audience_check;

ALTER TABLE public.app_broadcasts
  ADD CONSTRAINT app_broadcasts_target_audience_check CHECK (
    target_audience IN (
      'all',
      'all_users',
      'active_7d',
      'no_orders',
      'has_orders',
      'active_today',
      'individual_user',
      'specific_shop',
      'specific_city',
      'free_plan',
      'pro_plan'
    )
  );
