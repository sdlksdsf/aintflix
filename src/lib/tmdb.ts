// Catalog provider. TMDB when keys are configured (real posters/backdrops/
// trailers, 1000+ titles, real season/episode data), otherwise the rich
// built-in seed catalog. Server-only fetching; the client only ever
// receives mapped Title objects.
// Attribution: This product uses the TMDB API but is not endorsed or certified by TMDB.
import { SEED_CATALOG, ageFilter } from "./catalog";
import type { AgeMode, CastMember, Episode, PersonDetail, Preferences, Title } from "./types";
import { mapCastDetailed, mapPersonPayload, type TmdbPersonPayload } from "./cast";
export { mapCastDetailed, mapPersonPayload, splitVoice, type TmdbPersonPayload } from "./cast";
import {
  browsePlan, browseSeed, bucketRequest, bucketSpecs, bucketTotals,
  compareTitles, emptyBrowse, hasBucketAfter, locateBucketPage,
  searchPlan, searchSeed, TMDB_MAX_PAGE,
  type BrowseParams, type BrowseRequest, type BrowseResult, type YearBucket,
} from "./browse";
export type { BrowseParams, BrowseResult } from "./browse";

export function catalogMode(): "tmdb" | "seed" {
  return process.env.TMDB_ACCESS_TOKEN || process.env.TMDB_API_KEY ? "tmdb" : "seed";
}

const GENRES: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
  99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
  27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-Fi",
  10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
  10759: "Action", 10762: "Kids", 10763: "News", 10764: "Reality",
  10765: "Sci-Fi", 10766: "Soap", 10767: "Talk", 10768: "War",
};

export interface TmdbItem {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  adult?: boolean;
  original_language?: string;
  origin_country?: string[];
  media_type?: string;
}

function hueFromId(id: number): [number, number] {
  const h = (id * 47) % 360;
  return [h, (h + 70) % 360];
}

/** TMDB popularity is unbounded; squash to 0-100 preserving order. */
function normPopularity(p?: number): number {
  if (!p || p <= 0) return 30;
  return Math.max(1, Math.min(100, Math.round(100 * (1 - Math.exp(-p / 55)))));
}

export function mapItem(item: TmdbItem, kind: "movie" | "tv"): Title {
  const genreIds = item.genre_ids ?? (item.genres ?? []).map((g) => g.id);
  const genres = genreIds.map((id) => GENRES[id]).filter(Boolean);
  const isAnime =
    genreIds.includes(16) &&
    (item.original_language === "ja" || (item.origin_country ?? []).includes("JP"));
  const isKids =
    !item.adult &&
    (genreIds.includes(10751) || genreIds.includes(10762)) &&
    !genreIds.some((id) => [27, 53, 80].includes(id));
  const adult = Boolean(item.adult);
  const dateStr = item.release_date ?? item.first_air_date ?? "";
  const year = Number(dateStr.slice(0, 4)) || 2024;
  const premiered = dateStr ? Date.parse(dateStr) : NaN;
  const simulcast =
    isAnime && Number.isFinite(premiered) && Date.now() - premiered < 210 * 86_400_000 && premiered <= Date.now();
  const synopsis = (item.overview?.trim() || "Synopsis coming soon.").slice(0, 240);
  return {
    id: `tmdb-${kind}-${item.id}`,
    name: item.title ?? item.name ?? "Untitled",
    type: isAnime ? "anime" : kind === "movie" ? "movie" : "series",
    year,
    maturity: adult ? "R" : isKids ? "PG" : "PG-13",
    score: Math.round((item.vote_average ?? 7) * 10) / 10,
    genres: genres.length ? [...new Set(genres)] : ["Drama"],
    cast: [],
    synopsis,
    runtimeMin: undefined,
    seasons: undefined,
    episodes: undefined,
    kids: isKids,
    adult,
    popularity: normPopularity(item.popularity),
    hues: hueFromId(item.id),
    sub: isAnime ? true : undefined,
    dub: isAnime ? true : undefined,
    simulcast: isAnime ? simulcast : undefined,
    posterUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : undefined,
    backdropUrl: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined,
    source: "tmdb",
  };
}

