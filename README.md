# 🎬 AintFlix

**A premium, Netflix-style streaming experience — honest playback, age-aware catalogs, explainable recommendations.**

![Next.js](https://img.shields.io/badge/Next.js-App_Router-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Postgres](https://img.shields.io/badge/Postgres-Neon%20%2F%20Supabase-336791?style=flat-square&logo=postgresql)
![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-Installable-purple?style=flat-square)

AintFlix is a cinematic catalog app for movies, series, and anime: Top 10 rows, an anime hub with sub/dub browsing, My List and custom lists, watch history, and settings that actually change the experience. It feels like a streaming service — without pretending to own films it doesn't.

> **Honest playback:** AintFlix does **not** host or provide pirated movies. Playback is official trailers and legally free, open-license preview streams, or a licensed source the operator connects under its own licence. A catalog listing means "discover, save, rate, preview" — not "stream the full film free."

## ✨ Features

- **Auth done properly** — signup/login/logout, bcrypt-hashed passwords (never plaintext), httpOnly session cookies, captcha (Cloudflare Turnstile or built-in fallback), and **lockout after 5 failed logins**
- **Age modes** — self-declared date of birth at signup (not government ID verification): **<13 kids-only catalog**, **13–17 no mature content**, **18+ full catalog incl. adult/mature section**; changing age details requires the account password; optional kids PIN
- **Explainable recommendations** — scored from your ratings, history, lists, and genres, with "Because you watched…" reasons on every row; no ad profile
- **Top 10** — ranked rows with big-number artwork treatment, per category
- **Anime hub** — sub/dub filters, Crunchylist-style tracking lists, anime-aware rows
- **Watch history & Continue Watching** — per-title removal, clear-all in Settings
- **My List + custom lists** — create, rename, reorder your own collections
- **Customization** — theme, layout density, subtitle/audio preferences, playback options
- **Spatial audio** — Web Audio enhancement that widens trailers/previews in the browser. *Honest note: this is not certified Dolby Atmos decoding; true Atmos passthrough depends on device, browser, audio equipment, and licensed Atmos content from the source*
- **Mobile-first + PWA** — bottom navigation, installable, responsive from phone to TV-sized screens
- **Your data, your call** — export everything or delete your account in Settings; no sale of personal data, no advertising trackers by default
- **Legal pages built in** — Terms, Privacy, Cookies, DMCA, About, Help (`/terms`, `/privacy`, `/cookies`, `/dmca`, `/about`, `/help`)

## 📸 Screenshots

<!-- TODO: replace placeholders with real captures before public launch -->

| Home | Anime hub | Title detail | Mobile |
|---|---|---|---|
| _screenshot placeholder_ | _screenshot placeholder_ | _screenshot placeholder_ | _screenshot placeholder_ |

## 🏗️ Architecture (summary)

Next.js (App Router) + TypeScript, server components for catalog pages, route handlers under `src/app/api/*` for auth/catalog/history/lists/preferences. Data lives in Postgres when `DATABASE_URL` is set, otherwise in a private Vercel Blob JSON document when `BLOB_READ_WRITE_TOKEN` is set (persistent across devices; whole-document writes, fine at small scale), otherwise an in-memory store for zero-config demos only — in-memory accounts do not survive across serverless instances, so production must use Blob or Postgres. Catalog comes from TMDB when keys are configured, otherwise a built-in seed catalog. Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Agent handoff: [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md)

## 🚀 Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000 and sign in with the demo account:

| Email | Password |
|---|---|
| `demo@aintflix.app` | `Demo1234!` |

The demo account is shared and may be reset — create your own account for personal lists. No environment variables are required for a local demo (in-memory store + seed catalog + built-in captcha). Add the variables below for production.

## 🔐 Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Production | Postgres connection string (Neon/Supabase). Unset = in-memory demo store |
| `AUTH_SECRET` | Production | Long random secret for signing sessions. Generate: `openssl rand -base64 32` |
| `TMDB_API_KEY` | **Production catalog key** | TMDB v3 API key — set this in Vercel env vars for the live catalog (real posters, backdrops, trailers). Server-side only, never exposed to the browser |
| `TMDB_ACCESS_TOKEN` | Optional alternative | TMDB v4 Read Access Token (bearer). If both are set, the token is used |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Optional | Cloudflare Turnstile site key (public) |
| `TURNSTILE_SECRET_KEY` | Optional | Cloudflare Turnstile secret key (server-only, never expose) |
| `NEXT_PUBLIC_REPO_URL` | Optional | Public GitHub repo URL shown in footer/about links |
| `RESEND_API_KEY` | Optional (enables email verification) | Resend API key. Unset = signups auto-verify, health shows `"email":"not-configured"` |
| `EMAIL_FROM` | With Resend | Sender on your verified domain, e.g. `AintFlix <hello@yourdomain.com>` |
| `NEXT_PUBLIC_SITE_URL` | Optional | Public URL for verification links (falls back to request origin) |
| `BLOCKED_COUNTRIES` | Optional | Geo-block list, comma ISO codes (e.g. `IN,PK,BD`). Unset = default `IN,PK,BD`; empty = block nobody |
| `GEO_BYPASS_SECRET` | With geo-blocking | Owner bypass secret — see Geo-blocking below. **Set before deploying if you are in a blocked country** |

Copy `.env.example` to `.env.local` for local development. Never commit real secrets.

## 🗄️ Database setup

**Easiest (Vercel Blob):** Project → Storage → Create Database → Blob → **Private** → Connect to project. `BLOB_READ_WRITE_TOKEN` is added automatically; redeploy and verify `GET /api/health` shows `"database":"blob"`. Accounts, history, watchlists, ratings, lists, preferences and login-attempt lockouts then persist across devices. The whole DB is one private JSON document with serialized, ETag-guarded writes — ideal for small/medium audiences; switch to Postgres at scale.

**Postgres upgrade (Neon or Supabase):**

1. Create a free project at [neon.tech](https://neon.tech) or [supabase.com](https://supabase.com).
2. Copy the Postgres connection string (use the pooled/serverless string on Neon; include `?sslmode=require` if offered).
3. Set it as `DATABASE_URL` locally and in your host's environment settings.
4. Run the schema setup provided in `db/` (see `docs/ARCHITECTURE.md` for the table list), then restart/redeploy. The app creates/uses tables for users, sessions, history, watchlist, ratings, lists, preferences, and login attempts.
5. Verify with `GET /api/health` and by signing up a fresh account.

## 📧 Email verification setup (Resend)

New accounts must verify their email before entering **once an email provider is configured**. Until then signups auto-verify (nobody gets locked out) and `GET /api/health` shows `"email":"not-configured"`.

1. Create a free account at [resend.com](https://resend.com).
2. Add and verify your domain (Resend shows the DNS records to add at your registrar; wait for "Verified").
3. Create an API key (Resend → API Keys).
4. In Vercel → Project → Settings → Environment Variables, set `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `AintFlix <hello@yourdomain.com>`), then redeploy.
5. Verify `GET /api/health` shows `"email":"resend"`, then sign up with a fresh email and confirm the verification email arrives.

> ⚠️ The default sender `onboarding@resend.dev` only delivers to the Resend account owner's own inbox. Real users require `EMAIL_FROM` on a domain you verified. Verification links expire in 24 hours, are single-use, and only a SHA-256 hash of the token is stored. Existing accounts are grandfathered as verified.

## 🌍 Geo-blocking (region gate)

Visitors whose IP country (Vercel's `x-vercel-ip-country` header, read in `src/middleware.ts`) is in `BLOCKED_COUNTRIES` get a branded 403 “isn’t available in your region yet” page; `/api/*` returns `403 {"error":"region_blocked"}` (including `/api/health`). Static assets and the favicon still load. Locally the header is absent, so dev/smoke are unaffected. `GET /api/health` reports the active list as `"geo":"IN,PK,BD"` (or `"none"`).

- **Configure:** set `BLOCKED_COUNTRIES` in Vercel env vars (comma ISO codes, case-insensitive). Unset = `IN,PK,BD`; set it **empty** to block nobody (kill switch). Redeploy after changing.
- **Owner bypass (set this first!):** generate `GEO_BYPASS_SECRET` (`openssl rand -base64 32`), set it in Vercel, redeploy, then open `https://your-site.example/?geo_bypass=<secret>` once per device/browser. You’re redirected to the clean URL with an httpOnly cookie holding only the SHA-256 hash of the secret (180 days). Without the secret set, no bypass is possible — if you deploy geo-blocking from inside a blocked country without it, you lock yourself out.
- **Rotation:** change `GEO_BYPASS_SECRET` and redeploy; all existing bypass cookies stop working, open the new link to re-authorize your devices. Never share or commit the secret or bypass link.
- **Limitation:** this is IP-country gating, like Netflix region locks — a VPN in a blocked country can still get in.
- **Debug:** the 403 page shows “Detected region: XX”, and allowed/bypass visitors can check their detected country via `"country"` in `GET /api/health`.

## 🎞️ TMDB setup

1. Create a free account at [themoviedb.org](https://www.themoviedb.org) → Settings → API.
2. **Production setup:** paste your TMDB **v3 API key** into the `TMDB_API_KEY` environment variable in Vercel (Project → Settings → Environment Variables), then redeploy. The key is read server-side only and sent as the `api_key` parameter to `api.themoviedb.org`; it never reaches the browser. (Alternatively set `TMDB_ACCESS_TOKEN` to a v4 read access token.)
3. Redeploy. The catalog now uses live TMDB metadata/artwork/trailers. If the key is missing or invalid, AintFlix automatically falls back to the built-in 72-title seed catalog — the site never breaks.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## 🔎 Browse & search API (paged, full catalog)

Beyond the loaded home catalog, browse/search page through the **entire** TMDB catalog server-side (seed catalog paging when no TMDB key is configured). Both require sign-in (401 anonymous) and are age-filtered server-side.

```
GET /api/browse?type=movie|series|anime|kids|adult|all
  &genre=<name|All>&sort=popularity|rating|year|az&page=N
  &year=YYYY&query=&format=film|tv        (format: anime only, default tv)
GET /api/search?q=&page=N
-> { titles, page, nextPage, totalPages, totalResults, source }   (search adds count)
```

- Invalid `type`/`sort`/`format`/`year` → 400. Browse `page` is a **global page** clamped to 1–25000 (see deep paging below); search `page` is clamped to 1–500 (TMDB never serves beyond page 500 for one query).
- **Deep paging (year-partitioned):** TMDB discover caps one query at page 500 / ~10k results, so plain browse (no `query=`, no explicit `year=`) partitions discover by release/first-air year — current year down to 1950 plus a pre-1950 bucket (`kids`/`all` interleave movie+TV buckets per year). Browse discover queries (deep and single-query, all types) are capped at today (`primary_release_date.lte` / `first_air_date.lte`), so unreleased titles never top the grid; an explicit future `year=` skips the cap, and search has no cap so upcoming titles stay findable by name. `totalResults`/`totalPages` are the sums of TMDB's own per-bucket totals (hundreds of thousands for movies; never invented — a single year with >10k titles still undercounts at TMDB's per-query cap), and a global `page` maps to (year bucket, page-in-bucket), so Load More pages far past 500. Global order is year-descending, then the chosen sort within each year. Bucket metadata is cached 6 hours (first request warms it with batched page-1 probes); if warmup fails, browse falls back to the single-query path. Explicit `year=` and `query=`/search keep single-query behavior (500-page cap). Totals are pre-quality-gate catalog size; `titles` is the poster+backdrop-gated, age-filtered subset; if a page comes back thin (<20), up to 3 sequential pages **within the bucket** are folded into one response and `nextPage` points past the last page fetched. Pages are cached 30 minutes.
- Sorts (within each year bucket under deep paging): popularity; rating (`vote_average` with a 50-vote floor); year (release/first-air date, 10-vote floor); A–Z (original title/name). `query=` switches to TMDB search endpoints (genre/sort don't exist there; `year` still applies per kind). Search page 1 merges loaded-catalog name/genre/cast matches ahead of TMDB results; `totalResults` stays TMDB's (local extras aren't counted, and multi-search totals include people, who are filtered out of `titles`).
- Genres map to TMDB ids per kind. TMDB's TV genre list has no Horror/Thriller/Music/Romance/History, so e.g. `type=series&genre=Horror` returns an honest empty page (`totalResults: 0`), while `type=all&genre=Romance` browses the movie half only. Anime = Animation + original language Japanese (`format=film` for anime movies).
- Age rules: kids mode / kids section = Family (movies) and Kids|Family (TV) genres, horror/thriller/crime excluded, `include_adult=false`; teen = `include_adult=false` plus post-filter; adult = `include_adult=true`. The **adult section is mature movies only** (US certification R and above): TMDB discover has no TV adult/certification filter, so mature series can't be queried honestly and aren't faked — they still appear in general series browse for adult accounts. Non-adult accounts get an empty adult page.
- Seed mode pages the built-in catalog 40 titles/page with the same shape (`source: "seed"`); seed anime are episodic, so `format=film` is empty there. If TMDB errors, browse/search fall back to a seed page rather than failing.
- **Title snapshots:** `POST /api/watchlist`, `POST|PUT /api/lists` and `POST /api/history` accept an optional `snapshot` (a full `Title` object) so browse/search finds render in My List/history even when they aren't in the loaded catalog. Snapshots are sanitized server-side (id must match, fields capped, artwork only from `image.tmdb.org`), stored per user (cap 1000, oldest evicted; kept when a title is removed), returned as `titleSnapshots` in those responses and in the session payload (`/api/auth/me`, login, signup).

## 🤖 Turnstile (captcha) setup

1. In the Cloudflare dashboard → Turnstile → Add widget; add your domain(s) (include `localhost` for dev).
2. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
3. Redeploy. Without keys, signup/login use the built-in captcha fallback — fine for demos, Turnstile recommended in production.

## ▲ Deploy on Vercel

1. Push this repo to GitHub and import it in [Vercel](https://vercel.com/new) (framework preset: Next.js, defaults are fine).
2. Connect a private Vercel Blob store (Storage tab — sets `BLOB_READ_WRITE_TOKEN` automatically) for persistent accounts, or set `DATABASE_URL` for Postgres; set `AUTH_SECRET`; add TMDB/Turnstile keys as above; set `NEXT_PUBLIC_REPO_URL` to the repo URL.
3. Deploy, then verify: home loads, demo login works, `/api/health` returns OK, age modes hide mature titles for a teen test account.
4. Add your custom domain in Vercel → Settings → Domains, and add that domain to the Turnstile widget.

## 🛡️ Security notes

- Passwords bcrypt-hashed; sessions in httpOnly, SameSite cookies signed with `AUTH_SECRET`
- Captcha on signup/login; lockout after 5 failed logins; login attempts logged for abuse detection
- Age-gating enforced server-side on catalog queries, not just hidden in the UI; age changes require the password
- Secrets are server-only env vars; only `NEXT_PUBLIC_*` values reach the browser
- Rotate `AUTH_SECRET` and database credentials if exposed; keep dependencies updated

## ⚖️ Legal note

The Terms, Privacy, Cookie, and DMCA pages in this repo are **templates, not legal advice**. Have them reviewed by a qualified lawyer for your jurisdiction before any commercial launch, replace placeholder contacts (`legal@`, `privacy@`, `dmca@aintflix.example`) and `[Jurisdiction]`, and obtain your own licences for any commercial playback. AintFlix must not be used to distribute pirated content.

## 🗺️ Roadmap

- [ ] Licensed playback source adapters (operator-supplied)
- [ ] Profiles per account with individual age modes and PINs
- [ ] Email verification and password reset
- [ ] Offline PWA caching for lists/history
- [ ] Admin catalog curation tools
- [ ] Native TV / mobile wrappers

## 🤝 Contributing

Issues and pull requests are welcome. Please: keep playback legal (no pirate sources, keys, or scrapers), preserve server-side age-gating in any catalog change, add tests or a manual verification note for auth changes, and never commit secrets or real user data.

## 📄 License

MIT — see `LICENSE`. Catalog metadata/artwork via TMDB when configured:

> This product uses the TMDB API but is not endorsed or certified by TMDB.
