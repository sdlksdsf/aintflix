// Unit tests: browse/search param validation, genre mapping, TMDB request
// planning (sort/age/anime/adult rules), seed paging, snapshot sanitizing.
// Run: node scripts/test_browse.mjs
import assert from "node:assert";
import {
  BrowseParamError, browsePlan, browseSeed, bucketRequest, bucketSpecs,
  bucketTotals, bucketYears, canonicalGenre, clampPage, genreIdFor,
  hasBucketAfter, locateBucketPage, parseBrowseParams, parseSearchParams,
  searchPlan, searchSeed,
} from "../src/lib/browse.ts";
import { mergeTitleSnapshots, sanitizeTitleSnapshot } from "../src/lib/types.ts";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };
const sp = (s) => new URLSearchParams(s);
const plan = (s, mode = "adult") => browsePlan(parseBrowseParams(sp(s)), mode);
const paths = (s, mode) => plan(s, mode).map((r) => r.path);

ok("parse defaults + canonicalization", () => {
  const p = parseBrowseParams(sp(""));
  assert.deepEqual(p, {
    type: "all", genre: null, sort: "popularity", page: 1,
    year: null, query: "", format: "tv",
  });
  assert.equal(parseBrowseParams(sp("genre=All")).genre, null);
  assert.equal(parseBrowseParams(sp("genre=action")).genre, "Action");
  assert.equal(parseBrowseParams(sp("genre=SciFi")).genre, "Sci-Fi");
  assert.equal(parseBrowseParams(sp("type=MOVIE&sort=AZ&format=FILM")).type, "movie");
  assert.equal(parseBrowseParams(sp("year=1999")).year, 1999);
  assert.equal(canonicalGenre("Shonen"), "Shonen"); // seed-only genre passes through
});

ok("invalid type/sort/format/year rejected (400 upstream)", () => {
  for (const q of ["type=book", "sort=newest", "format=ova", "year=99", "year=abcd", "year=1800", "year=2200"]) {
    assert.throws(() => parseBrowseParams(sp(q)), BrowseParamError, q);
  }
});

ok("page clamped: browse global 1..25000, search 1..500", () => {
  assert.equal(clampPage("0"), 1);
  assert.equal(clampPage("-3"), 1);
  assert.equal(clampPage("abc"), 1);
  assert.equal(clampPage("7"), 7);
  assert.equal(clampPage("9999"), 9999);
  assert.equal(clampPage("99999"), 25000);
  assert.equal(parseBrowseParams(sp("page=600")).page, 600); // past TMDB cap: deep paging
  assert.equal(parseBrowseParams(sp("page=99999")).page, 25000);
  assert.deepEqual(parseSearchParams(sp("q= dune &page=999")), { q: "dune", page: 500 });
});

ok("genre id mapping per kind, TV gaps are unmappable", () => {
  assert.equal(genreIdFor("Action", "movie"), 28);
  assert.equal(genreIdFor("Action", "tv"), 10759);
  assert.equal(genreIdFor("Sci-Fi", "movie"), 878);
  assert.equal(genreIdFor("Sci-Fi", "tv"), 10765);
  assert.equal(genreIdFor("Fantasy", "tv"), 10765);
  assert.equal(genreIdFor("War", "tv"), 10768);
  assert.equal(genreIdFor("Western", "tv"), 37);
  assert.equal(genreIdFor("Kids", "movie"), 10751);
  assert.equal(genreIdFor("Kids", "tv"), 10762);
  for (const g of ["Horror", "Thriller", "Music", "Romance", "History"]) {
    assert.equal(genreIdFor(g, "tv"), undefined, g);
    assert.ok(genreIdFor(g, "movie"), g);
  }
});

ok("discover paths: genre + sort mappings + vote floors + year", () => {
  const [movie] = paths("type=movie&genre=Horror&sort=rating&year=2017&page=3");
  assert.match(movie, /^\/discover\/movie\?/);
  assert.match(movie, /sort_by=vote_average\.desc/);
  assert.match(movie, /with_genres=27/);
  assert.match(movie, /vote_count\.gte=50/);
  assert.match(movie, /primary_release_year=2017/);
  assert.match(movie, /page=3/);
  const [series] = paths("type=series&sort=year&year=2008");
  assert.match(series, /sort_by=first_air_date\.desc/);
  assert.match(series, /vote_count\.gte=10/);
  assert.match(series, /first_air_date_year=2008/);
  assert.match(paths("type=movie&sort=az")[0], /sort_by=original_title\.asc/);
  assert.match(paths("type=series&sort=az")[0], /sort_by=name\.asc/);
  assert.match(paths("type=movie")[0], /sort_by=popularity\.desc/);
});

