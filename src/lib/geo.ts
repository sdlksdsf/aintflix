// Geo-blocking logic (edge-safe: no Node imports, Web Crypto only).
// Used by src/middleware.ts and the health endpoint. Pure helpers are
// unit-tested in scripts/test_geo_block.mjs.

export const DEFAULT_BLOCKED_COUNTRIES = ["IN", "PK", "BD"] as const;
export const GEO_BYPASS_COOKIE = "af-geo-bypass";
export const GEO_BYPASS_PARAM = "geo_bypass";
export const GEO_BYPASS_MAX_AGE_SEC = 180 * 24 * 60 * 60; // 180 days

/**
 * Parse BLOCKED_COUNTRIES.
 * - undefined (env unset) -> default IN,PK,BD
 * - "" / whitespace only  -> [] (kill switch: block nobody)
 * - "in, pk ,BD"          -> ["IN","PK","BD"] (case-insensitive, deduped)
 * Invalid entries (not 2 letters) are ignored.
 */
export function parseBlockedCountries(raw: string | undefined): string[] {
  if (raw === undefined) return [...DEFAULT_BLOCKED_COUNTRIES];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const code = part.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

export function blockedCountriesFromEnv(): string[] {
  return parseBlockedCountries(process.env.BLOCKED_COUNTRIES);
}

/** Health-endpoint field: blocked list, or "none". Never includes secrets. */
export function geoHealthField(): string {
  const list = blockedCountriesFromEnv();
  return list.length ? list.join(",") : "none";
}

export function normalizeCountry(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

/** Length check first, then constant-time-ish XOR compare. */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** SHA-256 hex via Web Crypto (available in edge runtime and Node >= 19). */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type GeoDecision = "allow" | "block";

/**
 * Decide a request. `expectedCookieHash` is sha256(GEO_BYPASS_SECRET), or
 * null when no secret is configured (then no bypass is possible).
 * Missing/unknown country (local dev, non-Vercel) is allowed so dev and
 * smoke tests are unaffected.
 */
export function geoDecision(opts: {
  country: string | null;
  blocked: string[];
  bypassCookie: string | null | undefined;
  expectedCookieHash: string | null;
}): GeoDecision {
  const { country, blocked, bypassCookie, expectedCookieHash } = opts;
  if (!country || blocked.length === 0) return "allow";
  if (!blocked.includes(country)) return "allow";
  if (
    expectedCookieHash &&
    bypassCookie &&
    timingSafeEqualStr(bypassCookie, expectedCookieHash)
  ) {
    return "allow";
  }
  return "block";
}
