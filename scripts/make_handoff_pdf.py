#!/usr/bin/env python3
"""Generate the AintFlix agent-handoff PDF.
Usage: pip install reportlab && python3 scripts/make_handoff_pdf.py [output.pdf]
Default output: docs/AintFlix-Agent-Handoff.pdf"""
import sys
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (HRFlowable, PageBreak, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

OUT = sys.argv[1] if len(sys.argv) > 1 else "docs/AintFlix-Agent-Handoff.pdf"
ACCENT = colors.HexColor("#e50914")
DARK = colors.HexColor("#0b0b10")
GREY = colors.HexColor("#555560")
LIGHT = colors.HexColor("#f2f2f5")

styles = getSampleStyleSheet()
H1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=22, leading=27, textColor=DARK, spaceBefore=16, spaceAfter=8)
H2 = ParagraphStyle("H2", parent=styles["Heading2"], fontSize=15.5, leading=20, textColor=DARK, spaceBefore=14, spaceAfter=6)
H3 = ParagraphStyle("H3", parent=styles["Heading3"], fontSize=12.5, leading=16, textColor=ACCENT, spaceBefore=10, spaceAfter=4)
BODY = ParagraphStyle("Body", parent=styles["BodyText"], fontSize=10.5, leading=15.5, alignment=TA_LEFT, spaceAfter=6)
BULLET = ParagraphStyle("Bullet", parent=BODY, leftIndent=14, bulletIndent=4, spaceAfter=3)
CODE = ParagraphStyle("Code", parent=BODY, fontName="Courier", fontSize=9.5, leading=13.5,
                      backColor=LIGHT, borderPadding=(8, 8, 8), spaceAfter=8)
CELL = ParagraphStyle("Cell", parent=BODY, fontSize=9.5, leading=13, spaceAfter=0)
CELLB = ParagraphStyle("CellB", parent=CELL, fontName="Helvetica-Bold")

story = []
def h1(t): story.append(Paragraph(t, H1))
def h2(t): story.append(Paragraph(t, H2))
def h3(t): story.append(Paragraph(t, H3))
def p(t): story.append(Paragraph(t, BODY))
def bullets(items):
    for i in items:
        story.append(Paragraph(i, BULLET, bulletText="•"))
def code(t): story.append(Paragraph(t.replace("\n", "<br/>").replace(" ", "&nbsp;"), CODE))
def table(rows, widths):
    data = [[Paragraph(f"<b>{c}</b>" if r == 0 else c, CELLB if r == 0 else CELL)
             for c in row] for r, row in enumerate(rows)]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), DARK),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d8d8e0")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.append(t)
    story.append(Spacer(1, 8))

# ---------- Cover ----------
story.append(Spacer(1, 42 * mm))
story.append(Paragraph('<font color="#e50914"><b>Aint</b></font><b>Flix</b>',
                       ParagraphStyle("Logo", parent=BODY, fontSize=54, leading=58)))
story.append(Paragraph("Every story. One place.",
                       ParagraphStyle("Tag", parent=BODY, fontSize=17, textColor=GREY, spaceAfter=14)))
story.append(HRFlowable(width="100%", thickness=2.2, color=ACCENT))
story.append(Spacer(1, 8 * mm))
story.append(Paragraph("Agent Handoff &amp; Technical Guide",
                       ParagraphStyle("Title2", parent=BODY, fontSize=26, leading=32, fontName="Helvetica-Bold")))
story.append(Paragraph(
    "Everything another AI agent (or human developer) needs to understand, run, deploy and extend "
    "the AintFlix streaming website: architecture, data model, API, auth &amp; age-gating, the "
    "recommendation engine, environment variables, deployment, verification and known limitations.",
    ParagraphStyle("Sub", parent=BODY, fontSize=12.5, leading=18, textColor=GREY)))
story.append(Spacer(1, 10 * mm))
table([
    ["Item", "Detail"],
    ["Product", "Premium Netflix-style streaming experience + Crunchyroll-style anime hub"],
    ["Stack", "Next.js 15 (App Router) · TypeScript · React 19 · custom CSS · Postgres (optional)"],
    ["Demo account", "demo@aintflix.app / Demo1234! (works with zero configuration)"],
    ["Production catalog key", "Set TMDB_API_KEY (TMDB v3 key) in Vercel env vars — server-side only"],
    ["Playback honesty", "Official trailers + open-license preview streams, or a licensed source. Never pirated content."],
    ["Version / date", "1.0.0 · December 28, 2026"],
], [42 * mm, 128 * mm])
story.append(PageBreak())

