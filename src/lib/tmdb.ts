// Catalog provider. TMDB when keys are configured (real posters/backdrops/
// trailers, 1000+ titles, real season/episode data), otherwise the rich
// built-in seed catalog. Server-only fetching; the client only ever
// receives mapped Title objects.
// Attribution: This product uses the TMDB API but is not endorsed or certified by TMDB.
import { SEED_CATALOG } from "./catalog";
import type { Episode, Title } from "./types";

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
    backdropUrl: item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : undefined,
    source: "tmdb",
  };
}

async function tmdbFetch<T>(path: string): Promise<T> {
  const token = process.env.TMDB_ACCESS_TOKEN;
  const key = process.env.TMDB_API_KEY;
  const url = `https://api.themoviedb.org/3${path}${key && !token ? `${path.includes("?") ? "&" : "?"}api_key=${key}` : ""}`;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}`, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate: 3600 },
  });
  if (!res.ok) throw new Error(`TMDB ${res.status} for ${path.split("?")[0]}`);
  return res.json() as Promise<T>;
}

type ListResponse = { results?: TmdbItem[] };

const pages = (base: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${base}${base.includes("?") ? "&" : "?"}page=${from + i}`);

/**
 * Fetch plan (~79 list pages, 20 titles each, deduped): movies ~33p,
 * TV ~29p, anime ~17p -> typically 500+ movies, 350+ series, 200+ anime
 * = 1000+ titles. Cached 1h (Next revalidate + in-memory), batched.
 */
function catalogPlan(): { path: string; kind: "movie" | "tv" }[] {
  const plan: { path: string; kind: "movie" | "tv" }[] = [];
  const add = (paths: string[], kind: "movie" | "tv") => paths.forEach((path) => plan.push({ path, kind }));
  add(["/trending/movie/week"], "movie");
  add(pages("/movie/popular", 1, 11), "movie");
  add(pages("/movie/top_rated", 1, 8), "movie");
  add(pages("/movie/now_playing", 1, 2), "movie");
  add(["/movie/upcoming?page=1"], "movie");
  for (const g of [28, 35, 18, 27, 10749, 878, 10751, 16]) {
    add(pages(`/discover/movie?with_genres=${g}&sort_by=popularity.desc&vote_count.gte=50`, 1, 2), "movie");
  }
  add(["/trending/tv/week"], "tv");
  add(pages("/tv/popular", 1, 11), "tv");
  add(pages("/tv/top_rated", 1, 8), "tv");
  add(["/tv/airing_today?page=1", "/tv/on_the_air?page=1"], "tv");
  for (const g of [18, 35, 10765, 80, 10762, 10751]) {
    add(pages(`/discover/tv?with_genres=${g}&sort_by=popularity.desc&vote_count.gte=30`, 1, 2), "tv");
  }
  add(pages("/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc", 1, 10), "tv");
  add(pages("/discover/movie?with_genres=16&with_original_language=ja&sort_by=popularity.desc", 1, 4), "movie");
  add(pages("/discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=200", 1, 3), "tv");
  return plan;
}

const cache = globalThis as unknown as {
  __aintflixCatalog?: { at: number; titles: Title[] };
  __aintflixDetail?: Map<string, { at: number; detail: TitleDetail }>;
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
          if (!item.poster_path) continue;
          const t = mapItem(item, batch[j].kind);
          if (!seen.has(t.id)) {
            seen.add(t.id);
            titles.push(t);
          }
        }
      });
    }
    for (const t of SEED_CATALOG.filter((s) => s.kids)) {
      if (!seen.has(t.id)) titles.push(t);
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
      if (!item.poster_path || (item.media_type !== "movie" && item.media_type !== "tv")) continue;
      const t = mapItem(item, item.media_type);
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
    }
  }
  return out;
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
}

export interface TmdbDetailPayload extends TmdbItem {
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: { season_number: number; name?: string; episode_count?: number }[];
  credits?: { cast?: { name: string; order?: number }[] };
  videos?: { results?: { key: string; site: string; type: string; official?: boolean }[] };
  content_ratings?: { results?: { iso_3166_1: string; rating: string }[] };
  release_dates?: {
    results?: { iso_3166_1: string; release_dates?: { certification?: string }[] }[];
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

/** Pure mapper (exported for offline mock-payload verification). */
export function mapDetailPayload(
  kind: "movie" | "tv",
  tmdbId: number,
  details: TmdbDetailPayload,
  seasonPayload: TmdbSeasonPayload | null,
  requestedSeason: number,
): TitleDetail {
  const cast = [...(details.credits?.cast ?? [])]
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .slice(0, 8)
    .map((c) => c.name);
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
  const append = kind === "tv" ? "credits,videos,content_ratings" : "credits,videos,release_dates";
  const [details, seasonPayload] = await Promise.all([
    tmdbFetch<TmdbDetailPayload>(`/${kind}/${tmdbId}?append_to_response=${append}`),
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
