// Pure browse/search logic: parameter parsing/validation, genre -> TMDB id
// mapping, discover/search request planning (incl. age rules), seed-catalog
// paging, and merged-result ordering. Dependency-free (type-only imports)
// so it can be unit-tested offline: node scripts/test_browse.mjs
//
// Contract:
//   GET /api/browse?type=movie|series|anime|kids|adult|all
//     &genre=<name|All>&sort=popularity|rating|year|az&page=N
//     &year=YYYY&query=&format=film|tv   (format: anime only, default tv)
//   GET /api/search?q=&page=N
//   -> { titles, page, nextPage, totalPages, totalResults, source }
// Invalid type/sort/format/year -> BrowseParamError (route maps to 400).
// Browse page is a GLOBAL page across year buckets (see below), clamped
// 1..25000. Search stays clamped 1..500 (TMDB never serves beyond 500
// for a single query).
import type { AgeMode, Preferences, Title } from "./types";

export type BrowseType = "movie" | "series" | "anime" | "kids" | "adult" | "all";
export type BrowseSort = "popularity" | "rating" | "year" | "az";
export type AnimeFormat = "film" | "tv";
export type TmdbKind = "movie" | "tv";

export interface BrowseParams {
  type: BrowseType;
  /** Canonical genre name, or null for All / no genre filter. */
  genre: string | null;
  sort: BrowseSort;
  page: number; // global page 1..25000 (search: 1..500)
  year: number | null;
  query: string; // "" = discover browse; non-empty = TMDB search endpoints
  format: AnimeFormat;
}

export interface BrowseResult {
  titles: Title[];
  page: number;
  nextPage: number | null;
  totalPages: number; // summed bucket pages (search: capped at 500)
  totalResults: number;
  source: "tmdb" | "seed";
}

export class BrowseParamError extends Error {}

export const BROWSE_TYPES: BrowseType[] = ["movie", "series", "anime", "kids", "adult", "all"];
export const BROWSE_SORTS: BrowseSort[] = ["popularity", "rating", "year", "az"];
/** Global browse page sanity cap (year buckets summed). */
export const MAX_PAGE = 25000;
/** TMDB per-query page cap. */
export const TMDB_MAX_PAGE = 500;
export const SEED_PAGE_SIZE = 40;

export function clampPage(raw: string | number | null | undefined): number {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_PAGE, Math.floor(n));
}

/* ---------------- Genre mapping ---------------- */

// TMDB movie genre ids.
export const MOVIE_GENRE_IDS: Record<string, number> = {
  Action: 28, Adventure: 12, Animation: 16, Comedy: 35, Crime: 80,
  Documentary: 99, Drama: 18, Family: 10751, Fantasy: 14, History: 36,
  Horror: 27, Music: 10402, Mystery: 9648, Romance: 10749, "Sci-Fi": 878,
  Thriller: 53, War: 10752, Western: 37,
  Kids: 10751, // no movie "Kids" genre; Family is the movie equivalent
};

// TMDB TV genre list is fixed and smaller: Action/Adventure share 10759,
// Sci-Fi/Fantasy share 10765, War is War & Politics (10768). Horror,
// Thriller, Music, Romance and History do not exist as TV genres, so they
// are deliberately absent here (= unmappable for TV, see browsePlan).
export const TV_GENRE_IDS: Record<string, number> = {
  Action: 10759, Adventure: 10759, Animation: 16, Comedy: 35, Crime: 80,
  Documentary: 99, Drama: 18, Family: 10751, Fantasy: 10765, Kids: 10762,
  Mystery: 9648, "Sci-Fi": 10765, War: 10768, Western: 37,
};

const KNOWN_GENRES = [...new Set([...Object.keys(MOVIE_GENRE_IDS), ...Object.keys(TV_GENRE_IDS)])];
const GENRE_ALIASES: Record<string, string> = {
  scifi: "Sci-Fi", "sci fi": "Sci-Fi", "science fiction": "Sci-Fi",
};

/** Canonical genre name, null for All/empty; unknown names pass through
 *  (seed catalog may have them, e.g. Shonen; TMDB plan treats as unmappable). */
export function canonicalGenre(raw: string | null | undefined): string | null {
  const g = (raw ?? "").trim().slice(0, 40);
  if (!g || g.toLowerCase() === "all") return null;
  const alias = GENRE_ALIASES[g.toLowerCase()];
  if (alias) return alias;
  return KNOWN_GENRES.find((k) => k.toLowerCase() === g.toLowerCase()) ?? g;
}