h1("1. What AintFlix is — and is not")
p("AintFlix is a complete, deployable streaming <b>experience and catalog</b> web app: accounts with "
  "captcha and lockout protection, self-declared age modes (kids / teen / adult 18+), a cinematic "
  "home screen with a rotating hero, Continue Watching, Top 10 Today, explainable recommendations, "
  "an anime hub with sub/dub and custom lists, full watch history with resume, deep customization, "
  "a custom video player, legal pages, and a mobile bottom-navigation UI with PWA manifest.")
p("<b>What it is not:</b> it does not host, embed or link pirated movies or TV. Playback is official "
  "trailers and clearly-labelled open-license preview streams (Blender Foundation / CC0 samples), "
  "or a licensed source the operator connects. The UI says this honestly wherever playback starts. "
  "Any future agent must preserve this boundary. Dolby Atmos is handled the same honest way: the "
  "Spatial Audio setting applies real Web Audio enhancement in the player, and the copy explains "
  "that true Atmos passthrough depends on the device and licensed Atmos content.")
p("The site works <b>immediately with zero environment variables</b> (in-memory demo store + built-in "
  "72-title seed catalog with generated gradient poster art). Each env var upgrades one capability "
  "for production: Postgres for cross-device persistence, TMDB for live artwork/trailers, "
  "Cloudflare Turnstile for captcha.")

h1("2. Quick start")
code("npm install\nnpm run dev          # http://localhost:3000\n# sign in with demo@aintflix.app / Demo1234!\nnpm run build        # production build (must stay clean, no ignoreBuildErrors)\nnpm start            # production server\npython3 scripts/smoke_test.py http://localhost:3000   # 35-check API smoke test")
p("Requirements: Node.js 18.18+ (developed on Node 24). No other tooling is required; Python 3 is "
  "only used for the optional smoke test and this PDF generator (reportlab).")

h1("3. Repository map")
table([
    ["Path", "Purpose"],
    ["src/components/App.tsx", "Main client app: splash, auth screens, nav, home/hero/rows, browse, anime hub, kids/adult, search, My List + custom lists, history, settings, onboarding, detail modal, footer, mobile bottom nav"],
    ["src/components/Player.tsx", "Custom HTML5 player: seek/volume/speed/quality/CC demo captions/fullscreen, spatial-audio Web Audio graph, progress saving, resume, keyboard shortcuts"],
    ["src/components/ui.tsx", "Poster/backdrop art (TMDB image or generated gradient), hover-expanding cards, scrollable rows, Top 10 numerals"],
    ["src/components/LegalPage.tsx", "Renders legal/info pages from src/lib/legal.ts"],
    ["src/lib/types.ts", "Shared domain types (Title, Preferences, WatchEntry, CustomList, SessionPayload…)"],
    ["src/lib/catalog.ts", "72-title seed catalog (32 movies / 22 series / 18 anime; 14 kids, 12 adult), original synopses, preview-stream pool, episode generator, ageFilter()"],
    ["src/lib/tmdb.ts", "TMDB provider: trending/popular/anime discovery, mapping to Title, 30-min cache, seed fallback on any failure"],
    ["src/lib/store.ts", "Data layer with one interface: Postgres when DATABASE_URL is set, in-memory demo store otherwise; auto-creates tables; seeds demo account"],
    ["src/lib/auth.ts", "JWT sessions (jose, httpOnly cookie), bcrypt helpers, age modes, captcha (Turnstile or built-in signed challenge), honeypot/timing checks, rate limiting"],
    ["src/lib/recommend.ts", "Explainable recommendation scoring + More Like This (pure functions, client-safe)"],
    ["src/lib/legal.ts", "Terms, Privacy, Cookies, DMCA, About, Help content (professional templates)"],
    ["src/lib/api.ts", "Route-handler helpers (auth guard, JSON body, error shape)"],
    ["src/app/api/*", "REST route handlers (see §6)"],
    ["src/app/*/page.tsx", "Routes: /, /movies, /series, /anime, /kids, /adult, /search, /my-list, /history, /settings + legal pages"],
    ["src/app/globals.css", "Entire hand-crafted design system (themes, hero, cards, modal, player, responsive, reduced motion)"],
    ["db/schema.sql", "Postgres schema for manual provisioning (app also auto-creates)"],
    ["docs/", "ARCHITECTURE.md, AGENT-HANDOFF.md, this PDF"],
    ["scripts/", "smoke_test.py (35 checks), make_handoff_pdf.py"],
], [48 * mm, 122 * mm])

h1("4. Environment variables")
p("Copy <b>.env.example</b> to <b>.env.local</b> locally; in production set these in Vercel "
  "(Project → Settings → Environment Variables) and redeploy. No secrets are hardcoded anywhere; "
  "server keys never reach the client bundle.")