async function tmdbFetch<T>(path: string): Promise<T> {
  const token = process.env.TMDB_ACCESS_TOKEN;
  const key = process.env.TMDB_API_KEY;
  // English titles/artwork everywhere: without language=en-US TMDB can
  // return non-English posters/backdrops, which read as "wrong banner".
  const withLang = path.includes("language=") ? path : `${path}${path.includes("?") ? "&" : "?"}language=en-US`;
  const url = `https://api.themoviedb.org/3${withLang}${key && !token ? `&api_key=${key}` : ""}`;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}`, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`TMDB ${res.status} for ${path.split("?")[0]}`);
  return res.json() as Promise<T>;
}

type ListResponse = { results?: TmdbItem[]; total_pages?: number; total_results?: number; page?: number };

const pages = (base: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${base}${base.includes("?") ? "&" : "?"}page=${from + i}`);

/**
 * Fetch plan (~105 list pages, 20 titles each, deduped) -> 1000+ titles
 * after the poster+backdrop quality gate. Cached 1h, batched.
 */
function catalogPlan(): { path: string; kind: "movie" | "tv" }[] {
  const plan: { path: string; kind: "movie" | "tv" }[] = [];
  const add = (paths: string[], kind: "movie" | "tv") => paths.forEach((path) => plan.push({ path, kind }));
  add(["/trending/movie/week"], "movie");
  add(pages("/movie/popular", 1, 14), "movie");
  add(pages("/movie/top_rated", 1, 10), "movie");
  add(pages("/movie/now_playing", 1, 2), "movie");
  add(["/movie/upcoming?page=1"], "movie");
  for (const g of [28, 35, 18, 27, 10749, 878, 10751, 16]) {
    add(pages(`/discover/movie?with_genres=${g}&sort_by=popularity.desc&vote_count.gte=50`, 1, 2), "movie");
  }
  add(["/trending/tv/week"], "tv");
  add(pages("/tv/popular", 1, 14), "tv");
  add(pages("/tv/top_rated", 1, 10), "tv");
  add(["/tv/airing_today?page=1", "/tv/on_the_air?page=1"], "tv");
  for (const g of [18, 35, 10765, 80, 10762, 10751]) {
    add(pages(`/discover/tv?with_genres=${g}&sort_by=popularity.desc&vote_count.gte=30`, 1, 2), "tv");
  }
  add(pages("/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc", 1, 13), "tv");
  add(pages("/discover/movie?with_genres=16&with_original_language=ja&sort_by=popularity.desc", 1, 6), "movie");
  add(pages("/discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=200", 1, 3), "tv");
  return plan;
}

const cache = globalThis as unknown as {
  __aintflixCatalog?: { at: number; titles: Title[] };
  __aintflixDetail?: Map<string, { at: number; detail: TitleDetail }>;
  __aintflixPerson?: Map<string, { at: number; person: PersonDetail }>;
};

export async function getCatalog(): Promise<Title[]> {
  if (catalogMode() === "seed") return SEED_CATALOG;
  if (cache.__aintflixCatalog && Date.now() - cache.__aintflixCatalog.at < 60 * 60_000) {
    return cache.__aintflixCatalog.titles;
  }
  try {
    const plan = catalogPlan();
    const seen = new Set<string>();
    const titles: Title[] = [];
    const BATCH = 12;
    for (let i = 0; i < plan.length; i += BATCH) {
      const batch = plan.slice(i, i + BATCH);
      const settled = await Promise.allSettled(batch.map((p) => tmdbFetch<ListResponse>(p.path)));
      settled.forEach((result, j) => {
        if (result.status !== "fulfilled") return;
        for (const item of result.value.results ?? []) {
          // Quality gate: official poster AND backdrop required, so no
          // surface ever stretches/crops the wrong art into a banner.
          if (!item.poster_path || !item.backdrop_path) continue;
          const t = mapItem(item, batch[j].kind);
          if (!seen.has(t.id)) {
            seen.add(t.id);
            titles.push(t);
          }
        }
      });
    }
    // No invented seed titles in TMDB mode when real kids titles are
    // plentiful (they look fake next to real key art). Supplement only
    // if TMDB kids coverage is thin, so Kids Mode is never empty.
    if (titles.filter((t) => t.kids).length < 30) {
      for (const t of SEED_CATALOG.filter((s) => s.kids)) {
        if (!seen.has(t.id)) titles.push(t);
      }
    }
    if (titles.length < 20) throw new Error("TMDB returned too few titles");
    titles.sort((a, b) => b.popularity - a.popularity);
    console.info(
      `[AintFlix] TMDB catalog loaded: ${titles.length} titles ` +
        `(movies=${titles.filter((t) => t.type === "movie").length}, ` +
        `series=${titles.filter((t) => t.type === "series").length}, ` +
        `anime=${titles.filter((t) => t.type === "anime").length}, ` +
        `kids=${titles.filter((t) => t.kids).length}) from ${plan.length} pages`,
    );
    cache.__aintflixCatalog = { at: Date.now(), titles };
    return titles;
  } catch (err) {
    console.error("[AintFlix] TMDB fetch failed, falling back to seed catalog:", err);
    return SEED_CATALOG;
  }
}

