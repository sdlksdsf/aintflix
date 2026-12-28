// Unit tests: geo-blocking decision logic.
// Run: node scripts/test_geo_block.mjs
import assert from "node:assert";
import {
  parseBlockedCountries,
  normalizeCountry,
  timingSafeEqualStr,
  sha256Hex,
  geoDecision,
} from "../src/lib/geo.ts";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };
const okAsync = async (name, fn) => { await fn(); n++; console.log("PASS", name); };

ok("parseBlockedCountries defaults to IN,PK,BD when unset", () => {
  assert.deepEqual(parseBlockedCountries(undefined), ["IN", "PK", "BD"]);
});
ok("empty env = kill switch (block nobody)", () => {
  assert.deepEqual(parseBlockedCountries(""), []);
  assert.deepEqual(parseBlockedCountries("   "), []);
});
ok("parse is case-insensitive, trims, dedupes, drops invalid", () => {
  assert.deepEqual(parseBlockedCountries("in, pk ,BD,in,xyz,1"), ["IN", "PK", "BD"]);
  assert.deepEqual(parseBlockedCountries("US"), ["US"]);
});
ok("normalizeCountry", () => {
  assert.equal(normalizeCountry("pk"), "PK");
  assert.equal(normalizeCountry(" US "), "US");
  assert.equal(normalizeCountry(null), null);
  assert.equal(normalizeCountry(""), null);
  assert.equal(normalizeCountry("PAK"), null);
});
ok("timingSafeEqualStr", () => {
  assert.equal(timingSafeEqualStr("secret", "secret"), true);
  assert.equal(timingSafeEqualStr("secret", "secrex"), false);
  assert.equal(timingSafeEqualStr("secret", "secret-longer"), false);
  assert.equal(timingSafeEqualStr("", ""), true);
});

await okAsync("sha256Hex matches known vector, never equals input", async () => {
  // sha256("abc") well-known test vector
  assert.equal(
    await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

const hash = await sha256Hex("testsecret");
const blocked = ["IN", "PK", "BD"];

ok("blocked countries blocked without bypass cookie", () => {
  for (const c of blocked) {
    assert.equal(
      geoDecision({ country: c, blocked, bypassCookie: undefined, expectedCookieHash: hash }),
      "block",
    );
  }
});
ok("valid bypass cookie allows blocked country", () => {
  assert.equal(
    geoDecision({ country: "PK", blocked, bypassCookie: hash, expectedCookieHash: hash }),
    "allow",
  );
});
ok("wrong/stale cookie still blocked (secret rotation invalidates)", () => {
  assert.equal(
    geoDecision({ country: "PK", blocked, bypassCookie: "0".repeat(64), expectedCookieHash: hash }),
    "block",
  );
});
ok("no secret configured = no bypass possible (fail closed)", () => {
  assert.equal(
    geoDecision({ country: "IN", blocked, bypassCookie: hash, expectedCookieHash: null }),
    "block",
  );
});
ok("allowed country and missing country pass", () => {
  assert.equal(
    geoDecision({ country: "US", blocked, bypassCookie: undefined, expectedCookieHash: hash }),
    "allow",
  );
  assert.equal(
    geoDecision({ country: null, blocked, bypassCookie: undefined, expectedCookieHash: hash }),
    "allow",
  );
});
ok("empty blocked list allows everyone", () => {
  assert.equal(
    geoDecision({ country: "PK", blocked: [], bypassCookie: undefined, expectedCookieHash: hash }),
    "allow",
  );
});

console.log(`\n${n}/${n} geo-block checks passed`);