table([
    ["Variable", "Purpose", "If unset"],
    ["TMDB_API_KEY", "<b>Production catalog key.</b> TMDB v3 API key, sent server-side as the api_key parameter to api.themoviedb.org. Enables real posters, backdrops, cast and official trailers.", "Seed catalog (72 titles, generated art)"],
    ["TMDB_ACCESS_TOKEN", "Optional alternative: TMDB v4 read access token (Bearer). Takes precedence if both set.", "Falls back to TMDB_API_KEY, then seed"],
    ["DATABASE_URL", "Postgres connection string (Neon/Supabase/any). Cross-device accounts, history, lists, preferences. Tables auto-created.", "In-memory demo store (resets on restart)"],
    ["AUTH_SECRET", "Session JWT signing secret. Generate: openssl rand -base64 48. <b>Required in production.</b>", "Ephemeral per-process secret; sessions reset on restart"],
    ["NEXT_PUBLIC_TURNSTILE_SITE_KEY + TURNSTILE_SECRET_KEY", "Cloudflare Turnstile captcha with server-side siteverify.", "Built-in signed human challenge (math/word, single-use, 5-min expiry) + honeypot + timing check"],
    ["NEXT_PUBLIC_REPO_URL", "Public GitHub repo link shown in the footer (trust signal).", "Placeholder text in footer"],
], [52 * mm, 72 * mm, 46 * mm])
p("TMDB attribution (required, already in footer/legal/README): <i>“This product uses the TMDB API "
  "but is not endorsed or certified by TMDB.”</i> If the TMDB key is invalid, the catalog API logs "
  "the failure and serves the seed catalog — verified by smoke test with a deliberately bad key.")

h1("5. How the core systems work")
h2("5.1 Auth &amp; security")
bullets([
    "Sign up: name, email, password (8+ chars, upper/lower/number, strength meter), date of birth, captcha, explicit Terms/Privacy agreement checkbox. Sign-in page states: “By signing in you agree to our Terms of Service and Privacy Policy.”",
    "Passwords hashed with bcrypt (cost 12). Sessions are HS256 JWTs (jose) in an httpOnly, SameSite=Lax cookie (Secure in production; relaxed only on plain-http localhost for local testing), 30-day expiry.",
    "Login protection: 5 failed attempts per account+IP → 15-minute lockout with countdown message (DB-backed via login_attempts), plus per-IP rate limits on auth routes, generic error messages and constant-time bcrypt compare to prevent user enumeration.",
    "Captcha: Cloudflare Turnstile + server siteverify when configured; otherwise a server-issued signed challenge (JWT with hashed answer, single-use nonce, 5-minute expiry). Honeypot field and minimum-form-time check always apply.",
    "Security headers in next.config.mjs: CSP (self + Turnstile + TMDB images + preview-stream media hosts), X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS. All inputs validated/sanitized server-side; SQL is parameterized.",
])
h2("5.2 Age modes (kids / teen / adult)")
bullets([
    "Age is self-declared via date of birth at signup — age-gating, <b>not</b> government ID verification (stated in the Terms). Under 13 → kids mode; 13–17 → teen; 18+ → adult.",
    "Enforcement is <b>server-side</b>: GET /api/catalog filters by effective mode before anything reaches the client, so kids accounts can never receive non-kids titles in home, search, recommendations or Top 10 (smoke-tested). Teen accounts never receive adult (R/TV-MA) titles. The Adult 18+ section exists only for adult accounts.",
    "Kids Mode toggle + optional 4-digit PIN to exit (PIN stored as SHA-256 hash, verified server-side). Maturity cap (All/Teen/Kids) can only restrict further.",
    "Changing date of birth/age in Settings requires the current password — same for password change and account deletion. This stops a borrowed session from silently unlocking the adult catalog.",
])
h2("5.3 Catalog: seed vs TMDB")
p("Both providers return the same internal <b>Title</b> type. Seed mode: 72 well-known titles with "
  "original paraphrased synopses, maturity, score, cast, genres, seasons/episodes, anime sub/dub/"
  "simulcast flags, kids/adult flags, popularity, and gradient hues for generated poster art — fast "
  "and copyright-clean. TMDB mode: trending movies/TV, popular pages and Japanese-animation "
  "discovery, mapped with real w500 posters / w1280 backdrops, cached 30 minutes, with seed kids "
  "titles retained so Kids Mode is never empty. Any TMDB failure falls back to seed automatically.")
