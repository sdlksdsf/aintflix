# AintFlix — Architecture

AintFlix is a premium Netflix-style streaming *experience/catalog* app. Playback is official trailers and legally free open-license preview streams, or a licensed source the operator connects. It does not host or provide pirated movies. This document describes how the codebase is put together so a developer (or AI agent) can change it safely. Companion doc: [AGENT-HANDOFF.md](AGENT-HANDOFF.md).

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js (App Router) + React + TypeScript | Server components for pages, route handlers for API |
| Styling | CSS (design tokens / utility classes in `src/app`) | Dark cinematic theme, responsive, mobile bottom nav |
| Auth | Custom email+password, bcrypt hashing, signed httpOnly session cookie | `AUTH_SECRET` signs sessions; no plaintext passwords ever |
| Captcha | Cloudflare Turnstile when configured, built-in fallback otherwise | Keys: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
| Database | Postgres (Neon or Supabase) via `DATABASE_URL` | In-memory store fallback when unset (demo/dev only) |
| Catalog | TMDB API when `TMDB_ACCESS_TOKEN`/`TMDB_API_KEY` set, else built-in seed catalog | Server-side fetches only; keys never reach the browser |
| Audio | Web Audio spatial enhancement in the player | Not certified Dolby Atmos; passthrough depends on device + licensed content |
| Hosting | Vercel (recommended) | Any Node host works; PWA manifest in `public/` |

## Repo map

```
aintflix/
├── README.md                  # setup, env vars, deploy
├── docs/
│   ├── ARCHITECTURE.md        # this file
│   └── AGENT-HANDOFF.md       # operational handoff for AI agents
├── db/                        # SQL schema / migrations for Postgres
├── public/                    # icons, manifest, static assets
├── scripts/                   # seed / maintenance scripts
└── src/
    ├── app/
    │   ├── page.tsx           # home: hero, rows, Top 10, recommendations
    │   ├── movies/ series/ anime/ kids/ adult/ search/
    │   ├── my-list/ history/ settings/
    │   ├── terms/ privacy/ cookies/ dmca/ about/ help/   # render src/lib/legal.ts
    │   └── api/
    │       ├── auth/signup|login|logout|me/
    │       ├── captcha/ catalog/ health/
    │       └── history/ watchlist/ ratings/ preferences/ lists/ account/
    ├── components/            # header, rows, cards, player, modals, forms
    └── lib/
        ├── legal.ts           # LEGAL_PAGES content (terms/privacy/cookies/dmca/about/help)
        ├── types.ts           # shared types (Title, User, AgeMode, …)
        ├── store.*            # data layer: Postgres or in-memory implementation
        ├── catalog.*          # seed catalog + TMDB client/normalisation
        ├── auth.*             # hashing, sessions, lockout
        └── recommend.*        # scoring + reason labels
```

Exact filenames inside `src/lib` and `src/components` may evolve; the boundaries above are the contract: pages render, `api/*` mutates, `lib/*` holds logic, `legal.ts` is pure content.

## Data model

Postgres tables (mirrored by the in-memory store for demos):

| Table | Key fields | Purpose |
|---|---|---|
| `users` | `id`, `name`, `email` (unique), `password_hash` (bcrypt), `date_of_birth`, `age_mode` (derived), `kids_pin_hash` (nullable), `created_at` | Account + age-gating source of truth |
| `sessions` | `id`, `user_id`, `expires_at`, `created_at` | Server-side session records behind the cookie |
| `login_attempts` | `id`, `email`, `ip`, `success`, `created_at` | Lockout after 5 failures + abuse logs |
| `preferences` | `user_id` (PK), `theme`, `layout`, `spatial_audio`, `subtitle_lang`, `audio_lang`, `json` | Per-account customization |
| `watch_history` | `id`, `user_id`, `title_id`, `progress_seconds`, `duration_seconds`, `watched_at` | Continue Watching + recommendation signal |
| `watchlist` | `user_id`, `title_id`, `added_at` (PK pair) | My List |
| `ratings` | `user_id`, `title_id`, `rating`, `rated_at` (PK pair) | Thumbs/star ratings, strong rec signal |
| `lists` | `id`, `user_id`, `name`, `kind` (custom/anime), `created_at` | Custom + Crunchylist-style lists |
| `list_items` | `list_id`, `title_id`, `position` (PK pair) | Ordered list membership |

