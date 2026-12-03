-- One row per crop photo a signed-in user asked us to diagnose.
-- Photos are re-encoded on upload (EXIF/GPS stripped, max 1024px), so a row
-- is roughly 100-200 KB; small enough to keep in Postgres for this app.
CREATE TABLE IF NOT EXISTS diagnoses (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Supabase Auth user id (auth.users lives in another database, so no FK).
  user_id     UUID        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  crop_hint   TEXT,
  language    TEXT        NOT NULL CHECK (language IN ('en', 'hi')),
  model       TEXT        NOT NULL,
  result      JSONB       NOT NULL,
  image       BYTEA       NOT NULL,
  thumbnail   BYTEA       NOT NULL
);

CREATE INDEX IF NOT EXISTS diagnoses_user_created_idx
  ON diagnoses (user_id, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER TABLE diagnoses ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
