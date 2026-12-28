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
  dbMode: "postgres" | "blob" | "memory";
  catalogMode: "tmdb" | "seed";
  emailMode: "resend" | "not-configured";
  turnstileSiteKey: string | null;
}