ok("unmappable TV genre: series empty, all falls back to movie half", () => {
  assert.deepEqual(plan("type=series&genre=Horror"), []);
  assert.deepEqual(plan("type=series&genre=Romance"), []);
  const all = plan("type=all&genre=Romance");
  assert.equal(all.length, 1);
  assert.equal(all[0].kind, "movie");
  assert.match(all[0].path, /with_genres=10749/);
  assert.equal(plan("type=all&genre=Comedy").length, 2); // merged movie+tv
  assert.equal(plan("type=kids").length, 2);
});

ok("anime: ja + Animation, genre ANDed, format picks kind", () => {
  const [tv] = plan("type=anime");
  assert.equal(tv.kind, "tv");
  assert.match(tv.path, /with_genres=16(&|$)/);
  assert.match(tv.path, /with_original_language=ja/);
  const [film] = plan("type=anime&format=film&genre=Action");
  assert.equal(film.kind, "movie");
  assert.match(film.path, /with_genres=16,28/);
  assert.deepEqual(plan("type=anime&genre=Horror"), []); // no TV horror
  assert.equal(plan("type=anime&format=film&genre=Horror").length, 1);
});

ok("kids constraints: family/kids genres, without_genres, no adult", () => {
  const [movie, tv] = paths("type=kids");
  assert.match(movie, /with_genres=10751/);
  assert.match(movie, /without_genres=27,53,80/);
  assert.match(movie, /include_adult=false/);
  assert.match(tv, /with_genres=10762\|10751/);
  assert.match(tv, /without_genres=80/);
  // Kids-mode viewer browsing plain movies/series gets the same guardrails.
  assert.match(paths("type=movie", "kids")[0], /without_genres=27,53,80/);
  assert.match(paths("type=series", "kids")[0], /with_genres=10762\|10751/);
  // Genre inside kids section anchors on Family.
  assert.match(paths("type=kids&genre=Comedy")[1], /with_genres=35,10751/);
  assert.match(paths("type=kids&genre=Comedy")[0], /with_genres=10751,35/);
  // Kids anime TV: Animation AND Kids.
  assert.match(paths("type=anime", "kids")[0], /with_genres=16,10762/);
});

ok("adult section: cert>=R movies only, blocked for teen/kids", () => {
  assert.deepEqual(plan("type=adult", "teen"), []);
  assert.deepEqual(plan("type=adult", "kids"), []);
  assert.deepEqual(plan("type=adult&query=x", "teen"), []);
  const adult = plan("type=adult", "adult");
  assert.equal(adult.length, 1);
  assert.equal(adult[0].kind, "movie");
  assert.match(adult[0].path, /certification_country=US/);
  assert.match(adult[0].path, /certification\.gte=R/);
  assert.match(adult[0].path, /include_adult=true/);
  // include_adult by mode for general browse.
  assert.match(paths("type=movie", "teen")[0], /include_adult=false/);
  assert.match(paths("type=movie", "adult")[0], /include_adult=true/);
  assert.match(paths("type=kids", "adult")[0], /include_adult=false/);
});

ok("query uses search endpoints, year per kind, genre/sort ignored", () => {
  const [multi] = plan("type=all&query=dune&genre=Action&sort=rating&year=2021");
  assert.equal(multi.kind, "multi");
  assert.match(multi.path, /^\/search\/multi\?query=dune/);
  assert.doesNotMatch(multi.path, /with_genres|sort_by|year=/);
  const [movie] = paths("type=movie&query=dune&year=2021");
  assert.match(movie, /^\/search\/movie\?query=dune&year=2021/);
  const [tv] = paths("type=series&query=dark&year=2017");
  assert.match(tv, /first_air_date_year=2017/);
  assert.equal(plan("type=kids&query=bluey").length, 2);
  assert.match(searchPlan("dune", 2, "teen").path, /include_adult=false.*page=2/);
  assert.match(searchPlan("dune", 1, "adult").path, /include_adult=true/);
});


