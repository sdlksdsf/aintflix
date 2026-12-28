#!/usr/bin/env python3
"""AintFlix smoke test. Usage: start the app (npm start), then:
   python3 scripts/smoke_test.py [base_url]   (default http://localhost:3000)
Exits non-zero if any check fails."""
import http.cookiejar
import json
import re
import sys
import time
import urllib.request
import uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" — {detail}" if detail else ""))


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def req(self, path, method="GET", body=None):
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(BASE + path, data=data, method=method,
                                   headers={"content-type": "application/json"})
        try:
            with self.opener.open(r, timeout=20) as resp:
                text = resp.read().decode()
                return resp.status, resp.headers, text
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read().decode()

    def json(self, path, method="GET", body=None):
        status, headers, text = self.req(path, method, body)
        try:
            return status, headers, json.loads(text)
        except Exception:
            return status, headers, {"_raw": text[:200]}


WORD_ANSWERS = {
    "Type the word STREAM backwards": "maerts",
    "How many letters are in the word CINEMA?": "6",
    "Type the word POPCORN in lowercase": "popcorn",
    "What color do you get mixing blue and yellow? (one word)": "green",
    "Type the missing word: movies, series and ____": "anime",
}


def solve_captcha(client):
    for _ in range(20):
        _, _, data = client.json("/api/captcha")
        if data.get("mode") == "turnstile":
            return {"turnstileToken": "smoke-test"}
        q = data.get("question", "")
        m = re.match(r"What is (\d+) ([+−-]) (\d+)\?", q)
        if m:
            a, op, b = int(m.group(1)), m.group(2), int(m.group(3))
            return {"captchaToken": data["token"], "captchaAnswer": str(a + b if op == "+" else a - b)}
        if q in WORD_ANSWERS:
            return {"captchaToken": data["token"], "captchaAnswer": WORD_ANSWERS[q]}
    raise RuntimeError("could not solve captcha")


def auth_body(client, **kw):
    body = dict(kw)
    body.update(solve_captcha(client))
    body["website"] = ""
    body["formStartedAt"] = int(time.time() * 1000) - 5000
    return body