Catalog titles are **not** user data: they come from the seed catalog or TMDB and are referenced by stable `title_id`. Age rating / maturity flags on each title drive age filtering. No payment tables exist — there are currently no subscriptions or charges.

## Request flow

1. **Page request** → Next.js server component reads the session cookie, resolves the user + age mode, fetches catalog (seed or TMDB, server-side, cached), filters by age mode, scores recommendations, renders rows.
2. **Auth** → `POST /api/auth/signup|login` validates input + captcha, checks lockout, verifies bcrypt hash, sets httpOnly session cookie. `GET /api/auth/me` returns the current user (never the password hash). `POST /api/auth/logout` clears the session.
3. **Mutations** → history/watchlist/ratings/lists/preferences/account route handlers re-check the session server-side on every call; the client never asserts its own user id or age mode.
4. **Playback** → player loads an official trailer embed or open-license preview stream URL from the catalog entry; spatial audio processing happens client-side via Web Audio.
5. **Health** → `GET /api/health` reports app/store/catalog mode for smoke tests.

## Age-gating

- Date of birth is **self-declared** at signup. This is not government ID verification and no identity documents are collected.
- Derived age mode: **<13 → kids** (kids-only catalog), **13–17 → teen** (no mature/adult titles), **18+ → adult** (full catalog incl. adult/mature section).
- Enforcement is **server-side** in catalog queries and API responses — restricted titles are never sent to under-age clients, not merely hidden with CSS.
- Changing date of birth / age mode requires the account password (`POST /api/account` with the relevant action). Optional kids PIN gates leaving kids mode.
- Metadata maturity flags can be imperfect; Help/Terms tell parents to check titles themselves.

## Recommendation scoring

Explainable, content-based scoring — no ad profile, no black box:

```
score(title) = 3.0 × genre affinity (from ratings + finished history)
             + 2.0 × similarity to highly rated titles (genre/cast/keywords)
             + 1.5 × list affinity (genres in My List / custom lists)
             + 1.0 × popularity / Top 10 trend
             − penalty for already finished or low-rated titles
```

- Rows are grouped by dominant reason ("Because you watched X", "More like Y", "Top 10 today") so the UI can label *why* each row exists.
- Cold start (new account): popularity + Top 10 + genre onboarding picks.
- Clearing watch history removes history signals; ratings remain until changed. Kids/teen modes score only within their allowed catalog.

Weights above are the design intent; tune in `src/lib/recommend.*` and keep reason labels truthful after any change.

## Security design

- **Passwords:** bcrypt-hashed, never stored or logged in plaintext, never returned by any API.
- **Sessions:** httpOnly, SameSite cookies signed with `AUTH_SECRET`; server-side session records allow revocation.
- **Captcha:** Turnstile verified server-side on signup/login when configured; built-in challenge fallback for zero-config demos.
- **Lockout:** 5 failed logins → temporary lockout for that account, recorded in `login_attempts` with IP + timestamp.
- **Authorization:** every API mutation derives the user from the session; age mode derived from stored DOB, never from client input.
- **Secrets:** only `NEXT_PUBLIC_*` vars reach the browser. TMDB and Turnstile secret keys, `DATABASE_URL`, and `AUTH_SECRET` are server-only.
- **Data rights:** Settings supports export and account deletion; deletion removes personal data subject to limited security/legal retention (see Privacy Policy).

## Scaling notes

- **Catalog:** cache TMDB responses server-side (ISR / in-memory TTL) and respect TMDB rate limits; the seed catalog keeps demos working with zero external calls.
- **Database:** use Neon's pooled connection string on serverless; index `watch_history(user_id, watched_at)`, `login_attempts(email, created_at)`, and list-item ordering.
- **Stateless app tier:** sessions in DB/cookie, no local disk state — horizontal scaling on Vercel is the default path. The in-memory store is single-instance demo-only and must not be used in production.
- **Media:** trailers/previews are streamed from their licensed/open sources, not proxied or stored; artwork via TMDB image CDN when configured.
- **Abuse:** keep captcha + lockout on in production; add rate limiting at the edge if signup abuse appears.

This product uses the TMDB API but is not endorsed or certified by TMDB.