/* ---- year-partitioned deep paging ---- */
ok("bucket years: current year down to 1950 + pre-1950, kinds interleaved", () => {
  const years = bucketYears(new Date(2026, 5, 15));
  assert.equal(years[0], 2026); // never next year: no unreleased bucket on top
  assert.equal(years[years.length - 2], 1950);
  assert.equal(years[years.length - 1], null);
  assert.equal(years.length, 2026 - 1950 + 2);
  const movie = bucketSpecs(parseBrowseParams(sp("type=movie")), new Date(2026, 5, 15));
  assert.equal(movie.length, years.length);
  assert.ok(movie.every((b) => b.kind === "movie"));
  const all = bucketSpecs(parseBrowseParams(sp("type=all")), new Date(2026, 5, 15));
  assert.equal(all.length, years.length * 2);
  assert.deepEqual(all.slice(0, 4).map((b) => `${b.kind}:${b.year}`),
    ["movie:2026", "tv:2026", "movie:2025", "tv:2025"]);
  assert.equal(bucketSpecs(parseBrowseParams(sp("type=anime&format=film")))[0].kind, "movie");
});

ok("bucket request: year filter per kind, pre-1950 date cap, genre kept", () => {
  const now = new Date(2026, 5, 15);
  const params = parseBrowseParams(sp("type=movie&genre=Action&sort=rating"));
  const req = bucketRequest(params, "adult", { kind: "movie", year: 1999 }, 7, now);
  assert.match(req.path, /primary_release_year=1999/);
  assert.match(req.path, /primary_release_date\.lte=2026-06-15/);
  assert.match(req.path, /with_genres=28/);
  assert.match(req.path, /page=7/);
  const tv = bucketRequest(parseBrowseParams(sp("type=series")), "adult", { kind: "tv", year: 2008 }, 1, now);
  assert.match(tv.path, /first_air_date_year=2008/);
  assert.match(tv.path, /first_air_date\.lte=2026-06-15/);
  const oldMovie = bucketRequest(params, "adult", { kind: "movie", year: null }, 1, now);
  assert.match(oldMovie.path, /primary_release_date\.lte=1949-12-31/);
  assert.doesNotMatch(oldMovie.path, /primary_release_year|2026-06-15/);
  const oldTv = bucketRequest(parseBrowseParams(sp("type=series")), "adult", { kind: "tv", year: null }, 1, now);
  assert.match(oldTv.path, /first_air_date\.lte=1949-12-31/);
  // Unmappable genre / adult-for-teen buckets drop out.
  assert.equal(bucketRequest(parseBrowseParams(sp("type=series&genre=Horror")), "adult", { kind: "tv", year: 2020 }, 1), null);
  assert.equal(bucketRequest(parseBrowseParams(sp("type=adult")), "teen", { kind: "movie", year: 2020 }, 1), null);
  // Kids guardrails survive into buckets.
  const kids = bucketRequest(parseBrowseParams(sp("type=kids")), "adult", { kind: "tv", year: 2024 }, 1, now);
  assert.match(kids.path, /with_genres=10762\|10751/);
  assert.match(kids.path, /first_air_date_year=2024/);
  assert.match(kids.path, /first_air_date\.lte=2026-06-15/);
});

ok("release ceiling: browse capped at today, explicit future year + search exempt", () => {
  const now = new Date(2026, 5, 15);
  const at = (s, mode = "adult") => browsePlan(parseBrowseParams(sp(s)), mode, 1, now).map((r) => r.path);
  // Single-query browse, every type: movie/TV ceiling param per kind.
  assert.match(at("type=movie")[0], /primary_release_date\.lte=2026-06-15/);
  assert.match(at("type=series")[0], /first_air_date\.lte=2026-06-15/);
  assert.match(at("type=adult")[0], /primary_release_date\.lte=2026-06-15/);
  assert.match(at("type=anime")[0], /first_air_date\.lte=2026-06-15/);
  assert.match(at("type=anime&format=film")[0], /primary_release_date\.lte=2026-06-15/);
  for (const p of at("type=kids")) assert.match(p, /_date\.lte=2026-06-15/);
  for (const p of at("type=all")) assert.match(p, /_date\.lte=2026-06-15/);
  // Explicit current/past year keeps the ceiling (current year = released only).
  assert.match(at("type=movie&year=2026")[0], /primary_release_year=2026.*primary_release_date\.lte=2026-06-15|primary_release_date\.lte=2026-06-15.*primary_release_year=2026/);
  assert.match(at("type=series&year=2020")[0], /first_air_date\.lte=2026-06-15/);
  // Explicit future year = user asked for upcoming: no ceiling.
  const future = at("type=movie&year=2027")[0];
  assert.match(future, /primary_release_year=2027/);
  assert.doesNotMatch(future, /\.lte=/);
  assert.doesNotMatch(at("type=series&year=2028")[0], /\.lte=/);
  // Search keeps upcoming titles findable by name: no ceiling anywhere.
  assert.doesNotMatch(at("type=movie&query=avengers")[0], /\.lte=/);
  assert.doesNotMatch(searchPlan("avengers", 1, "adult").path, /\.lte=/);
  // Current-year deep bucket is capped too (unreleased later this year excluded).
  const bucket = bucketRequest(parseBrowseParams(sp("type=movie")), "adult", { kind: "movie", year: 2026 }, 1, now);
  assert.match(bucket.path, /primary_release_year=2026/);
  assert.match(bucket.path, /primary_release_date\.lte=2026-06-15/);
});

