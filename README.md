# Kisan Sakha

A farmer advisory web app. Farmers photograph a sick crop and get an **AI diagnosis with treatment advice** in English or Hindi, check daily wholesale **mandi prices** from government data across 8 states, find the **best mandi to sell at**, set **price alerts** by email, list and buy produce on a marketplace, and sign up as a farmer or consumer.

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
```

| Part | Stack |
| --- | --- |
| Frontend (`/`) | React 18, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, TanStack Query, Recharts, Zod |
| API (`server/`) | Node.js 22, Express 5, TypeScript, `pg`, own authentication (bcrypt, JWT via `jose`, rotating refresh tokens), Zod validation, Helmet, rate limiting, Multer + sharp (image processing), Google Gemini (`@google/genai`) |
| Data | PostgreSQL on Supabase, SQL migrations, Agmarknet data via the data.gov.in API |
| Ops | GitHub Actions (CI + daily ingestion), Vercel Function proxy in Mumbai, Docker, Vitest + Supertest (unit and Postgres integration tests) |

## Accounts and security

Authentication is built into the API; there is no third-party auth service.

- **Passwords** are hashed with bcrypt (cost 12). Login takes the same time and gives the same message whether or not the email exists, and 5 wrong passwords lock the account for 15 minutes. Sign-up, login and reset requests are rate-limited.
- **Access tokens** are 15-minute JWTs (HS256, issuer and audience checked) that the frontend keeps **in memory only**, never in localStorage. Every protected route checks them locally, with no network call.
- **Refresh tokens** are random 256-bit values in an **httpOnly, Secure, SameSite=Lax cookie**, stored in the database only as SHA-256 hashes. Each refresh **rotates** the token; presenting a replaced token again (after a 30-second grace window for parallel tabs) is treated as theft and **revokes that whole session family**. The cookie endpoints also require an `X-Requested-With` header as CSRF protection.
- **Same-origin by design:** the site calls `/backend/*`, which `vercel.json` rewrites to the API on Render. The browser sees one origin, so the cookie is first-party (no third-party-cookie blocking) and no CORS is needed.
- **Password reset:** single-use links (hashed in the database, valid for 1 hour, max 3 per hour) are emailed over SMTP. Using one signs out every other session. Asking for a reset reveals nothing about whether an account exists.

| Endpoint | Does |
| --- | --- |
| `POST /api/auth/register` · `/login` | Create an account / log in → access token + refresh cookie |
| `POST /api/auth/refresh` · `/logout` | Rotate the session / end it (cookie + `X-Requested-With`) |
| `GET /api/auth/me` | The signed-in user |
| `POST /api/auth/forgot-password` · `/reset-password` | Email a reset link / set a new password with it |

## AI crop disease detection

`/disease-detection`: a signed-in farmer uploads or takes a photo and gets a likely diagnosis, severity, symptoms, and immediate, organic and chemical treatment options, in English or Hindi. Every scan is saved to their history.

1. **Browser** shrinks the photo to about 1280px before upload (a 5 MB camera photo becomes ~200 KB), which helps on slow connections.
2. **Auth**: the API checks the user's access token (a JWT it signed itself).
3. **Image**: `sharp` decodes the upload to prove it's a real image, fixes rotation, resizes it to 1024px plus a 256px thumbnail, and re-encodes it, which **strips EXIF and GPS location**.
4. **AI**: Gemini (model configurable) gets the photo. Google rejects calls from some server regions (including Render Singapore), so they go through `api/gemini.ts`, a token-protected Vercel Function in Mumbai that only forwards `generateContent` requests. Each request carries a system prompt written for Indian smallholders and a **JSON Schema generated from the Zod schema**. Every reply is validated again with Zod before anyone sees it. Unclear photos, non-plant photos and low confidence are reported honestly. If the main model is busy or takes over 20 seconds, the backup model answers instead, and the main one is skipped for the next 5 minutes. Each call's model and time is written to the server log.
5. **Limits**: 15 scans per user per day (configurable) and 10 per IP per minute protect the free AI quota.

**Without an account**, visitors see a saved sample: one real scan in English and one in Hindi, stored in `src/data/cropSample.ts`. It costs no AI quota and shows even while the API is waking up. The photo is credited on the page as its licence asks.

| Endpoint (all need `Authorization: Bearer <supabase token>`) | Does |
| --- | --- |
| `POST /api/diagnoses` (multipart: `photo`, `cropHint?`, `language=en\|hi`) | Diagnose and save |
| `GET /api/diagnoses` | The user's recent scans |
| `GET /api/diagnoses/:id` · `GET /api/diagnoses/:id/image?size=full\|thumb` | One scan, its photo |
| `DELETE /api/diagnoses/:id` | Delete a scan |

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
| `GET /api/mandi/filters` | States, plus districts and crops seen in the last 30 days |
| `GET /api/mandi/best?commodity&district&days=7` | Mandis ranked by their latest price for a crop, with the state average and the best in your district |

Every endpoint also accepts `state` (default `Madhya Pradesh`). Prices are in ₹ per quintal.

## Price alerts

Signed-in users create alerts like "Soyabean above ₹4,800 in Indore" (`/api/alerts`: list, create, pause, delete; up to 10 per user). After every successful daily import, the job looks up each active alert's best mandi on the latest price date: the highest price for "above", the lowest for "below". It emails the matches over SMTP (any provider; e.g. Gmail with an app password) and records the price date, so **each alert emails at most once per price date**. Prices older than 3 days never trigger an email, and one failed email doesn't stop the rest.

The import covers 8 states by default (configurable). One state failing doesn't drop the others, and prices older than 180 days are deleted so the free 1 GB database never fills up.

## Marketplace

Signed-in users list produce (crop, variety, quantity, price per unit, location, optional photo) for free; anyone can browse, search, filter by category and state, and sort by price. Buyers contact sellers directly by call or WhatsApp. **The seller's phone number is only returned to signed-in visitors**, so it can't be scraped from public pages. Only the seller can edit, mark sold or delete a listing (every write is scoped to `seller_id`). Photos go through the same sharp pipeline as the Crop Doctor (GPS stripped, resized). Limits: 20 listings for sale and 10 new listings a day per seller.

Six **sample listings** ship with the database so the page isn't empty before real sellers arrive. They're labelled "Sample" on every card and page, have no seller or phone, and real listings always appear before them. There are no ratings, reviews or sales counts: the marketplace shows only what sellers actually posted.

| Endpoint | Does |
| --- | --- |
| `GET /api/listings?category&state&search&sort&limit&offset` | Browse (public) |
| `GET /api/listings/:id` · `/:id/image` | One listing (phone only when signed in) · its photo |
| `POST /api/listings` (multipart) · `PATCH` · `DELETE /api/listings/:id` | Post, edit / mark sold, delete (seller only) |
| `GET /api/listings/mine` | The signed-in seller's listings |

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
npm install
npm run dev                   # http://localhost:8080 (proxies /backend to the API)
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

- **Frontend:** Vercel. `vercel.json` proxies `/backend/*` to the API, so no environment variables are needed.
- **API:** any Docker host (Render, Railway, Fly.io) using `server/Dockerfile`. Set `DATABASE_URL`, `DATABASE_SSL=true` and `CORS_ORIGINS`. Set `JWT_SECRET` (32+ random characters) to enable accounts, and `SMTP_URL` for password-reset emails. For disease detection also set `GEMINI_API_KEY` ([free key](https://aistudio.google.com/apikey)). Migrations run on start-up.
- **Daily ingestion:** add the repository secrets `DATABASE_URL`, `DATA_GOV_API_KEY` and `AGMARKNET_PROXY_TOKEN`, and set the same `AGMARKNET_PROXY_TOKEN` in Vercel. For alert emails, also add `SMTP_URL` (e.g. `smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465`). To change the states, add a repository variable `INGEST_STATES`. The workflow `.github/workflows/ingest-mandi-prices.yml` runs at 19:15 IST, and you can also start it by hand from the Actions tab.

## Roadmap

- [ ] Price alerts on WhatsApp as well as email
- [ ] Hindi language support