h2("5.4 Recommendations (explainable)")
p("Scoring in src/lib/recommend.ts blends: genre/type/cast affinity from watch history weighted by "
  "completion and recency, ratings (love +3 / like +1.6 / not-for-me −3.2 and exclusion), watchlist "
  "affinity, onboarding favorite-genre picks (cold start), and a popularity/score prior. Watched "
  "titles are excluded. Every pick carries a human reason — “Because you watched X”, “Starring Y, "
  "from titles you enjoyed”, “You picked Sci-Fi as a favorite” — plus a 72–99% match score shown on "
  "cards and the detail modal. Ratings and playback update recommendations immediately.")
h2("5.5 Player, history &amp; resume")
bullets([
    "Custom controls: play/pause, ±10s, seek, volume/mute, speed, quality selector, CC toggle with demo caption lines (size/language from Settings), fullscreen, keyboard shortcuts (space, arrows, F, Esc), auto-hiding UI.",
    "Preview streams are verified open-license MP4s (archive.org Blender films, ExoPlayer test media, MDN CC0, test-videos.co.uk), mapped deterministically per title/episode and labelled as previews in the player chrome.",
    "Progress saves every ~5 seconds, on pause and on close (POST /api/history); Continue Watching and the history page resume at the exact second, grouped Today/Yesterday/This week/Earlier, with per-item remove and clear-all.",
    "Spatial Audio: Web Audio lowshelf/highshelf enhancement + compressor, enabled only where the stream's CORS allows; graceful fallback with an honest note otherwise.",
])
h2("5.6 Data model")
p("Postgres tables (auto-created; see db/schema.sql): <b>users</b> (id, name, unique email, "
  "password_hash, dob, created_at), per-user JSONB collections <b>watch_history</b>, <b>watchlist</b>, "
  "<b>ratings</b>, <b>preferences</b>, <b>custom_lists</b> (all FK-cascading on account deletion), and "
  "<b>login_attempts</b> (key, count, locked_until). The in-memory backend implements the identical "
  "repository interface in src/lib/store.ts and seeds the demo account with sample history/list/"
  "ratings so first-run recommendations already feel personal.")

h1("6. API reference")
table([
    ["Route", "Method", "Purpose"],
    ["/api/auth/signup", "POST", "Create account (captcha + agreement + DOB). Sets session cookie. 201 + session payload"],
    ["/api/auth/login", "POST", "Sign in. 401 with attempts remaining; 423 when locked (15 min)"],
    ["/api/auth/logout", "POST", "Clear session cookie"],
    ["/api/auth/me", "GET", "Session payload: user, preferences, history, watchlist, ratings, lists, db/catalog/captcha modes"],
    ["/api/captcha", "GET", "Issue human challenge (or report Turnstile mode + site key)"],
    ["/api/catalog", "GET", "Age-filtered catalog. Optional ?q= ?type= ?genre= filters. Auth required"],
    ["/api/history", "GET / POST / DELETE", "Read history; upsert progress entry; delete one (?titleId=) or all"],
    ["/api/watchlist", "POST", "Toggle a title in My List"],
    ["/api/ratings", "POST", "Set/clear rating: love | like | notforme | null"],
    ["/api/preferences", "GET / PUT", "Read/save sanitized preferences (accent, theme, rows, kids mode+PIN, spatial audio…)"],
    ["/api/lists", "GET / POST / PUT / DELETE", "Custom lists: create, rename, toggle title, delete"],
    ["/api/account", "POST", "Actions: changeName, changeAge (password), changePassword, verifyPin, export (JSON), deleteAccount (password + DELETE)"],
    ["/api/health", "GET", "Liveness + active database/catalog/captcha modes"],
], [52 * mm, 34 * mm, 84 * mm])
p("Errors are JSON <b>{ error: string }</b> with appropriate status codes. All routes except health, "
  "captcha and auth require a valid session cookie.")

h1("7. Deployment (Vercel + GitHub)")
bullets([
    "<b>GitHub:</b> create a public repo (e.g. <i>aintflix</i>) with a professional description, push this codebase, then set NEXT_PUBLIC_REPO_URL to the repo URL so the site footer links to it.",
    "<b>Vercel:</b> import the repo (framework preset: Next.js, defaults are correct). Add env vars: <b>TMDB_API_KEY</b> (production catalog), <b>AUTH_SECRET</b>, <b>DATABASE_URL</b> (Neon/Supabase Postgres), optionally Turnstile keys and NEXT_PUBLIC_REPO_URL. Deploy.",
    "<b>Database:</b> create a free Neon or Supabase Postgres, copy its connection string into DATABASE_URL (include sslmode=require where offered). Tables and the demo account are created automatically on first request.",
    "<b>Verify after deploy:</b> open /api/health (expect database: postgres, catalog: tmdb), sign in as demo, create a kids account and confirm only kids titles appear, and run the smoke test against the production URL.",
])