def main():
    anon = Client()
    status, headers, text = anon.req("/")
    check("home 200", status == 200 and "AintFlix" in text, f"status={status}")
    check("security headers", headers.get("X-Frame-Options") == "DENY"
          and "Content-Security-Policy" in headers and headers.get("X-Content-Type-Options") == "nosniff")
    for page in ["/terms", "/privacy", "/cookies", "/dmca", "/about", "/help", "/movies", "/anime", "/kids", "/settings"]:
        status, _, text = anon.req(page)
        check(f"page {page} 200", status == 200, f"status={status}")
    status, _, health = anon.json("/api/health")
    check("health", status == 200 and health.get("ok") is True and "country" in health, json.dumps(health))
    status, _, _ = anon.json("/api/catalog")
    check("catalog requires auth", status == 401, f"status={status}")
    status, _, _ = anon.json("/api/browse?type=movie")
    check("browse requires auth", status == 401, f"status={status}")
    status, _, _ = anon.json("/api/search?q=dune")
    check("search requires auth", status == 401, f"status={status}")
    status, _, cap = anon.json("/api/captcha")
    check("captcha issued", status == 200 and cap.get("mode") in ("builtin", "turnstile"), cap.get("mode", "?"))

    # Demo login
    demo = Client()
    status, _, data = demo.json("/api/auth/login", "POST",
                                auth_body(demo, email="demo@aintflix.app", password="Demo1234!"))
    check("demo login", status == 200 and data.get("user", {}).get("email") == "demo@aintflix.app", f"status={status}")
    status, _, cat = demo.json("/api/catalog")
    titles = cat.get("titles", [])
    check("adult catalog has adult titles", status == 200 and any(t["adult"] for t in titles),
          f"count={len(titles)} mode={cat.get('mode')}")
    check("catalog mix", all(any(t["type"] == k for t in titles) for k in ("movie", "series", "anime"))
          and sum(1 for t in titles if t["kids"]) >= 8,
          f"movies={sum(1 for t in titles if t['type']=='movie')} series={sum(1 for t in titles if t['type']=='series')} "
          f"anime={sum(1 for t in titles if t['type']=='anime')} kids={sum(1 for t in titles if t['kids'])} adult={sum(1 for t in titles if t['adult'])}")

    # Paged browse + search over the full catalog
    status, _, br = demo.json("/api/browse?type=movie&page=1")
    bt = br.get("titles", [])
    check("browse movie page1 shape",
          status == 200 and len(bt) > 0 and br.get("page") == 1
          and br.get("totalResults", 0) > 0 and br.get("totalPages", 0) >= 1
          and br.get("source") in ("tmdb", "seed")
          and (br.get("nextPage") is None or isinstance(br.get("nextPage"), int)),
          f"status={status} titles={len(bt)} totalResults={br.get('totalResults')} "
          f"totalPages={br.get('totalPages')} nextPage={br.get('nextPage')} source={br.get('source')}")
    for bad in ["type=book", "sort=newest", "format=ova", "year=99"]:
        status, _, _ = demo.json(f"/api/browse?{bad}")
        check(f"browse invalid {bad} 400", status == 400, f"status={status}")
    status, _, br = demo.json("/api/browse?type=anime&format=film&page=1")
    check("browse anime film shape", status == 200 and "titles" in br
          and br.get("totalResults", -1) >= 0, f"status={status} total={br.get('totalResults')}")
    status, _, sr = demo.json("/api/search?q=the&page=1")
    check("search page1 shape", status == 200 and sr.get("count") == len(sr.get("titles", []))
          and sr.get("totalResults", 0) > 0 and sr.get("source") in ("tmdb", "seed"),
          f"status={status} count={sr.get('count')} totalResults={sr.get('totalResults')} nextPage={sr.get('nextPage')}")
    # Global browse pages run past TMDB's 500-per-query cap (deep paging);
    # seed mode just returns an empty page with the global page echoed.
    status, _, br600 = demo.json("/api/browse?type=movie&page=600")
    check("browse global page 600 shape", status == 200 and br600.get("page") == 600
          and "titles" in br600 and br600.get("nextPage") is None,
          f"status={status} page={br600.get('page')} total={br600.get('totalResults')}")
    status, _, sr2 = demo.json("/api/search?q=the&page=2")
    check("search page2 shape", status == 200 and sr2.get("page") == 2 and "titles" in sr2,
          f"status={status} count={sr2.get('count')}")

    # History save/read + watchlist + rating + list + prefs
    tid = titles[0]["id"]
    status, _, data = demo.json("/api/history", "POST",
                                {"titleId": tid, "positionSec": 321, "durationSec": 3600})
    check("history save", status == 200 and data["history"][0]["positionSec"] == 321)
    status, _, data = demo.json("/api/history")
    check("history read (resume point)", status == 200 and any(h["titleId"] == tid for h in data["history"]))
    status, _, data = demo.json("/api/watchlist", "POST", {"titleId": tid})
    check("watchlist toggle", status == 200 and tid in data["watchlist"])
    # Title snapshot: stored sanitized, kept after watchlist removal
    snap_id = "tmdb-movie-999001"
    snap = {"id": snap_id, "name": "Smoke Snapshot Film", "type": "movie", "year": 2024,
            "maturity": "PG-13", "score": 8.1, "genres": ["Drama"], "cast": ["Ada Lovelace"],
            "synopsis": "x" * 500, "kids": False, "adult": False, "popularity": 42,
            "hues": [200, 260], "posterUrl": "https://image.tmdb.org/t/p/w500/smoke.jpg",
            "backdropUrl": "https://evil.example/smoke.jpg", "source": "tmdb"}
    status, _, data = demo.json("/api/watchlist", "POST", {"titleId": snap_id, "snapshot": snap})
    stored = data.get("titleSnapshots", {}).get(snap_id, {})
    check("snapshot stored sanitized", status == 200 and snap_id in data["watchlist"]
          and stored.get("name") == "Smoke Snapshot Film"
          and stored.get("posterUrl", "").startswith("https://image.tmdb.org/")
          and "backdropUrl" not in stored and len(stored.get("synopsis", "")) <= 300,
          f"status={status}")
    status, _, data = demo.json("/api/watchlist", "POST", {"titleId": snap_id})
    check("snapshot kept after removal", status == 200 and snap_id not in data["watchlist"]
          and snap_id in data.get("titleSnapshots", {}))
    status, _, data = demo.json("/api/auth/me")
    check("session carries titleSnapshots", status == 200
          and snap_id in data.get("titleSnapshots", {}), f"status={status}")
    status, _, data = demo.json("/api/ratings", "POST", {"titleId": tid, "value": "love"})
    check("rating save", status == 200 and data["ratings"].get(tid) == "love")
    status, _, data = demo.json("/api/lists", "POST", {"name": "Smoke List", "titleId": tid})
    check("custom list create", status == 201 and data["lists"][0]["titleIds"] == [tid])
    status, _, data = demo.json("/api/preferences", "PUT", {"accent": "#7c3aed", "spatialAudio": True})
    check("preferences save", status == 200 and data["preferences"]["accent"] == "#7c3aed"
          and data["preferences"]["spatialAudio"] is True)
    demo.json("/api/preferences", "PUT", {"accent": "#e50914", "spatialAudio": False})

    # Kids account: strictly kids catalog via API
    kid = Client()
    kid_email = f"kid-{uuid.uuid4().hex[:8]}@example.com"
    status, _, data = kid.json("/api/auth/signup", "POST", auth_body(
        kid, name="Kid Tester", email=kid_email, password="KidPass123", dob="2018-06-01", agree=True))
    check("kids signup", status == 201 and data.get("user", {}).get("ageMode") == "kids", f"status={status}")
    status, _, cat = kid.json("/api/catalog")
    kt = cat.get("titles", [])
    check("kids catalog strictly kids", status == 200 and len(kt) > 0 and all(t["kids"] and not t["adult"] for t in kt),
          f"count={len(kt)} mode={cat.get('mode')}")
    status, _, cat = kid.json("/api/catalog?q=the")
    check("kids search filtered", all(t["kids"] for t in cat.get("titles", [])))
    status, _, br = kid.json("/api/browse?type=kids&page=1")
    check("kids browse strictly kids", status == 200 and len(br.get("titles", [])) > 0
          and all(t["kids"] and not t["adult"] for t in br["titles"]),
          f"status={status} titles={len(br.get('titles', []))} total={br.get('totalResults')}")
    status, _, br = kid.json("/api/browse?type=all&page=1")
    check("kids browse all still strict", status == 200
          and all(t["kids"] and not t["adult"] for t in br.get("titles", [])))
    status, _, br = kid.json("/api/browse?type=adult&page=1")
    check("kids browse adult empty", status == 200 and br.get("titles") == []
          and br.get("totalResults") == 0, f"status={status} total={br.get('totalResults')}")
    status, _, sr = kid.json("/api/search?q=the&page=1")
    check("kids search page strict", status == 200
          and all(t["kids"] and not t["adult"] for t in sr.get("titles", [])))

    # Teen account: no adult
    teen = Client()
    teen_email = f"teen-{uuid.uuid4().hex[:8]}@example.com"
    status, _, data = teen.json("/api/auth/signup", "POST", auth_body(
        teen, name="Teen Tester", email=teen_email, password="TeenPass123", dob="2011-06-01", agree=True))
    check("teen signup", status == 201 and data.get("user", {}).get("ageMode") == "teen", f"status={status}")
    status, _, cat = teen.json("/api/catalog")
    check("teen catalog has no adult", status == 200 and not any(t["adult"] for t in cat.get("titles", [])),
          f"count={len(cat.get('titles', []))}")
    status, _, br = teen.json("/api/browse?type=adult&page=1")
    check("teen browse adult empty", status == 200 and br.get("titles") == []
          and br.get("totalResults") == 0, f"status={status}")

    # Age change requires password
    status, _, data = teen.json("/api/account", "POST",
                                {"action": "changeAge", "dob": "2000-01-01", "password": "wrong-password"})
    check("age change blocked w/o password", status == 403, f"status={status}")
    status, _, data = teen.json("/api/account", "POST",
                                {"action": "changeAge", "dob": "2000-01-01", "password": "TeenPass123"})
    check("age change with password", status == 200 and data.get("user", {}).get("ageMode") == "adult")

    # Wrong-password counting + lockout (fresh account)
    lock = Client()
    lock_email = f"lock-{uuid.uuid4().hex[:8]}@example.com"
    lock.json("/api/auth/signup", "POST", auth_body(
        lock, name="Lock Tester", email=lock_email, password="LockPass123", dob="1995-01-01", agree=True))
    lock.json("/api/auth/logout", "POST")
    statuses = []
    for _ in range(5):
        s, _, d = lock.json("/api/auth/login", "POST",
                            auth_body(lock, email=lock_email, password="WrongPass999"))
        statuses.append(s)
    check("failed logins counted then locked", statuses[:4] == [401] * 4 and statuses[4] == 423, str(statuses))
    s, _, d = lock.json("/api/auth/login", "POST",
                        auth_body(lock, email=lock_email, password="LockPass123"))
    check("correct password still locked out", s == 423 and "locked" in d.get("error", "").lower(), f"status={s}")

    # Captcha failure + honeypot
    bot = Client()
    s, _, _ = bot.json("/api/auth/login", "POST",
                       {"email": "demo@aintflix.app", "password": "Demo1234!",
                        "captchaToken": "bad", "captchaAnswer": "1", "website": "",
                        "formStartedAt": int(time.time() * 1000) - 5000})
    check("bad captcha rejected", s == 400, f"status={s}")
    body = auth_body(bot, email="demo@aintflix.app", password="Demo1234!")
    body["website"] = "http://spam.example"
    s, _, _ = bot.json("/api/auth/login", "POST", body)
    check("honeypot rejected", s == 400, f"status={s}")

    # Email verification surface (no provider locally -> auto-verify path above)
    check("health email field", health.get("email") in ("resend", "not-configured"), str(health.get("email")))
    s, _, d = anon.json("/api/auth/verify", "POST", {"token": "invalid-token"})
    check("verify invalid token rejected", s == 400, f"status={s}")
    s, _, d = anon.json("/api/auth/resend-verification", "POST", {"email": "nobody@example.com"})
    check("resend generic (no enumeration)", s == 200 and "If that email" in d.get("message", ""), f"status={s}")
    s, _, _ = anon.req("/verify?token=invalid-token")
    check("verify page 200", s == 200, f"status={s}")

    # Person biography API guards
    s, _, _ = anon.json("/api/person?id=17419")
    check("person requires auth", s == 401, f"status={s}")
    s, _, _ = demo.json("/api/person?id=not-a-number")
    check("person invalid id rejected", s == 400, f"status={s}")
    s, _, d = demo.json(f"/api/title?id={tid}&season=1")
    check("title detail has castDetailed", s == 200 and isinstance(d.get("detail", {}).get("castDetailed"), list),
          f"status={s}")

    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
