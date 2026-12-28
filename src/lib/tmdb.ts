// Catalog provider. TMDB when keys are configured (real posters/backdrops/
// trailers), otherwise the rich built-in seed catalog. Server-only fetching;
// the client only ever receives mapped Title objects.
// Attribution: This product uses the TMDB API but is not endorsed or certified by TMDB.
import { SEED_CATALOG } from "./catalog";
import type { Title } from "./types";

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

interface TmdbItem {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  vote_average?: number;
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

function mapItem(item: TmdbItem, kind: "movie" | "tv"): Title {
  const genres = (item.genre_ids ?? []).map((id) => GENRES[id]).filter(Boolean);
  const isAnime =
    (item.genre_ids ?? []).includes(16) &&
    (item.original_language === "ja" || (item.origin_country ?? []).includes("JP"));
  const isKids =
    !item.adult &&
    ((item.genre_ids ?? []).includes(10751) || (item.genre_ids ?? []).includes(10762)) &&
    !(item.genre_ids ?? []).some((id) => [27, 53, 80].includes(id));
  const adult = Boolean(item.adult);
  return {
    id: `tmdb-${kind}-${item.id}`,
    name: item.title ?? item.name ?? "Untitled",
    type: isAnime ? "anime" : kind === "movie" ? "movie" : "series",
    year: Number((item.release_date ?? item.first_air_date ?? "2024").slice(0, 4)) || 2024,
    maturity: adult ? "R" : isKids ? "PG" : "PG-13",
    score: Math.round((item.vote_average ?? 7) * 10) / 10,
    genres: genres.length ? genres : ["Drama"],
    cast: [],
    synopsis: item.overview?.trim() || "Synopsis coming soon.",
    runtimeMin: kind === "movie" ? 110 : undefined,
    seasons: kind === "tv" ? 1 : undefined,
    episodes: kind === "tv" ? 12 : undefined,
    kids: isKids,
    adult,
    popularity: Math.min(100, Math.round(item.popularity ?? 50)),
    hues: hueFromId(item.id),
    sub: isAnime ? true : undefined,
    dub: isAnime ? true : undefined,
    simulcast: isAnime ? true : undefined,
    posterUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : undefined,
    backdropUrl: item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : undefined,
    source: "tmdb",
  };
}

async function tmdbFetch(path: string): Promise<{ results?: TmdbItem[] }> {
  const token = process.env.TMDB_ACCESS_TOKEN;
  const key = process.env.TMDB_API_KEY;
  const url = `https://api.themoviedb.org/3${path}${key && !token ? `${path.includes("?") ? "&" : "?"}api_key=${key}` : ""}`;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}`, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate: 1800 },
  });
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json() as Promise<{ results?: TmdbItem[] }>;
}

const cache = globalThis as unknown as { __aintflixCatalog?: { at: number; titles: Title[] } };

export async function getCatalog(): Promise<Title[]> {
  if (catalogMode() === "seed") return SEED_CATALOG;
  if (cache.__aintflixCatalog && Date.now() - cache.__aintflixCatalog.at < 30 * 60_000) {
    return cache.__aintflixCatalog.titles;
  }
  try {
    const [trendMovies, trendTv, popularMovies, popularTv, anime] = await Promise.all([
      tmdbFetch("/trending/movie/week"),
      tmdbFetch("/trending/tv/week"),
      tmdbFetch("/movie/popular?page=2"),
      tmdbFetch("/tv/popular?page=2"),
      tmdbFetch("/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc"),
    ]);
    const seen = new Set<string>();
    const titles: Title[] = [];
    const push = (items: TmdbItem[] | undefined, kind: "movie" | "tv") => {
      for (const item of items ?? []) {
        const t = mapItem(item, kind);
        if (!seen.has(t.id) && t.posterUrl) {
          seen.add(t.id);
          titles.push(t);
        }
      }
    };
    push(trendMovies.results, "movie");
    push(trendTv.results, "tv");
    push(anime.results, "tv");
    push(popularMovies.results, "movie");
    push(popularTv.results, "tv");
    // Keep some seed kids titles so Kids Mode is never empty in TMDB mode.
    for (const t of SEED_CATALOG.filter((s) => s.kids).slice(0, 10)) {
      if (!seen.has(t.id)) titles.push(t);
    }
    if (titles.length < 20) throw new Error("TMDB returned too few titles");
    cache.__aintflixCatalog = { at: Date.now(), titles };
    return titles;
  } catch (err) {
    console.error("[AintFlix] TMDB fetch failed, falling back to seed catalog:", err);
    return SEED_CATALOG;
  }
}
