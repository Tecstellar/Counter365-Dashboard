-- Optional table for tracking OTP signup drop-offs in Counter365 mobile/web auth
CREATE TABLE IF NOT EXISTS public.otp_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | expired | wrong_otp | blocked | verified
  otp_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  send_count INTEGER NOT NULL DEFAULT 1,
  session_id TEXT,
  platform TEXT DEFAULT 'Android',
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_sessions_phone_sent ON public.otp_sessions (phone, otp_sent_at DESC);

ALTER TABLE public.otp_sessions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'otp_sessions' AND policyname = 'Allow public anon read/write otp_sessions'
  ) THEN
    CREATE POLICY "Allow public anon read/write otp_sessions"
      ON public.otp_sessions
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
