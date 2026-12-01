# Kisan Sakha

A farmer advisory web app. Farmers check daily wholesale **mandi prices** from government data, see 7-day price trends, browse a produce marketplace, and sign up as a farmer or consumer.

**Live:** https://kisan-sakha1.vercel.app

## Architecture

```
 data.gov.in (Agmarknet)                     Browser
          │                                     │
          │ daily, GitHub Actions cron           │ React + TanStack Query
          ▼                                     ▼
 ┌───────────────────┐   upsert    ┌──────────────────────┐
 │ server/ ingest job │ ─────────▶ │ PostgreSQL (Supabase) │
 └───────────────────┘             └──────────┬───────────┘
                                              │ SQL
                                   ┌──────────▼───────────┐
                                   │ server/ Express API   │ ◀── GET /api/mandi/*
                                   └──────────────────────┘
 Auth (sign-up, login, farmer/consumer roles): Supabase Auth, called from the frontend.
```

| Part | Stack |
| --- | --- |
| Frontend (`/`) | React 18, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, TanStack Query, Recharts, React Hook Form + Zod |
| API (`server/`) | Node.js 22, Express 5, TypeScript, `pg`, Zod validation, Helmet, CORS allow-list, rate limiting |
| Data | PostgreSQL on Supabase, SQL migrations, Agmarknet data via the data.gov.in API |
| Ops | GitHub Actions (CI + daily ingestion), Vercel Function proxy in Mumbai, Docker, Vitest + Supertest (unit and Postgres integration tests) |

## Mandi price pipeline

1. **Ingest** (`server/src/ingest`): a scheduled GitHub Action runs every evening. It fetches the day's prices for the configured states from data.gov.in, page by page with retries and backoff. data.gov.in refuses connections from servers outside India, so the requests go through `api/agmarknet.ts`, a small token-protected Vercel Function in Mumbai that only forwards to this one dataset.
2. **Normalise**: it cleans names, parses `dd/mm/yyyy` dates and comma-formatted prices, fixes swapped min/max values, and drops invalid rows. It also handles both Agmarknet field-name formats.
3. **Store**: it upserts in batches, in one transaction, keyed on date + mandi + commodity + variety + grade. That makes re-runs idempotent: an unchanged re-run writes 0 rows. Each run is logged in `ingestion_runs`.
4. **Serve**: the Express API answers the frontend's questions in SQL. That includes each mandi's change against its previous report (a `LATERAL` join), daily averages for the trend chart, and this-week-vs-last-week stat cards.

### API

| Endpoint | Returns |
| --- | --- |
| `GET /health` | `{ status: "ok" }` when the database is reachable |
| `GET /api/mandi/prices?district&commodity&search&limit&offset` | Latest day's prices with % change per mandi, paginated |
| `GET /api/mandi/trend?district&commodity&days=7` | Daily average modal price for the chosen (or top 4) crops |
| `GET /api/mandi/summary?district` | Stat cards: 7-day average vs the previous 7 days |
| `GET /api/mandi/filters` | Districts and crops seen in the last 30 days |

Every endpoint also accepts `state` (default `Madhya Pradesh`). Prices are in ₹ per quintal.

## Run it locally

You need Node.js 20+ and a PostgreSQL database. A local Postgres works, or use a free Supabase project.

```sh
# 1. API
cd server
cp .env.example .env          # set DATABASE_URL
npm install
npm run migrate
npm run seed:dev              # optional: 3 weeks of sample prices, so no API key is needed
npm run dev                   # http://localhost:4000

# 2. Frontend (new terminal, from the repo root)
cp .env.example .env          # Supabase keys + VITE_API_URL=http://localhost:4000
npm install
npm run dev                   # http://localhost:8080
```

To load real prices, get a free API key at [data.gov.in](https://data.gov.in), set `DATA_GOV_API_KEY` in `server/.env`, and run `npm run ingest`.

## Tests

```sh
cd server
npm test                                            # unit + API tests
TEST_DATABASE_URL=postgres://... npm test           # also runs the SQL against a real (throwaway) Postgres
```

CI runs lint, type-checks and the build for the frontend. For the API, it runs the full test suite against a Postgres service container.

## Deployment

- **Frontend:** Vercel. Set `VITE_SUPABASE_*` and `VITE_API_URL`.
- **API:** any Docker host (Render, Railway, Fly.io) using `server/Dockerfile`. Set `DATABASE_URL`, `DATABASE_SSL=true` and `CORS_ORIGINS`. Migrations run on start-up.
- **Daily ingestion:** add the repository secrets `DATABASE_URL`, `DATA_GOV_API_KEY` and `AGMARKNET_PROXY_TOKEN`, and set the same `AGMARKNET_PROXY_TOKEN` in Vercel. The workflow `.github/workflows/ingest-mandi-prices.yml` runs at 19:15 IST, and you can also start it by hand from the Actions tab.

## Roadmap

- [ ] Price alerts by email or WhatsApp when a crop crosses a farmer's target price
- [ ] Move marketplace listings from `src/data/products.ts` into Postgres so farmers can post produce
- [ ] Hindi language support
