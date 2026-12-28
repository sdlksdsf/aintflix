// Geo-blocking middleware (edge).
//
// Blocks visitors whose IP country (Vercel's `x-vercel-ip-country` header)
// is in BLOCKED_COUNTRIES (default IN,PK,BD; empty env = block nobody).
// The owner bypasses by opening any URL once with ?geo_bypass=<secret>
// where <secret> matches GEO_BYPASS_SECRET: we set an httpOnly cookie
// holding only the SHA-256 hash of the secret (180 days) and redirect to
// the clean URL. Rotating the secret invalidates existing bypass cookies.
// If GEO_BYPASS_SECRET is unset, no bypass is possible (fail closed for
// blocked countries). The secret / bypass param are never logged.
//
// Note: this is an IP-country gate (like Netflix region locks) — visitors
// using a VPN in a blocked country can still get in.
import { NextResponse, type NextRequest } from "next/server";
import {
  GEO_BYPASS_COOKIE,
  GEO_BYPASS_MAX_AGE_SEC,
  GEO_BYPASS_PARAM,
  blockedCountriesFromEnv,
  geoDecision,
  normalizeCountry,
  sha256Hex,
  timingSafeEqualStr,
} from "@/lib/geo";

function blockedHtml(country: string | null): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>AintFlix — Not available in your region</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0b0b10;color:#f5f5f7;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
  main{max-width:520px;text-align:center}
  .a{font-size:96px;font-weight:900;line-height:1;color:#e50914;text-shadow:0 0 42px rgba(229,9,20,.45)}
  h1{font-size:28px;font-weight:800;margin:18px 0 12px}
  p{color:#a7a7b3;line-height:1.6;font-size:15px}
  nav{margin-top:26px;display:flex;gap:18px;justify-content:center;flex-wrap:wrap}
  nav a{color:#cfcfd6;font-size:13px;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.25);padding-bottom:2px}
  nav a:hover{color:#fff}
  .region{margin-top:22px;font-size:12px;color:#6b6b78;letter-spacing:.08em;text-transform:uppercase}
</style>
</head>
<body>
<main>
  <div class="a" aria-hidden="true">A</div>
  <h1>AintFlix isn&rsquo;t available in your region yet</h1>
  <p>We&rsquo;re not able to offer AintFlix where you are right now. We&rsquo;re working on bringing every story to more places — thanks for your interest, and we hope to see you soon.</p>
  <nav>
    <a href="/about">About</a>
    <a href="/help">Help &amp; FAQ</a>
    <a href="/terms">Terms of Service</a>
    <a href="/privacy">Privacy Policy</a>
  </nav>
  <p class="region">Detected region: ${country ?? "unknown"}</p>
</main>
</body>
</html>`;
}

function blockedResponse(req: NextRequest, country: string | null): NextResponse {
  const headers = { "Cache-Control": "no-store" };
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "region_blocked", country }, { status: 403, headers });
  }
  return new NextResponse(blockedHtml(country), {
    status: 403,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function middleware(req: NextRequest) {
  const secret = process.env.GEO_BYPASS_SECRET || null;
  const url = req.nextUrl;

  // Owner bypass link: ?geo_bypass=<secret> -> set hash cookie, redirect clean.
  const bypassParam = url.searchParams.get(GEO_BYPASS_PARAM);
  if (secret && bypassParam && timingSafeEqualStr(bypassParam, secret)) {
    const clean = url.clone();
    clean.searchParams.delete(GEO_BYPASS_PARAM);
    const res = NextResponse.redirect(clean, 307);
    res.cookies.set(GEO_BYPASS_COOKIE, await sha256Hex(secret), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: GEO_BYPASS_MAX_AGE_SEC,
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const country = normalizeCountry(req.headers.get("x-vercel-ip-country"));
  const blocked = blockedCountriesFromEnv();
  // Only hash when it can matter (blocked country + secret configured).
  const expectedCookieHash =
    secret && country && blocked.includes(country) ? await sha256Hex(secret) : null;

  const decision = geoDecision({
    country,
    blocked,
    bypassCookie: req.cookies.get(GEO_BYPASS_COOKIE)?.value,
    expectedCookieHash,
  });

  return decision === "block" ? blockedResponse(req, country) : NextResponse.next();
}

export const config = {
  // Block pages + API (incl. /api/health); let static assets and the
  // favicon through for performance — the blocked page is inline-styled.
  matcher: ["/((?!_next/static|favicon.ico).*)"],
};