/** TMDB search beyond the loaded catalog (merged + age-filtered by caller). */
export async function searchTmdb(query: string): Promise<Title[]> {
  if (catalogMode() === "seed" || !query.trim()) return [];
  const q = encodeURIComponent(query.trim());
  const settled = await Promise.allSettled([
    tmdbFetch<ListResponse>(`/search/multi?query=${q}&page=1`),
    tmdbFetch<ListResponse>(`/search/multi?query=${q}&page=2`),
  ]);
  const seen = new Set<string>();
  const out: Title[] = [];
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const item of result.value.results ?? []) {
      if (!item.poster_path || !item.backdrop_path || (item.media_type !== "movie" && item.media_type !== "tv")) continue;
      const t = mapItem(item, item.media_type);
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
    }
  }
  return out;
}

/* ---------------- Paged browse + search (full TMDB catalog) ---------------- */

// One browse/search page. TMDB serves 20 rows/page; after the poster+
// backdrop quality gate and age post-filter a page can come back thin, so
// up to 3 sequential TMDB pages are folded into one response page (still
// >= ~20 titles whenever TMDB has them) and nextPage points past the last
// page actually fetched. Deep browse (no query/year) partitions discover
// by release/first-air year buckets — see browse.ts — so totals are the
// sum of TMDB's own per-bucket total_results/total_pages and global pages
// run far past TMDB's 500-per-query cap. Totals are pre-quality-gate
// counts: honest catalog size, while `titles` is the gated/filtered
// subset of the fetched pages. Results cached 30m per params+mode+cap;
// bucket metadata cached 6h.
const browseCache = globalThis as unknown as {
  __aintflixBrowse?: Map<string, { at: number; result: BrowseResult }>;
};
const BROWSE_CACHE_MS = 30 * 60_000;
const MIN_PAGE_TITLES = 20;
const MAX_FETCH_PAGES = 3;

