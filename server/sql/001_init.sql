-- Daily wholesale prices reported by mandis to Agmarknet.
-- Prices are in rupees per quintal.
CREATE TABLE IF NOT EXISTS mandi_prices (
  id            BIGSERIAL PRIMARY KEY,
  arrival_date  DATE           NOT NULL,
  state         TEXT           NOT NULL,
  district      TEXT           NOT NULL,
  market        TEXT           NOT NULL,
  commodity     TEXT           NOT NULL,
  variety       TEXT           NOT NULL DEFAULT '',
  grade         TEXT           NOT NULL DEFAULT '',
  min_price     NUMERIC(12, 2) NOT NULL CHECK (min_price >= 0),
  max_price     NUMERIC(12, 2) NOT NULL CHECK (max_price >= 0),
  modal_price   NUMERIC(12, 2) NOT NULL CHECK (modal_price >= 0),
  created_at    TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT mandi_prices_natural_key
    UNIQUE (arrival_date, state, district, market, commodity, variety, grade)
);

CREATE INDEX IF NOT EXISTS mandi_prices_state_date_idx
  ON mandi_prices (state, arrival_date DESC);
CREATE INDEX IF NOT EXISTS mandi_prices_commodity_date_idx
  ON mandi_prices (state, commodity, arrival_date DESC);
CREATE INDEX IF NOT EXISTS mandi_prices_district_date_idx
  ON mandi_prices (state, district, arrival_date DESC);
-- Finds the previous report from the same mandi for the "change" column.
CREATE INDEX IF NOT EXISTS mandi_prices_series_idx
  ON mandi_prices (state, district, market, commodity, variety, grade, arrival_date DESC);

-- One row per ingestion run, so the API can report when data was last refreshed
-- and failures are visible.
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id                BIGSERIAL PRIMARY KEY,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at       TIMESTAMPTZ,
  status            TEXT        NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running', 'succeeded', 'failed')),
  records_fetched   INTEGER     NOT NULL DEFAULT 0,
  records_upserted  INTEGER     NOT NULL DEFAULT 0,
  records_skipped   INTEGER     NOT NULL DEFAULT 0,
  error             TEXT
);

-- The API reads this table with the server's own connection, never with a
-- browser key, so lock it away from Supabase's public roles.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER TABLE mandi_prices ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE ingestion_runs ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
