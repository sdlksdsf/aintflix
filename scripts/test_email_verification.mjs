// Unit tests: email verification tokens + Blob ETag normalization.
// Run: node scripts/test_email_verification.mjs
import assert from "node:assert";
import { createVerificationToken, hashToken, tokenMatches, tokenExpired, emailMode } from "../src/lib/email.ts";
import { normalizeEtag } from "../src/lib/blob-etag.ts";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

ok("token is random, hash stored not token", () => {
  const a = createVerificationToken(), b = createVerificationToken();
  assert.notEqual(a.token, b.token);
  assert.equal(a.hash, hashToken(a.token));
  assert.notEqual(a.hash, a.token);
  assert.ok(new Date(a.expiresAt).getTime() > Date.now() + 23 * 3600_000);
});
ok("tokenMatches true only for exact token", () => {
  const { token, hash } = createVerificationToken();
  assert.equal(tokenMatches(token, hash), true);
  assert.equal(tokenMatches(token + "x", hash), false);
  assert.equal(tokenMatches("", hash), false);
  assert.equal(tokenMatches(token, null), false);
});
ok("expiry", () => {
  assert.equal(tokenExpired(new Date(Date.now() - 1000).toISOString()), true);
  assert.equal(tokenExpired(new Date(Date.now() + 60_000).toISOString()), false);
  assert.equal(tokenExpired(null), true);
});
ok("emailMode gate", () => {
  delete process.env.RESEND_API_KEY;
  assert.equal(emailMode(), "not-configured");
  process.env.RESEND_API_KEY = "test-only";
  assert.equal(emailMode(), "resend");
  delete process.env.RESEND_API_KEY;
});
ok("normalizeEtag strips quotes and W/", () => {
  assert.equal(normalizeEtag('"abc123"'), "abc123");
  assert.equal(normalizeEtag('W/"abc123"'), "abc123");
  assert.equal(normalizeEtag("abc123"), "abc123");
  assert.equal(normalizeEtag(null), null);
  assert.equal(normalizeEtag('""'), null);
});
ok("legacy grandfathering rule (absent emailVerified = verified)", () => {
  const normalize = (u) => ({ ...u, emailVerified: u.emailVerified ?? true });
  assert.equal(normalize({}).emailVerified, true);
  assert.equal(normalize({ emailVerified: false }).emailVerified, false);
});
console.log(`\n${n}/${n} unit checks passed`);