async function fetchBrowsePages(
  planForPage: (page: number) => BrowseRequest[],
  startPage: number,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
  opts: {
    sortMergedBy?: BrowseParams["sort"]; animeOnly?: boolean; markAdult?: boolean;
    /** Last fetchable page in this plan's page space (bucket size). */
    pageLimit?: number;
    totalResultsOverride?: number;
    totalPagesOverride?: number;
    /** Response `page` when it differs from startPage (global page). */
    responsePage?: number;
    nextPageFor?: (lastFetched: number) => number | null;
  },
): Promise<BrowseResult> {
  const pageLimit = opts.pageLimit ?? TMDB_MAX_PAGE;
  const seen = new Set<string>();
  let titles: Title[] = [];
  let totalResults = 0;
  let totalPages = 0;
  let lastFetched = startPage - 1;
  let merged = false;

  for (let round = 0; round < MAX_FETCH_PAGES; round++) {
    const page = startPage + round;
    if (page > pageLimit) break;
    const plan = planForPage(page);
    if (plan.length === 0) break;
    merged = merged || plan.length > 1;
    const settled = await Promise.allSettled(plan.map((r) => tmdbFetch<ListResponse>(r.path)));
    if (settled.every((r) => r.status === "rejected")) {
      // Whole round failed (network/key): surface it so the route can fall
      // back to the seed catalog instead of showing a fake empty page.
      throw (settled[0] as PromiseRejectedResult).reason;
    }
    lastFetched = page;
    let roundRows = 0;
    settled.forEach((result, j) => {
      if (result.status !== "fulfilled") return;
      const data = result.value;
      if (round === 0) {
        totalResults += data.total_results ?? 0;
        totalPages = Math.max(totalPages, data.total_pages ?? 0);
      }
      for (const item of data.results ?? []) {
        roundRows++;
        if (!item.poster_path || !item.backdrop_path) continue; // quality gate
        const kind = plan[j].kind === "multi" ? item.media_type : plan[j].kind;
        if (kind !== "movie" && kind !== "tv") continue; // drops people in multi
        const t = mapItem(item, kind);
        if (opts.animeOnly && t.type !== "anime") continue;
        if (opts.markAdult) { t.adult = true; if (t.maturity !== "R") t.maturity = "R"; }
        if (!seen.has(t.id)) {
          seen.add(t.id);
          titles.push(t);
        }
      }
    });
    titles = ageFilter(titles, mode, maturityCap);
    if (titles.length >= MIN_PAGE_TITLES || roundRows === 0) break;
    if (page >= Math.min(totalPages, pageLimit)) break;
  }

  totalPages = Math.min(totalPages, TMDB_MAX_PAGE);
  if (opts.totalResultsOverride !== undefined) totalResults = opts.totalResultsOverride;
  if (opts.totalPagesOverride !== undefined) totalPages = opts.totalPagesOverride;
  // Single-kind discover/search already arrives in TMDB order; merged
  // movie+TV pages are interleaved by the requested sort.
  if (merged && opts.sortMergedBy) titles.sort(compareTitles(opts.sortMergedBy));
  return {
    titles,
    page: opts.responsePage ?? startPage,
    nextPage: opts.nextPageFor
      ? (lastFetched >= startPage ? opts.nextPageFor(lastFetched) : null)
      : lastFetched >= startPage && lastFetched < totalPages ? lastFetched + 1 : null,
    totalPages,
    totalResults,
    source: "tmdb",
  };
}

function cachedBrowse(key: string): BrowseResult | null {
  const hit = browseCache.__aintflixBrowse?.get(key);
  if (hit && Date.now() - hit.at < BROWSE_CACHE_MS) return structuredClone(hit.result);
  return null;
}
function storeBrowse(key: string, result: BrowseResult): BrowseResult {
  browseCache.__aintflixBrowse ??= new Map();
  if (browseCache.__aintflixBrowse.size > 500) browseCache.__aintflixBrowse.clear();
  browseCache.__aintflixBrowse.set(key, { at: Date.now(), result: structuredClone(result) });
  return result;
}


/* ---- Year-bucket metadata (deep paging) ---- */

const bucketCache = globalThis as unknown as {
  __aintflixBuckets?: Map<string, { at: number; buckets: YearBucket[] }>;
  __aintflixBucketWarmup?: Map<string, Promise<YearBucket[]>>;
};
const BUCKET_CACHE_MS = 6 * 60 * 60_000;

/**
 * Fetch page 1 of every year bucket (batched, one retry round) to learn
 * TMDB's per-bucket totals. ~78 requests single-kind, ~156 for kids/all;
 * cached 6h and deduped across concurrent first requests. Any bucket
 * still failing after the retry throws, so the caller falls back to
 * single-query browse instead of serving wrong totals/page mapping.
 */
