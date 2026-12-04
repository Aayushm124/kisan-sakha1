-- Produce that sellers list for buyers. Contact happens off-site (call / WhatsApp);
-- the phone number is only shown to signed-in users.
CREATE TABLE IF NOT EXISTS listings (
  id           UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Supabase Auth user id; NULL only for the clearly marked sample listings.
  seller_id    UUID,
  seller_name  TEXT           NOT NULL,
  phone        TEXT,
  category     TEXT           NOT NULL
               CHECK (category IN ('Grains', 'Pulses', 'Oilseeds', 'Vegetables', 'Fruits', 'Spices', 'Other')),
  commodity    TEXT           NOT NULL,
  variety      TEXT           NOT NULL DEFAULT '',
  quantity     NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit         TEXT           NOT NULL CHECK (unit IN ('kg', 'quintal', 'ton', 'dozen', 'piece')),
  price        NUMERIC(12, 2) NOT NULL CHECK (price > 0),
  organic      BOOLEAN        NOT NULL DEFAULT false,
  state        TEXT           NOT NULL,
  district     TEXT           NOT NULL,
  description  TEXT           NOT NULL DEFAULT '',
  status       TEXT           NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold')),
  is_sample    BOOLEAN        NOT NULL DEFAULT false,
  image        BYTEA,
  thumbnail    BYTEA,
  created_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CHECK (is_sample OR seller_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS listings_browse_idx ON listings (status, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_seller_idx ON listings (seller_id, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER TABLE listings ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

-- A few sample listings so the page is not empty before real sellers arrive.
-- They are labelled "Sample" everywhere, have no seller or phone, and can't be contacted.
INSERT INTO listings
  (seller_name, category, commodity, variety, quantity, unit, price, organic, state, district, description, is_sample)
VALUES
  ('Sample listing', 'Grains',     'Wheat',    'Lokwan',  20,  'quintal', 2550, false, 'Madhya Pradesh', 'Indore',
   'Sample listing to show how the marketplace works. Clean, dry Lokwan wheat from this season.', true),
  ('Sample listing', 'Oilseeds',   'Soyabean', 'Yellow',  15,  'quintal', 4400, false, 'Madhya Pradesh', 'Ujjain',
   'Sample listing to show how the marketplace works. Yellow soyabean, moisture under 12%.', true),
  ('Sample listing', 'Pulses',     'Gram',     'Desi',    8,   'quintal', 5600, true,  'Madhya Pradesh', 'Vidisha',
   'Sample listing to show how the marketplace works. Organically grown desi chana.', true),
  ('Sample listing', 'Vegetables', 'Onion',    'Red',     500, 'kg',      22,   false, 'Maharashtra',    'Nashik',
   'Sample listing to show how the marketplace works. Medium-size red onions, graded.', true),
  ('Sample listing', 'Fruits',     'Banana',   'Robusta', 200, 'dozen',   40,   false, 'Maharashtra',    'Jalgaon',
   'Sample listing to show how the marketplace works. Ripening bananas, can supply weekly.', true),
  ('Sample listing', 'Spices',     'Chilli',   'Red',     3,   'quintal', 14500, false, 'Karnataka',     'Dharwad',
   'Sample listing to show how the marketplace works. Sun-dried red chilli.', true);
