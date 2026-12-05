-- Forecasts from Open-Meteo, cached per ~11 km grid cell so repeated visits
-- from the same area don't call the weather service again within the hour.
CREATE TABLE IF NOT EXISTS weather_cache (
  cell        text PRIMARY KEY,
  payload     jsonb NOT NULL,
  fetched_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS weather_cache_fetched_at_idx ON weather_cache (fetched_at);