async function bucketMetadata(
  params: BrowseParams,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): Promise<YearBucket[]> {
  const key = `buckets:${params.type}:${params.genre ?? ""}:${params.sort}:${params.format}:${mode}:${maturityCap}`;
  bucketCache.__aintflixBuckets ??= new Map();
  bucketCache.__aintflixBucketWarmup ??= new Map();
  const hit = bucketCache.__aintflixBuckets.get(key);
  if (hit && Date.now() - hit.at < BUCKET_CACHE_MS) return hit.buckets;
  const inflight = bucketCache.__aintflixBucketWarmup.get(key);
  if (inflight) return inflight;

  const warmup = (async (): Promise<YearBucket[]> => {
    const specs = bucketSpecs(params).filter(
      (spec) => bucketRequest(params, mode, spec, 1) !== null,
    );
    const buckets: YearBucket[] = new Array(specs.length);
    const fetchOne = async (i: number): Promise<void> => {
      const req = bucketRequest(params, mode, specs[i], 1)!;
      const data = await tmdbFetch<ListResponse>(req.path);
      buckets[i] = {
        ...specs[i],
        pages: Math.min(TMDB_MAX_PAGE, data.total_pages ?? 0),
        total: data.total_results ?? 0,
      };
    };
    let pending = specs.map((_, i) => i);
    for (let attempt = 0; attempt < 2 && pending.length > 0; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 400));
      const failed: number[] = [];
      const BATCH = 12;
      for (let i = 0; i < pending.length; i += BATCH) {
        const batch = pending.slice(i, i + BATCH);
        const settled = await Promise.allSettled(batch.map(fetchOne));
        settled.forEach((result, j) => {
          if (result.status === "rejected") failed.push(batch[j]);
        });
      }
      pending = failed;
    }
    if (pending.length > 0) {
      throw new Error(`TMDB bucket warmup failed for ${pending.length}/${specs.length} buckets`);
    }
    if (bucketCache.__aintflixBuckets!.size > 200) bucketCache.__aintflixBuckets!.clear();
    bucketCache.__aintflixBuckets!.set(key, { at: Date.now(), buckets });
    const { totalPages, totalResults } = bucketTotals(buckets);
    console.info(
      `[AintFlix] Deep browse buckets ${params.type}/${params.genre ?? "all"}/${params.sort}: ` +
        `${totalResults} titles across ${totalPages} pages (${buckets.length} year buckets)`,
    );
    return buckets;
  })();
  bucketCache.__aintflixBucketWarmup.set(key, warmup);
  try {
    return await warmup;
  } finally {
    bucketCache.__aintflixBucketWarmup.delete(key);
  }
}

/** Deep browse: global page -> year bucket -> TMDB page in bucket.
 *  Thin-page folding stays inside the bucket; nextPage is global. */
async function deepBrowseTmdb(
  params: BrowseParams,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): Promise<BrowseResult> {
  const buckets = await bucketMetadata(params, mode, maturityCap);
  const { totalPages, totalResults } = bucketTotals(buckets);
  const loc = locateBucketPage(buckets, params.page);
  if (!loc) {
    return { titles: [], page: params.page, nextPage: null, totalPages, totalResults, source: "tmdb" };
  }
  return fetchBrowsePages(
    (page) => {
      const req = bucketRequest(params, mode, loc.bucket, page);
      return req ? [req] : [];
    },
    loc.pageInBucket,
    mode,
    maturityCap,
    {
      markAdult: params.type === "adult",
      pageLimit: Math.min(TMDB_MAX_PAGE, loc.bucket.pages),
      totalResultsOverride: totalResults,
      totalPagesOverride: totalPages,
      responsePage: params.page,
      nextPageFor: (lastFetched) =>
        lastFetched < loc.bucket.pages || hasBucketAfter(buckets, loc.index)
          ? loc.bucketStartPage + lastFetched
          : null,
    },
  );
}

/**
 * Paged browse over the full TMDB catalog (discover, or search endpoints
 * when params.query is set). Seed mode pages the built-in catalog instead.
 * Empty plan (adult section for non-adult, genre TMDB lacks for the kind)
 * returns a legitimate empty page with totalResults 0.
 */
export async function browseTmdb(
  params: BrowseParams,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"] = "all",
): Promise<BrowseResult> {
  if (catalogMode() === "seed") return browseSeed(SEED_CATALOG, params, mode, maturityCap);
  if (browsePlan(params, mode).length === 0) return emptyBrowse(params.page, "tmdb");
  const key = `browse:${JSON.stringify(params)}:${mode}:${maturityCap}`;
  const hit = cachedBrowse(key);
  if (hit) return hit;
  // Deep paging for plain discover browse; explicit year/query keep the
  // single-query path (search totals stay TMDB-capped, documented).
  if (!params.query && !params.year) {
    try {
      return storeBrowse(key, await deepBrowseTmdb(params, mode, maturityCap));
    } catch (err) {
      console.error("[AintFlix] Deep browse failed, falling back to single-query browse:", err);
      if (params.page > TMDB_MAX_PAGE) throw err;
    }
  }
  const result = await fetchBrowsePages(
    (page) => browsePlan(params, mode, page),
    params.page,
    mode,
    maturityCap,
    {
      // Query results keep TMDB relevance order per kind; merged kinds
      // interleave by popularity. Discover merges use the requested sort.
      sortMergedBy: params.query ? "popularity" : params.sort,
      // TMDB search can't filter to anime; post-filter search results.
      // (Totals then remain TMDB's pre-filter search totals.)
      animeOnly: params.type === "anime" && Boolean(params.query),
      // Adult section is queried as US cert >= R; label it as such even
      // when TMDB's own `adult` flag is false.
      markAdult: params.type === "adult" && !params.query,
    },
  );
  return storeBrowse(key, result);
}

