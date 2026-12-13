-- Index toi uu truy van ktn_dlp_alerts theo (room_id, created_at DESC)
-- va chuan bi bang ktn_ephemeral_kv cho tac vu TTL (Giai doan tach DLP khoi state tam)

CREATE INDEX IF NOT EXISTS idx_ktn_dlp_alerts_room_created
  ON public.ktn_dlp_alerts (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ktn_ephemeral_kv (
  namespace text NOT NULL,
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (namespace, key)
);

CREATE INDEX IF NOT EXISTS idx_ktn_ephemeral_kv_expires_at
  ON public.ktn_ephemeral_kv (expires_at ASC);

ALTER TABLE public.ktn_ephemeral_kv ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ktn_ephemeral_kv FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ktn_ephemeral_kv TO service_role;
DROP POLICY IF EXISTS "service_role_only_ktn_ephemeral_kv" ON public.ktn_ephemeral_kv;
CREATE POLICY "service_role_only_ktn_ephemeral_kv"
  ON public.ktn_ephemeral_kv
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