h1("8. Verification performed (v1.0.0)")
bullets([
    "<b>npm run build</b>: clean TypeScript + lint, 20 routes, ~136 kB first-load JS on app pages. No ignoreBuildErrors.",
    "<b>Smoke test (scripts/smoke_test.py): 35/35 checks passed</b> against the production server — home/legal/browse pages 200, security headers, health, catalog auth guard, captcha issue, demo login, catalog mix (72 titles: 32/22/18, 14 kids, 12 adult), history save/read/resume, watchlist, ratings, custom lists, preferences, kids signup + strictly-kids catalog + filtered search, teen no-adult catalog, age-change password gate (403 without, success with), 5-failure lockout (401×4 → 423, correct password still locked), bad-captcha and honeypot rejection.",
    "<b>TMDB fallback:</b> with a deliberately invalid TMDB_API_KEY, the API logged the TMDB 401 and served all 72 seed titles — the site never breaks on a bad key.",
    "<b>Preview streams:</b> every URL in the pool was range-request verified (HTTP 200/206, video/mp4) before shipping.",
    "Not yet verified: live Postgres backend (no database was available in the build environment — code path is implemented and schema-shipped but untested against a real server), live TMDB success path (key verified separately by the owner; mapping code follows the documented API), Turnstile widget (needs real keys), and visual QA in a real browser/device lab. Treat these as the first post-deploy checks, not as proven.",
])

h1("9. Known limitations &amp; next steps")
bullets([
    "Playback is previews/trailers until a licensed source is connected; wiring a real provider (e.g. Mux/Cloudflare Stream + DRM) is the main product step. The player already isolates this behind previewStreamFor().",
    "Single profile per account (Netflix-style multi-profile + per-profile PINs would be a natural extension of the preferences model).",
    "Rate limiting and captcha nonces are per-instance in memory (login lockout is DB-backed). For multi-instance scale, move them to Postgres/Redis.",
    "TMDB maturity mapping is conservative (adult flag + family genres); fetching certifications via append_to_response would sharpen teen/kids filtering in TMDB mode. Trailer keys can likewise be enriched per title.",
    "Interface language preference is stored but UI strings are English-only; subtitle tracks are demo captions until real WebVTT tracks are supplied.",
    "Legal pages are professional templates, <b>not legal advice</b> — have a lawyer review Terms/Privacy/DMCA and fill the [Jurisdiction] and contact placeholders before commercial launch.",
    "Suggested next features: profiles, downloads, notifications for new episodes, admin catalog tools, analytics-driven Top 10 (currently popularity-ranked), and native wrappers via the PWA manifest.",
])

h1("10. Rules for future agents")
bullets([
    "Never add pirate streaming sources, keys or embeds. Playback stays trailers / open-license previews / licensed sources, labelled honestly.",
    "Never hardcode secrets. TMDB_API_KEY, DATABASE_URL, AUTH_SECRET and Turnstile keys come from env vars only, server-side.",
    "Age-gating is enforced server-side in /api/catalog — keep it that way; never trust the client to filter kids/teen catalogs.",
    "Keep the build clean (no ignoreBuildErrors), run scripts/smoke_test.py after changes, and update README/docs/this PDF when behavior changes.",
    "Preserve honest copy: spatial audio ≠ guaranteed Atmos, age-gating ≠ ID verification, previews ≠ full movies, legal templates ≠ legal advice.",
])
story.append(Spacer(1, 6 * mm))
story.append(HRFlowable(width="100%", thickness=1.2, color=ACCENT))
p("AintFlix v1.0.0 — MIT licensed code. Catalog metadata via TMDB when configured: "
  "“This product uses the TMDB API but is not endorsed or certified by TMDB.” "
  "Seed synopses are original paraphrases; preview streams are open-license samples "
  "(Blender Foundation / CC0). Demo: demo@aintflix.app / Demo1234!")

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8.5)
    canvas.setFillColor(GREY)
    canvas.drawString(15 * mm, 12 * mm, "AintFlix — Agent Handoff & Technical Guide · v1.0.0")
    canvas.drawRightString(195 * mm, 12 * mm, f"Page {doc.page}")
    canvas.restoreState()

doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm,
                        topMargin=16 * mm, bottomMargin=16 * mm,
                        title="AintFlix — Agent Handoff & Technical Guide",
                        author="AintFlix")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(f"Wrote {OUT}")