/** TMDB genre id for a kind, or undefined when TMDB has no such genre there. */
export function genreIdFor(genre: string, kind: TmdbKind): number | undefined {
  return (kind === "movie" ? MOVIE_GENRE_IDS : TV_GENRE_IDS)[genre];
}

/* ---------------- Parameter parsing ---------------- */

export function parseBrowseParams(sp: URLSearchParams): BrowseParams {
  const typeRaw = (sp.get("type") ?? "").trim().toLowerCase();
  const type = (typeRaw === "" ? "all" : typeRaw) as BrowseType;
  if (!BROWSE_TYPES.includes(type)) {
    throw new BrowseParamError(`Invalid type "${typeRaw}". Use one of: ${BROWSE_TYPES.join(", ")}.`);
  }
  const sortRaw = (sp.get("sort") ?? "").trim().toLowerCase();
  const sort = (sortRaw === "" ? "popularity" : sortRaw) as BrowseSort;
  if (!BROWSE_SORTS.includes(sort)) {
    throw new BrowseParamError(`Invalid sort "${sortRaw}". Use one of: ${BROWSE_SORTS.join(", ")}.`);
  }
  const formatRaw = (sp.get("format") ?? "").trim().toLowerCase();
  const format = (formatRaw === "" ? "tv" : formatRaw) as AnimeFormat;
  if (format !== "film" && format !== "tv") {
    throw new BrowseParamError(`Invalid format "${formatRaw}". Use film or tv.`);
  }
  const yearRaw = (sp.get("year") ?? "").trim();
  let year: number | null = null;
  if (yearRaw !== "" && yearRaw.toLowerCase() !== "all") {
    if (!/^\d{4}$/.test(yearRaw)) throw new BrowseParamError(`Invalid year "${yearRaw}". Use YYYY.`);
    year = Number(yearRaw);
    if (year < 1870 || year > 2100) throw new BrowseParamError(`Invalid year "${yearRaw}".`);
  }
  return {
    type,
    genre: canonicalGenre(sp.get("genre")),
    sort,
    page: clampPage(sp.get("page")),
    year,
    query: (sp.get("query") ?? "").trim().slice(0, 100),
    format,
  };
}

export function parseSearchParams(sp: URLSearchParams): { q: string; page: number } {
  return {
    q: (sp.get("q") ?? "").trim().slice(0, 100),
    page: Math.min(TMDB_MAX_PAGE, clampPage(sp.get("page"))),
  };
}

/* ---------------- Age rules (mirror catalog.ageFilter) ---------------- */

export function passesAge(
  t: Title,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): boolean {
  const ok = (rule: "kids" | "teen" | "all") =>
    rule === "kids" ? t.kids : rule === "teen" ? !t.adult : true;
  return ok(mode === "adult" ? "all" : mode) && ok(maturityCap);
}

/** Kids constraints apply to kids-mode viewers and to the kids section. */
export const kidsConstrained = (params: BrowseParams, mode: AgeMode): boolean =>
  mode === "kids" || params.type === "kids";

/* ---------------- TMDB request planning ---------------- */

export interface BrowseRequest {
  path: string;
  /** "multi" = /search/multi (kind decided per result via media_type). */
  kind: TmdbKind | "multi";
}

/** Which TMDB kinds a browse type draws from. Adult is movies-only: TMDB
 *  discover has no TV adult/certification filter, so mature TV cannot be
 *  queried honestly (see README). */
export function kindsFor(params: BrowseParams): TmdbKind[] {
  switch (params.type) {
    case "movie": return ["movie"];
    case "series": return ["tv"];
    case "anime": return [params.format === "film" ? "movie" : "tv"];
    case "adult": return ["movie"];
    case "kids":
    case "all": return ["movie", "tv"];
  }
}

function sortByFor(sort: BrowseSort, kind: TmdbKind): string {
  switch (sort) {
    case "rating": return "vote_average.desc";
    case "year": return kind === "movie" ? "primary_release_date.desc" : "first_air_date.desc";
    case "az": return kind === "movie" ? "original_title.asc" : "name.asc";
    default: return "popularity.desc";
  }
}

