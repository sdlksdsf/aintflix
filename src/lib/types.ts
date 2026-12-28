// Shared domain types for AintFlix (client + server safe, no secrets here).

export type TitleType = "movie" | "series" | "anime";
export type AgeMode = "kids" | "teen" | "adult";

export interface Episode {
  season: number;
  episode: number;
  name: string;
  runtimeMin: number;
  synopsis: string;
  /** Real TMDB episode still (banner). Absent for seed/generated episodes. */
  stillUrl?: string;
  airDate?: string;
  rating?: number;
}

export interface Title {
  id: string;
  name: string;
  type: TitleType;
  year: number;
  /** Maturity rating e.g. G, PG, PG-13, R, TV-Y, TV-PG, TV-14, TV-MA */
  maturity: string;
  /** 0-10 audience score */
  score: number;
  genres: string[];
  cast: string[];
  /** Original paraphrased synopsis (never copied marketing copy). */
  synopsis: string;
  runtimeMin?: number;
  seasons?: number;
  episodes?: number;
  /** Strictly suitable for kids mode. */
  kids: boolean;
  /** Mature/adult-section title (R / TV-MA class). 18+ only. */
  adult: boolean;
  /** 0-100 popularity, drives Trending / Top 10. */
  popularity: number;
  /** Gradient hue pair [h1, h2] for generated poster art in seed mode. */
  hues: [number, number];
  /** Anime only */
  sub?: boolean;
  dub?: boolean;
  simulcast?: boolean;
  /** TMDB mode: real artwork / trailer. Absent in seed mode. */
  posterUrl?: string;
  backdropUrl?: string;
  trailerKey?: string; // YouTube key for official trailer
  source: "seed" | "tmdb";
}

/** One credited cast / voice-cast member (TMDB credits; seed = name only). */
export interface CastMember {
  /** TMDB person id; absent in seed mode (no biography available). */
  id?: number;
  name: string;
  character: string;
  profileUrl?: string;
  knownForDepartment?: string;
  order: number;
  /** True when the credit is a voice role ("(voice)" in TMDB character). */
  isVoice?: boolean;
}

export interface FilmographyCredit {
  /** AintFlix title id, e.g. tmdb-tv-1396 — opens that title's detail. */
  titleId: string;
  tmdbId: number;
  kind: "movie" | "tv";
  name: string;
  year?: number;
  character: string;
  isVoice?: boolean;
  posterUrl?: string;
  score?: number;
  popularity: number;
}

/** Real person biography + filmography (TMDB person endpoint only). */
export interface PersonDetail {
  id: number;
  name: string;
  biography: string;
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  knownForDepartment?: string;
  profileUrl?: string;
  popularity: number;
  alsoKnownAs: string[];
  filmography: FilmographyCredit[];
}

export interface Preferences {
  accent: string; // hex
  theme: "dark" | "light" | "mono";
  rowOrder: string[];
  hiddenRows: string[];
  density: "cozy" | "compact";
  autoplayPreviews: boolean;
  reduceMotion: boolean;
  language: string;
  subtitleLanguage: string;
  subtitleSize: "S" | "M" | "L";
  spatialAudio: boolean; // Dolby Atmos / spatial enhancement toggle
  quality: "auto" | "480p" | "720p" | "1080p" | "4K";
  kidsMode: boolean;
  kidsPinHash?: string; // sha256 hex of 4-digit PIN, never plaintext
  maturityCap: "all" | "teen" | "kids";
  animeAudio: "sub" | "dub";
  favoriteGenres: string[];
  onboarded: boolean;
}

export const DEFAULT_PREFS: Preferences = {
  accent: "#e50914",
  theme: "dark",
  rowOrder: ["continue", "top10", "trending", "recommended", "movies", "series", "anime", "kids", "new"],
  hiddenRows: [],
  density: "cozy",
  autoplayPreviews: true,
  reduceMotion: false,
  language: "en",
  subtitleLanguage: "en",
  subtitleSize: "M",
  spatialAudio: false,
  quality: "auto",
  kidsMode: false,
  maturityCap: "all",
  animeAudio: "sub",
  favoriteGenres: [],
  onboarded: false,
};

export interface WatchEntry {
  titleId: string;
  positionSec: number;
  durationSec: number;
  episodeLabel?: string;
  updatedAt: string; // ISO
  completed: boolean;
}

export type RatingValue = "love" | "like" | "notforme";

export interface CustomList {
  id: string;
  name: string;
  titleIds: string[];
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  dob: string; // YYYY-MM-DD (self-declared)
  age: number;
  ageMode: AgeMode;
  createdAt: string;
}

