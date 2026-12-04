-- "Tell me when <crop> goes above/below ₹X in <state>[, <district>]."
-- Checked after every daily import; each alert emails at most once per price date.
CREATE TABLE IF NOT EXISTS price_alerts (
  id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID           NOT NULL,
  email               TEXT           NOT NULL,
  state               TEXT           NOT NULL,
  district            TEXT,
  commodity           TEXT           NOT NULL,
  direction           TEXT           NOT NULL CHECK (direction IN ('above', 'below')),
  target_price        NUMERIC(12, 2) NOT NULL CHECK (target_price > 0),
  active              BOOLEAN        NOT NULL DEFAULT true,
  last_notified_date  DATE,
  last_notified_at    TIMESTAMPTZ,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS price_alerts_user_idx ON price_alerts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS price_alerts_active_idx ON price_alerts (state, commodity) WHERE active;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER TABLE price_alerts ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