/**
 * One page of /search/multi. Totals are TMDB's (they include people, who
 * are filtered out of `titles`). Seed mode searches the built-in catalog.
 */
export async function searchTmdbPage(
  q: string,
  page: number,
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"] = "all",
): Promise<BrowseResult> {
  if (catalogMode() === "seed") return searchSeed(SEED_CATALOG, q, page, mode, maturityCap);
  const key = `search:${q.toLowerCase()}:${page}:${mode}:${maturityCap}`;
  const hit = cachedBrowse(key);
  if (hit) return hit;
  const result = await fetchBrowsePages(
    (p) => [searchPlan(q, p, mode)],
    page,
    mode,
    maturityCap,
    {},
  );
  return storeBrowse(key, result);
}

/* ---------------- Real title details + episodes ---------------- */

export interface SeasonInfo {
  season: number;
  name: string;
  episodeCount: number;
}

export interface TitleDetail {
  id: string;
  source: "tmdb" | "seed" | "fallback";
  cast: string[];
  /** Rich cast / voice cast with photos + character names (top ~18). */
  castDetailed: CastMember[];
  certification?: string;
  runtimeMin?: number;
  trailerKey?: string;
  totalSeasons?: number;
  totalEpisodes?: number;
  seasonsList: SeasonInfo[];
  episodes: Episode[];
  adult: boolean;
  kids: boolean;
  synopsis?: string;
  /** Official English title-treatment logo (TMDB images), if any. */
  logoUrl?: string;
  posterUrl?: string;
  backdropUrl?: string;
}

export interface TmdbDetailPayload extends TmdbItem {
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: { season_number: number; name?: string; episode_count?: number }[];
  credits?: {
    cast?: {
      id?: number;
      name: string;
      character?: string;
      profile_path?: string | null;
      known_for_department?: string;
      order?: number;
    }[];
  };
  videos?: { results?: { key: string; site: string; type: string; official?: boolean }[] };
  content_ratings?: { results?: { iso_3166_1: string; rating: string }[] };
  release_dates?: {
    results?: { iso_3166_1: string; release_dates?: { certification?: string }[] }[];
  };
  images?: {
    logos?: { file_path?: string; iso_639_1?: string | null; vote_average?: number; width?: number }[];
  };
}

export interface TmdbSeasonPayload {
  episodes?: {
    episode_number: number;
    season_number?: number;
    name?: string;
    overview?: string;
    still_path?: string | null;
    runtime?: number | null;
    air_date?: string | null;
    vote_average?: number;
  }[];
}

function pickLogo(details: TmdbDetailPayload): string | undefined {
  const logos = (details.images?.logos ?? []).filter((l) => l.file_path);
  const en = logos.filter((l) => l.iso_639_1 === "en");
  const pool = en.length ? en : logos.filter((l) => !l.iso_639_1);
  const best = [...pool].sort(
    (a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0) || (b.width ?? 0) - (a.width ?? 0),
  )[0];
  return best?.file_path ? `https://image.tmdb.org/t/p/w500${best.file_path}` : undefined;
}