export interface SessionPayload {
  user: PublicUser;
  preferences: Preferences;
  history: WatchEntry[];
  watchlist: string[];
  ratings: Record<string, RatingValue>;
  lists: CustomList[];
  /** Sanitized Title snapshots for saved ids (watchlist/lists/history), so
   *  titles found via browse/search render even when not in the catalog. */
  titleSnapshots: Record<string, Title>;
  dbMode: "postgres" | "blob" | "memory";
  catalogMode: "tmdb" | "seed";
  emailMode: "resend" | "not-configured";
  turnstileSiteKey: string | null;
}

/* ---------------- Title snapshots (client-supplied, server-sanitized) ---------------- */

export const MAX_TITLE_SNAPSHOTS = 1000;

const snapStr = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
const snapNum = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const snapStrList = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((x) => snapStr(x, maxLen)).filter(Boolean))].slice(0, maxItems)
    : [];
/** Only TMDB image CDN artwork may be stored in a snapshot. */
const snapArt = (v: unknown): string | undefined =>
  typeof v === "string" && /^https:\/\/image\.tmdb\.org\/[^\s"'<>]{1,480}$/.test(v) ? v : undefined;

/**
 * Sanitize a client-supplied Title snapshot for `expectedId`. Returns null
 * when the payload is unusable (wrong/missing id, name or type); individual
 * bad fields are dropped/clamped rather than failing the whole request.
 * Pure + dependency-free so routes and unit tests share it.
 */
export function sanitizeTitleSnapshot(raw: unknown, expectedId: string): Title | null {
  if (!raw || typeof raw !== "object" || !expectedId) return null;
  const r = raw as Record<string, unknown>;
  if (r.id !== expectedId) return null;
  const name = snapStr(r.name, 200);
  if (!name) return null;
  if (r.type !== "movie" && r.type !== "series" && r.type !== "anime") return null;
  const huesRaw = Array.isArray(r.hues) ? r.hues : [];
  const posterUrl = snapArt(r.posterUrl);
  const backdropUrl = snapArt(r.backdropUrl);
  const optInt = (v: unknown, max: number): number | undefined => {
    const n = Math.round(snapNum(v, 0, max, 0));
    return n > 0 ? n : undefined;
  };
  const trailerKey =
    typeof r.trailerKey === "string" && /^[A-Za-z0-9_-]{6,20}$/.test(r.trailerKey)
      ? r.trailerKey : undefined;
  return {
    id: expectedId,
    name,
    type: r.type,
    year: Math.round(snapNum(r.year, 1870, 2100, 2024)),
    maturity: snapStr(r.maturity, 10) || "PG-13",
    score: Math.round(snapNum(r.score, 0, 10, 0) * 10) / 10,
    genres: snapStrList(r.genres, 8, 40),
    cast: snapStrList(r.cast, 12, 80),
    synopsis: snapStr(r.synopsis, 300),
    runtimeMin: optInt(r.runtimeMin, 1000),
    seasons: optInt(r.seasons, 100),
    episodes: optInt(r.episodes, 10000),
    kids: r.kids === true,
    adult: r.adult === true,
    popularity: Math.round(snapNum(r.popularity, 0, 100, 0)),
    hues: [
      Math.round(snapNum(huesRaw[0], 0, 360, 220)),
      Math.round(snapNum(huesRaw[1], 0, 360, 280)),
    ],
    sub: typeof r.sub === "boolean" ? r.sub : undefined,
    dub: typeof r.dub === "boolean" ? r.dub : undefined,
    simulcast: typeof r.simulcast === "boolean" ? r.simulcast : undefined,
    posterUrl,
    backdropUrl,
    trailerKey,
    source: r.source === "tmdb" || r.source === "seed" ? r.source : posterUrl ? "tmdb" : "seed",
  };
}

/** Merge one snapshot into the stored record, capped (oldest evicted). */
export function mergeTitleSnapshots(
  existing: Record<string, Title> | undefined,
  snapshot: Title | null,
  cap: number = MAX_TITLE_SNAPSHOTS,
): Record<string, Title> {
  const out: Record<string, Title> = { ...(existing ?? {}) };
  if (snapshot) {
    delete out[snapshot.id]; // re-insert so it counts as newest
    out[snapshot.id] = snapshot;
  }
  const keys = Object.keys(out);
  for (let i = 0; i < keys.length - cap; i++) delete out[keys[i]];
  return out;
}
