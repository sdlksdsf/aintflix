# AintFlix — Agent Handoff

For the next AI agent (or developer) picking up this repo. Read this first, then [ARCHITECTURE.md](ARCHITECTURE.md) and the [README](../README.md). Verify claims against the code before repeating them to the user — this doc describes intended behaviour.

## What the product is — and is not

**Is:** a premium Netflix-style streaming *experience/catalog* web app (Next.js): cinematic home, Top 10, movies/series/anime hub (sub/dub, Crunchylist-style lists), search, My List + custom lists, watch history/Continue Watching, explainable recommendations, customization, spatial-audio enhancement, mobile/PWA, full auth with age modes, and built-in legal/help pages.

**Is not:** a pirate streaming service. AintFlix does **not** host, scrape, or provide pirated movies/shows, free copyrighted playback, or circumvention tools. Playback = official trailers + legally free open-license preview streams, or a licensed source the operator connects. **Never** add pirate sources, streaming keys, or "free movie" scrapers, even if asked to "just make playback work" — offer the legal routes instead (trailers, open-license previews, operator-licensed source). No subscriptions/payments exist yet; plan screens are placeholders.

## Repo map (key files)

```
README.md                  setup / env / deploy / legal note
docs/ARCHITECTURE.md       stack, data model, scoring, security, scaling
docs/AGENT-HANDOFF.md      this file
db/                        Postgres schema/migrations
public/                    manifest, icons, static assets
scripts/                   seed/maintenance scripts
src/app/                   pages: home, movies, series, anime, kids, adult,
                           search, my-list, history, settings,
                           terms, privacy, cookies, dmca, about, help
src/app/api/               route handlers (list below)
src/components/            header, rows/cards, player, modals, auth forms
src/lib/legal.ts           LEGAL_PAGES content — pure data, no logic
src/lib/types.ts           shared types
src/lib/store.*            data layer (Postgres or in-memory)
src/lib/catalog.*          seed catalog + TMDB client
src/lib/auth.*             bcrypt, sessions, captcha verify, lockout
src/lib/recommend.*        scoring + reason labels
```

Legal pages render from `LEGAL_PAGES` in `src/lib/legal.ts` (keys: `terms`, `privacy`, `cookies`, `dmca`, `about`, `help`). Edit copy there, not in page components. Keep the TMDB attribution verbatim wherever metadata is credited: "This product uses the TMDB API but is not endorsed or certified by TMDB."

## Environment variables

| Variable | Needed for | If unset |
|---|---|---|
| `DATABASE_URL` | Production Postgres (Neon/Supabase) | In-memory store (demo only, data lost on restart) |
| `AUTH_SECRET` | Signing sessions | Dev fallback; **must** set in production (`openssl rand -base64 32`) |
| `TMDB_ACCESS_TOKEN` | Live TMDB metadata/artwork (preferred) | Falls back to `TMDB_API_KEY`, then seed catalog |
| `TMDB_API_KEY` | TMDB v3 key alternative | Seed catalog |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile captcha widget | Built-in captcha fallback |
| `TURNSTILE_SECRET_KEY` | Server-side captcha verification | Built-in captcha fallback |
| `NEXT_PUBLIC_REPO_URL` | Repo link in footer/about | Link hidden or placeholder |

Never commit secrets; only `NEXT_PUBLIC_*` may reach the browser. Local dev: `.env.local`. Production: host env settings (Vercel → Settings → Environment Variables), then redeploy.

## How the systems work

**Auth.** Signup/login/logout/me under `/api/auth/*`. Passwords bcrypt-hashed, never plaintext, never returned by APIs. Session = signed httpOnly SameSite cookie + server-side session record. Every mutation derives the user from the session — never trust a client-sent user id.

**Captcha.** If Turnstile keys are set, the widget renders on signup/login and the server verifies the token with `TURNSTILE_SECRET_KEY`. If unset, a built-in challenge (served via `GET /api/captcha`) is used so demos work with zero config. Keep server-side verification in both paths; a client-only check is not a check.

**Lockout.** Failed logins are recorded (email, IP, timestamp). After **5 failures**, further attempts for that account are temporarily locked and the UI shows the wait. Successful login resets the counter. Do not weaken this to "fix" a demo login problem — use the demo credentials or reset the demo data.

**Age modes.** Self-declared DOB at signup (explicitly **not** government ID verification). Derived mode: `<13` kids-only catalog; `13–17` no mature/adult; `18+` full catalog incl. adult section. Filtering is server-side in catalog/API responses. Changing DOB/age mode requires the account password via `POST /api/account`. Optional kids PIN gates exiting kids mode. Any new catalog surface must apply the same filter — check kids/teen accounts explicitly after catalog changes.

**Recommendations.** Content-based, explainable scoring in `src/lib/recommend.*`: genre affinity from ratings/history, similarity to highly rated titles, list affinity, popularity/Top 10, minus finished/low-rated. Rows carry reason labels ("Because you watched…"). Cold start = popularity/Top 10. Clearing history removes history signals. Keep labels truthful if you retune weights (see ARCHITECTURE.md).