/** Pure mapper (exported for offline mock-payload verification). */
export function mapDetailPayload(
  kind: "movie" | "tv",
  tmdbId: number,
  details: TmdbDetailPayload,
  seasonPayload: TmdbSeasonPayload | null,
  requestedSeason: number,
): TitleDetail {
  const castDetailed = mapCastDetailed(details.credits?.cast, 18);
  const cast = castDetailed.slice(0, 8).map((c) => c.name);
  const trailer = (details.videos?.results ?? [])
    .filter((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"))
    .sort((a, b) => Number(b.type === "Trailer") - Number(a.type === "Trailer") || Number(b.official ?? false) - Number(a.official ?? false))[0];
  const certification =
    kind === "tv"
      ? details.content_ratings?.results?.find((r) => r.iso_3166_1 === "US" && r.rating)?.rating
      : details.release_dates?.results
          ?.find((r) => r.iso_3166_1 === "US")
          ?.release_dates?.find((d) => d.certification)?.certification;
  const seasonsList: SeasonInfo[] = (details.seasons ?? [])
    .filter((s) => (s.episode_count ?? 0) > 0)
    .map((s) => ({
      season: s.season_number,
      name: s.season_number === 0 ? "Specials" : s.name || `Season ${s.season_number}`,
      episodeCount: s.episode_count ?? 0,
    }))
    .sort((a, b) => a.season - b.season);
  const fallbackRuntime = details.episode_run_time?.[0] ?? 45;
  const episodes: Episode[] = (seasonPayload?.episodes ?? []).map((e) => ({
    season: e.season_number ?? requestedSeason,
    episode: e.episode_number,
    name: e.name?.trim() || `Episode ${e.episode_number}`,
    runtimeMin: e.runtime ?? fallbackRuntime,
    synopsis: e.overview?.trim() || "Episode synopsis coming soon.",
    stillUrl: e.still_path ? `https://image.tmdb.org/t/p/w300${e.still_path}` : undefined,
    airDate: e.air_date ?? undefined,
    rating: e.vote_average ? Math.round(e.vote_average * 10) / 10 : undefined,
  }));
  const base = mapItem(details, kind);
  return {
    id: `tmdb-${kind}-${tmdbId}`,
    source: "tmdb",
    cast,
    castDetailed,
    certification: certification || undefined,
    runtimeMin: kind === "movie" ? details.runtime || undefined : details.episode_run_time?.[0] || undefined,
    trailerKey: trailer?.key,
    totalSeasons: kind === "tv" ? details.number_of_seasons : undefined,
    totalEpisodes: kind === "tv" ? details.number_of_episodes : undefined,
    seasonsList,
    episodes,
    adult: base.adult || certification === "R" || certification === "NC-17" || certification === "TV-MA",
    kids: base.kids,
    synopsis: details.overview?.trim() || undefined,
    logoUrl: pickLogo(details),
    posterUrl: base.posterUrl,
    backdropUrl: base.backdropUrl,
  };
}

export async function getTitleDetail(
  catalogTitle: Title | undefined,
  id: string,
  season: number,
): Promise<TitleDetail | null> {
  const match = /^tmdb-(movie|tv)-(\d+)$/.exec(id);
  if (!match || catalogMode() === "seed") return null;
  const kind = match[1] as "movie" | "tv";
  const tmdbId = Number(match[2]);
  const cacheKey = `${id}:s${season}`;
  cache.__aintflixDetail ??= new Map();
  const hit = cache.__aintflixDetail.get(cacheKey);
  if (hit && Date.now() - hit.at < 60 * 60_000) return hit.detail;
  const append = kind === "tv" ? "credits,videos,content_ratings,images" : "credits,videos,release_dates,images";
  const [details, seasonPayload] = await Promise.all([
    tmdbFetch<TmdbDetailPayload>(`/${kind}/${tmdbId}?append_to_response=${append}&include_image_language=en,null`),
    kind === "tv"
      ? tmdbFetch<TmdbSeasonPayload>(`/tv/${tmdbId}/season/${season}`).catch(() => null)
      : Promise.resolve(null),
  ]);
  const detail = mapDetailPayload(kind, tmdbId, details, seasonPayload, season);
  if (catalogTitle) {
    detail.adult = detail.adult || catalogTitle.adult;
    detail.kids = catalogTitle.kids;
  }
  cache.__aintflixDetail.set(cacheKey, { at: Date.now(), detail });
  return detail;
}

/* ---------------- Person biography + filmography ---------------- */

export async function getPerson(id: number, mode: AgeMode): Promise<PersonDetail | null> {
  if (catalogMode() === "seed") return null;
  const cacheKey = `${id}:${mode}`;
  cache.__aintflixPerson ??= new Map();
  const hit = cache.__aintflixPerson.get(cacheKey);
  if (hit && Date.now() - hit.at < 60 * 60_000) return hit.person;
  const payload = await tmdbFetch<TmdbPersonPayload>(
    `/person/${id}?append_to_response=combined_credits,images`,
  );
  const person = mapPersonPayload(payload, mode);
  cache.__aintflixPerson.set(cacheKey, { at: Date.now(), person });
  return person;
}