const qs = (parts: [string, string | number | undefined][]): string =>
  parts.filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${v}`).join("&");

/** Discover path for one kind, or null when the genre is unmappable there
 *  (e.g. Horror on TV). Callers drop nulls; if every kind drops, the
 *  result is a legitimate empty page (totalResults 0), not an error. */
const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function discoverPath(
  kind: TmdbKind, params: BrowseParams, mode: AgeMode, page: number,
  bucketYear?: number | null, now: Date = new Date(),
): string | null {
  // bucketYear undefined = use params.year; number = that year bucket;
  // null = pre-1950 bucket (date lte 1949-12-31).
  const year = bucketYear === undefined ? params.year : bucketYear;
  const kids = kidsConstrained(params, mode);
  const anime = params.type === "anime";
  const genreId = params.genre ? genreIdFor(params.genre, kind) : undefined;
  if (params.genre && genreId === undefined) return null;

  let withGenres: string | undefined;
  if (kids && kind === "movie") {
    const ids = [10751]; // Family
    if (anime) ids.push(16);
    if (genreId && !ids.includes(genreId)) ids.push(genreId);
    withGenres = ids.join(",");
  } else if (kids && kind === "tv") {
    if (anime) {
      const ids = [16, 10762]; // Animation AND Kids
      if (genreId && !ids.includes(genreId)) ids.push(genreId);
      withGenres = ids.join(",");
    } else if (genreId === 10762 || genreId === 10751) {
      withGenres = String(genreId);
    } else if (genreId) {
      // (Kids OR Family) AND genre can't be expressed in one with_genres
      // value (comma=AND, pipe=OR, mixing is undocumented), so anchor on
      // Family, which kids shows overwhelmingly also carry.
      withGenres = `${genreId},10751`;
    } else {
      withGenres = "10762|10751"; // Kids OR Family
    }
  } else if (anime) {
    withGenres = genreId && genreId !== 16 ? `16,${genreId}` : "16";
  } else if (genreId) {
    withGenres = String(genreId);
  }

  const adultSection = params.type === "adult";
  // Browse shows released titles only: cap discover at today so unreleased
  // titles (however popular) never top the grid. An explicit future year=
  // is the user asking for upcoming titles, so it skips the ceiling.
  // Search endpoints are untouched — upcoming titles stay findable by name.
  const explicitFutureYear =
    bucketYear === undefined && params.year !== null && params.year > now.getFullYear();
  const dateCeiling = bucketYear === null
    ? "1949-12-31"
    : explicitFutureYear ? undefined : isoDate(now);
  return `/discover/${kind}?${qs([
    ["sort_by", sortByFor(params.sort, kind)],
    ["with_genres", withGenres],
    // Kids: never horror/thriller/crime movies, never crime TV.
    ["without_genres", kids ? (kind === "movie" ? "27,53,80" : "80") : undefined],
    ["with_original_language", anime ? "ja" : undefined],
    // Adult section = US certification R and above (incl. NC-17).
    ["certification_country", adultSection ? "US" : undefined],
    ["certification.gte", adultSection ? "R" : undefined],
    ["primary_release_year", kind === "movie" && year ? year : undefined],
    ["first_air_date_year", kind === "tv" && year ? year : undefined],
    ["primary_release_date.lte", kind === "movie" ? dateCeiling : undefined],
    ["first_air_date.lte", kind === "tv" ? dateCeiling : undefined],
    // Vote floors keep rating/year sorts from surfacing junk/unreleased rows.
    ["vote_count.gte", params.sort === "rating" ? 50 : params.sort === "year" ? 10 : undefined],
    ["include_adult", !kids && mode === "adult" ? "true" : "false"],
    ["page", page],
  ])}`;
}

function searchPath(
  kind: TmdbKind | "multi", params: BrowseParams, mode: AgeMode, page: number,
): string {
  const kids = kidsConstrained(params, mode);
  return `/search/${kind}?${qs([
    ["query", encodeURIComponent(params.query)],
    // TMDB search has no genre/sort filters; year exists per kind only.
    ["year", kind === "movie" && params.year ? params.year : undefined],
    ["first_air_date_year", kind === "tv" && params.year ? params.year : undefined],
    ["include_adult", !kids && mode === "adult" ? "true" : "false"],
    ["page", page],
  ])}`;
}

/**
 * Single-query request plan (explicit year/query, deep-paging fallback).
 * kids/all merge movie+TV. Empty plan = legitimately empty result:
 * adult section for a non-adult viewer, or a genre TMDB doesn't have for
 * the requested kind (e.g. series + Horror). For type=all + a TV-unmappable
 * genre (Romance/Horror/...) only the movie half is planned.
 */
export function browsePlan(
  params: BrowseParams, mode: AgeMode, page: number = params.page,
  now: Date = new Date(),
): BrowseRequest[] {
  if (params.type === "adult" && mode !== "adult") return [];
  if (params.query) {
    if (params.type === "all") {
      return [{ path: searchPath("multi", params, mode, page), kind: "multi" }];
    }
    return kindsFor(params).map((kind) => ({ path: searchPath(kind, params, mode, page), kind }));
  }
  const plan: BrowseRequest[] = [];
  for (const kind of kindsFor(params)) {
    const path = discoverPath(kind, params, mode, page, undefined, now);
    if (path) plan.push({ path, kind });
  }
  return plan;
}

/** /search/multi plan for GET /api/search (one request per page). */
export function searchPlan(q: string, page: number, mode: AgeMode): BrowseRequest {
  const params: BrowseParams = {
    type: "all", genre: null, sort: "popularity", page, year: null, query: q, format: "tv",
  };
  return { path: searchPath("multi", params, mode, page), kind: "multi" };
}


/* ---------------- Year-partitioned deep paging ----------------
 * TMDB discover caps a single query at page 500 / ~10k results, so one
 * query can never page the whole catalog. Partitioning by release /
 * first-air year (current year down to 1950, plus a pre-1950 bucket;
 * discover queries are capped at today, so unreleased titles in the
 * current-year bucket never surface)
 * makes each bucket its own query: totalResults/totalPages are the sums
 * of TMDB's own per-bucket totals (never invented; a year with >10k
 * titles still undercounts at TMDB's cap), and a global page maps to
 * (bucket, page-in-bucket). Global order is year-descending, then the
 * chosen sort within each year bucket (A-Z included). kids/all
 * interleave movie+TV buckets per year (movie bucket, then TV bucket).
 * Explicit year= and query= browse keep single-query behavior.
 */

export interface BucketSpec {
  kind: TmdbKind;
  /** Release/first-air year, or null for the pre-1950 bucket. */
  year: number | null;
}

export interface YearBucket extends BucketSpec {
  /** TMDB total_pages for this bucket, capped at TMDB_MAX_PAGE. */
  pages: number;
  /** TMDB total_results for this bucket (pre-quality-gate). */
  total: number;
}

export const FIRST_BUCKET_YEAR = 1950;

export function bucketYears(now: Date = new Date()): (number | null)[] {
  const years: (number | null)[] = [];
  for (let y = now.getFullYear(); y >= FIRST_BUCKET_YEAR; y--) years.push(y);
  years.push(null); // pre-1950
  return years;
}

/** Ordered bucket specs for a browse (year desc; kinds interleaved). */
export function bucketSpecs(params: BrowseParams, now: Date = new Date()): BucketSpec[] {
  const kinds = kindsFor(params);
  const specs: BucketSpec[] = [];
  for (const year of bucketYears(now)) {
    for (const kind of kinds) specs.push({ kind, year });
  }
  return specs;
}

/** Discover request for one bucket page, or null when unmappable. */
export function bucketRequest(
  params: BrowseParams, mode: AgeMode, spec: BucketSpec, pageInBucket: number,
  now: Date = new Date(),
): BrowseRequest | null {
  if (params.type === "adult" && mode !== "adult") return null;
  const path = discoverPath(spec.kind, params, mode, pageInBucket, spec.year, now);
  return path ? { path, kind: spec.kind } : null;
}

export function bucketTotals(buckets: YearBucket[]): { totalPages: number; totalResults: number } {
  return {
    totalPages: buckets.reduce((sum, b) => sum + Math.max(0, Math.min(TMDB_MAX_PAGE, b.pages)), 0),
    totalResults: buckets.reduce((sum, b) => sum + Math.max(0, b.total), 0),
  };
}

export interface BucketLocation {
  index: number;
  bucket: YearBucket;
  pageInBucket: number;
  /** Global page of this bucket's first page. */
  bucketStartPage: number;
}

/** Map a 1-based global page to its bucket + page-in-bucket.
 *  Empty buckets (pages=0) are skipped; null when past the end. */
export function locateBucketPage(buckets: YearBucket[], globalPage: number): BucketLocation | null {
  if (!Number.isFinite(globalPage) || globalPage < 1) return null;
  let start = 1;
  for (let index = 0; index < buckets.length; index++) {
    const bucket = buckets[index];
    const pages = Math.max(0, Math.min(TMDB_MAX_PAGE, bucket.pages));
    if (pages === 0) continue;
    if (globalPage < start + pages) {
      return { index, bucket, pageInBucket: globalPage - start + 1, bucketStartPage: start };
    }
    start += pages;
  }
  return null;
}

/** True when another non-empty bucket follows `index`. */
export function hasBucketAfter(buckets: YearBucket[], index: number): boolean {
  return buckets.slice(index + 1).some((b) => b.pages > 0);
}

/* ---------------- Ordering ---------------- */

export function compareTitles(sort: BrowseSort): (a: Title, b: Title) => number {
  switch (sort) {
    case "rating": return (a, b) => b.score - a.score || b.popularity - a.popularity;
    case "year": return (a, b) => b.year - a.year || b.popularity - a.popularity;
    case "az": return (a, b) => a.name.localeCompare(b.name);
    default: return (a, b) => b.popularity - a.popularity || b.score - a.score;
  }
}

/* ---------------- Seed-mode paging ---------------- */

function seedMatches(t: Title, params: BrowseParams): boolean {
  switch (params.type) {
    case "movie": if (t.type !== "movie") return false; break;
    case "series": if (t.type !== "series") return false; break;
    case "anime":
      if (t.type !== "anime") return false;
      // Seed anime are episodic; format=film matches only non-episodic anime.
      if (params.format === "film" ? Boolean(t.seasons) : !t.seasons) return false;
      break;
    case "kids": if (!t.kids) return false; break;
    case "adult": if (!t.adult) return false; break;
    case "all": break;
  }
  if (params.genre) {
    const g = params.genre;
    const hit = g === "Kids" ? t.kids : t.genres.some((x) => x.toLowerCase() === g.toLowerCase());
    if (!hit) return false;
  }
  if (params.year && t.year !== params.year) return false;
  if (params.query) {
    const needle = params.query.toLowerCase();
    const hit = t.name.toLowerCase().includes(needle)
      || t.genres.some((x) => x.toLowerCase().includes(needle))
      || t.cast.some((c) => c.toLowerCase().includes(needle));
    if (!hit) return false;
  }
  return true;
}

function paginateSeed(sorted: Title[], page: number): BrowseResult {
  const totalResults = sorted.length;
  const totalPages = Math.ceil(totalResults / SEED_PAGE_SIZE);
  const start = (page - 1) * SEED_PAGE_SIZE;
  return {
    titles: sorted.slice(start, start + SEED_PAGE_SIZE),
    page,
    nextPage: page < totalPages ? page + 1 : null,
    totalPages,
    totalResults,
    source: "seed",
  };
}

export function browseSeed(
  catalog: Title[], params: BrowseParams, mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): BrowseResult {
  if (params.type === "adult" && mode !== "adult") {
    return { titles: [], page: params.page, nextPage: null, totalPages: 0, totalResults: 0, source: "seed" };
  }
  const filtered = catalog.filter((t) => passesAge(t, mode, maturityCap) && seedMatches(t, params));
  filtered.sort(compareTitles(params.sort));
  return paginateSeed(filtered, params.page);
}

export function searchSeed(
  catalog: Title[], q: string, page: number, mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): BrowseResult {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) {
    return { titles: [], page, nextPage: null, totalPages: 0, totalResults: 0, source: "seed" };
  }
  const filtered = catalog.filter((t) =>
    passesAge(t, mode, maturityCap)
    && (t.name.toLowerCase().includes(needle)
      || t.genres.some((g) => g.toLowerCase().includes(needle))
      || t.cast.some((c) => c.toLowerCase().includes(needle))));
  filtered.sort(compareTitles("popularity"));
  return paginateSeed(filtered, page);
}

export const emptyBrowse = (page: number, source: "tmdb" | "seed"): BrowseResult =>
  ({ titles: [], page, nextPage: null, totalPages: 0, totalResults: 0, source });