**Catalog: seed vs TMDB.** With TMDB keys, server fetches/normalises TMDB metadata + artwork (cached; respect rate limits). Without keys, the built-in seed catalog powers the full UI. Both paths must produce the same `Title` shape, including maturity flags and trailer/preview URLs. Trailer/preview playback only — never full copyrighted films.

**Store: memory vs Postgres.** `DATABASE_URL` set → Postgres (users, sessions, login_attempts, preferences, watch_history, watchlist, ratings, lists, list_items). Unset → in-memory store with seeded demo data; resets on restart, single-instance only. Feature code talks to the store interface only — do not branch on backend outside `src/lib/store.*`. Schema lives in `db/`.

## API routes

| Method & path | Purpose |
|---|---|
| `POST /api/auth/signup` | Create account (name, email, DOB, password, captcha) |
| `POST /api/auth/login` | Sign in (captcha + lockout enforced) |
| `POST /api/auth/logout` | Clear session |
| `GET /api/auth/me` | Current user + age mode (no password hash) |
| `GET /api/captcha` | Built-in captcha challenge (fallback mode) |
| `GET /api/catalog` | Age-filtered catalog / search / category query |
| `GET /api/history` | Watch history + Continue Watching |
| `POST /api/history` | Record progress / watched title |
| `DELETE /api/history` | Remove one entry or clear all |
| `POST /api/watchlist` | Toggle My List membership |
| `POST /api/ratings` | Set/clear a title rating |
| `GET /api/preferences` | Read account preferences |
| `PUT /api/preferences` | Update preferences (theme, audio, subtitles, …) |
| `GET /api/lists` | Custom + anime lists with items |
| `POST /api/lists` | Create list / add item |
| `PUT /api/lists` | Rename list / reorder items |
| `DELETE /api/lists` | Delete list / remove item |
| `POST /api/account` | Account actions via `action` field: e.g. `change-age` (password required), `set-kids-pin`, `export-data`, `delete-account`, `change-password` |
| `GET /api/health` | Smoke check: app/store/catalog mode |

All mutating routes require a valid session and re-derive age mode server-side. Keep this table updated when routes change.

## Demo credentials

- Email: `demo@aintflix.app`
- Password: `Demo1234!`

Shared evaluation account; may be reset. Adult age mode. Do not store personal data in it, and do not change its password without updating README + this file.

## Known limitations

- **Playback is previews only** (trailers/open-license) unless the operator connects a licensed source. This is a legal boundary, not a bug.
- **Age-gating is self-declared DOB**, not ID verification; a determined minor can lie at signup. Password-gated age changes + kids PIN mitigate casual bypass only.
- **Spatial audio is browser enhancement**, not certified Dolby Atmos decoding; true passthrough needs compatible device/equipment + licensed Atmos content.
- **In-memory store** loses data on restart and does not scale; production requires `DATABASE_URL`.
- **No payments/subscriptions**, no email verification or password-reset flow yet; legal contacts (`*@aintflix.example`) and `[Jurisdiction]` are placeholders.
- **TMDB metadata quality varies** (maturity flags, sub/dub labels); seed data is curated but small.
- Legal pages are templates, not legal advice; lawyer review required before commercial launch.

## Next steps (suggested order)

1. Operator setup: Postgres + `AUTH_SECRET` + TMDB + Turnstile in production; replace legal placeholders.
2. Email verification + password reset; per-account profiles with individual age modes/PINs.
3. Licensed playback adapter interface (operator-supplied source) behind the existing player.
4. Admin curation for seed catalog / maturity-flag corrections.
5. Offline PWA caching for lists/history; TV/mobile wrappers.
6. Automated tests around auth, lockout, and age filtering before adding features that touch them.

## Verification commands

```bash
npm install
npm run build          # must pass with no type errors
npm start              # production server on :3000 (or: npm run dev)
```

Smoke tests (adjust host/port; use a cookie jar for authed calls):

```bash
curl -s http://localhost:3000/api/health
curl -s http://localhost:3000/api/catalog | head -c 500
curl -s -c /tmp/cookies.txt -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@aintflix.app","password":"Demo1234!"}'
curl -s -b /tmp/cookies.txt http://localhost:3000/api/auth/me
curl -s -b /tmp/cookies.txt http://localhost:3000/api/history
```

Manual checks before calling anything done: home rows + Top 10 render; teen test account sees no mature titles (check `/api/catalog` output, not just UI); 5 bad logins trigger lockout; trailer/preview plays with spatial audio toggle; My List/history persist across reload (Postgres mode); legal pages `/terms /privacy /cookies /dmca /about /help` render; mobile layout + PWA install prompt sane.

This product uses the TMDB API but is not endorsed or certified by TMDB.