ok("bucket totals + global page mapping incl. boundaries/empty buckets", () => {
  const buckets = [
    { kind: "movie", year: 2026, pages: 3, total: 55 },
    { kind: "movie", year: 2025, pages: 0, total: 0 },
    { kind: "movie", year: 2024, pages: 500, total: 10001 },
    { kind: "movie", year: null, pages: 2, total: 21 },
  ];
  assert.deepEqual(bucketTotals(buckets), { totalPages: 505, totalResults: 10077 });
  const at = (g) => locateBucketPage(buckets, g);
  assert.deepEqual([at(1).bucket.year, at(1).pageInBucket, at(1).bucketStartPage], [2026, 1, 1]);
  assert.deepEqual([at(3).bucket.year, at(3).pageInBucket], [2026, 3]); // last of bucket
  assert.deepEqual([at(4).bucket.year, at(4).pageInBucket, at(4).bucketStartPage], [2024, 1, 4]); // empty 2025 skipped
  assert.deepEqual([at(503).bucket.year, at(503).pageInBucket], [2024, 500]); // TMDB cap edge
  assert.deepEqual([at(504).bucket.year, at(504).pageInBucket, at(504).bucketStartPage], [null, 1, 504]);
  assert.deepEqual([at(505).bucket.year, at(505).pageInBucket], [null, 2]);
  assert.equal(at(506), null); // past the end
  assert.equal(at(0), null);
  assert.equal(hasBucketAfter(buckets, 0), true);
  assert.equal(hasBucketAfter(buckets, 2), true);
  assert.equal(hasBucketAfter(buckets, 3), false);
  // Pages reported above the TMDB cap are clamped in totals + mapping.
  const over = [{ kind: "tv", year: 2020, pages: 900, total: 18000 }];
  assert.equal(bucketTotals(over).totalPages, 500);
  assert.equal(locateBucketPage(over, 500).pageInBucket, 500);
  assert.equal(locateBucketPage(over, 501), null);
});

/* ---- seed paging ---- */
const T = (id, over = {}) => ({
  id, name: id, type: "movie", year: 2020, maturity: "PG", score: 7,
  genres: ["Drama"], cast: [], synopsis: "", kids: false, adult: false,
  popularity: 50, hues: [0, 0], source: "seed", ...over,
});
const catalog = [
  ...Array.from({ length: 45 }, (_, i) => T(`m${i}`, { popularity: i, year: 2000 + i })),
  T("kid1", { kids: true, genres: ["Family"], popularity: 99 }),
  T("adult1", { adult: true, maturity: "R", popularity: 98 }),
  T("anime1", { type: "anime", seasons: 1, genres: ["Action", "Shonen"], popularity: 97 }),
  T("series1", { type: "series", seasons: 2, genres: ["Comedy"], cast: ["Ada Lovelace"], popularity: 96 }),
];
const seed = (s, mode = "adult", cap = "all") =>
  browseSeed(catalog, parseBrowseParams(sp(s)), mode, cap);

ok("seed browse: type/genre/year/query filters + totals", () => {
  assert.equal(seed("type=movie").totalResults, 47); // 45 + kid1 + adult1
  assert.equal(seed("type=kids").totalResults, 1);
  assert.equal(seed("type=adult").totalResults, 1);
  assert.equal(seed("type=anime&genre=Shonen").totalResults, 1);
  assert.equal(seed("type=anime&format=film").totalResults, 0); // seed anime episodic
  assert.equal(seed("type=movie&year=2001").totalResults, 1);
  assert.equal(seed("query=lovelace").totalResults, 1); // cast match
  assert.equal(seed("type=all").source, "seed");
});

ok("seed browse: age rules (kids strict, adult blocked for teen/cap)", () => {
  const kidsAll = seed("type=all", "kids");
  assert.ok(kidsAll.titles.every((t) => t.kids));
  assert.equal(seed("type=adult", "teen").totalResults, 0);
  assert.equal(seed("type=adult", "adult", "teen").totalResults, 0);
  assert.ok(!seed("type=all", "teen").titles.some((t) => t.adult));
});

ok("seed browse: paging 40/page + sorts", () => {
  const p1 = seed("type=movie&page=1");
  assert.equal(p1.titles.length, 40);
  assert.equal(p1.totalPages, 2);
  assert.equal(p1.nextPage, 2);
  const p2 = seed("type=movie&page=2");
  assert.equal(p2.titles.length, 7);
  assert.equal(p2.nextPage, null);
  assert.equal(seed("type=movie&sort=year").titles[0].year, 2044);
  assert.equal(seed("type=movie&sort=az").titles[0].name, "adult1");
  const s = searchSeed(catalog, "m1", 1, "adult", "all");
  assert.ok(s.totalResults >= 10 && s.titles.length <= 40);
  assert.equal(searchSeed(catalog, "x", 1, "adult", "all").totalResults, 0);
});

/* ---- snapshot sanitizing ---- */
ok("snapshot: id must match, artwork host-locked, fields capped", () => {
  const good = sanitizeTitleSnapshot({
    id: "tmdb-movie-1", name: "Dune", type: "movie", year: 2021, score: 99,
    genres: ["Sci-Fi", "Sci-Fi", 42], cast: ["Timothée Chalamet"],
    synopsis: "x".repeat(500), kids: false, adult: false, popularity: 250,
    hues: [10, 400], posterUrl: "https://image.tmdb.org/t/p/w500/a.jpg",
    backdropUrl: "https://evil.example/a.jpg", trailerKey: "abcDEF123_-",
    source: "tmdb",
  }, "tmdb-movie-1");
  assert.equal(good.name, "Dune");
  assert.equal(good.score, 10);
  assert.deepEqual(good.genres, ["Sci-Fi"]);
  assert.equal(good.synopsis.length, 300);
  assert.equal(good.popularity, 100);
  assert.deepEqual(good.hues, [10, 360]);
  assert.equal(good.posterUrl, "https://image.tmdb.org/t/p/w500/a.jpg");
  assert.equal(good.backdropUrl, undefined); // non-TMDB host dropped
  assert.equal(sanitizeTitleSnapshot({ id: "other", name: "X", type: "movie" }, "tmdb-movie-1"), null);
  assert.equal(sanitizeTitleSnapshot({ id: "a", name: "", type: "movie" }, "a"), null);
  assert.equal(sanitizeTitleSnapshot({ id: "a", name: "X", type: "book" }, "a"), null);
  assert.equal(sanitizeTitleSnapshot(null, "a"), null);
  assert.equal(sanitizeTitleSnapshot("nope", "a"), null);
});

ok("snapshot merge: cap evicts oldest, re-add refreshes", () => {
  let snaps = {};
  for (let i = 0; i < 5; i++) {
    snaps = mergeTitleSnapshots(snaps, sanitizeTitleSnapshot(
      { id: `t${i}`, name: `T${i}`, type: "movie" }, `t${i}`), 3);
  }
  assert.deepEqual(Object.keys(snaps), ["t2", "t3", "t4"]);
  snaps = mergeTitleSnapshots(snaps, sanitizeTitleSnapshot(
    { id: "t2", name: "T2 again", type: "movie" }, "t2"), 3);
  assert.deepEqual(Object.keys(snaps), ["t3", "t4", "t2"]);
  assert.deepEqual(Object.keys(mergeTitleSnapshots(snaps, null, 3)), ["t3", "t4", "t2"]); // null = unchanged
});

console.log(`\n${n}/${n} browse tests passed`);
