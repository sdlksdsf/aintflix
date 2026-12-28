// Pure cast / voice-cast / person-biography mappers (TMDB payload -> domain).
// Dependency-free so they can be unit-tested with mock payloads offline.
// Attribution: This product uses the TMDB API but is not endorsed or certified by TMDB.
import type { AgeMode, CastMember, FilmographyCredit, PersonDetail } from "./types";

export interface TmdbCastCredit {
  id?: number;
  name: string;
  character?: string;
  profile_path?: string | null;
  known_for_department?: string;
  order?: number;
}

/** Strip TMDB's "(voice)" suffix into a flag (anime voice roles). */
export function splitVoice(character?: string): { character: string; isVoice: boolean } {
  const raw = (character ?? "").trim();
  const isVoice = /\(voice\)\s*$/i.test(raw);
  return { character: raw.replace(/\s*\(voice\)\s*$/i, "").trim(), isVoice };
}

/** Pure cast mapper (exported for offline mock-payload verification). */
export function mapCastDetailed(
  cast: TmdbCastCredit[] | undefined,
  limit = 18,
): CastMember[] {
  const seen = new Set<string>();
  const out: CastMember[] = [];
  for (const c of [...(cast ?? [])].sort((a, b) => (a.order ?? 99) - (b.order ?? 99))) {
    if (!c.name?.trim()) continue;
    const key = c.id ? `id:${c.id}` : `name:${c.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { character, isVoice } = splitVoice(c.character);
    out.push({
      id: c.id,
      name: c.name.trim(),
      character,
      profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
      knownForDepartment: c.known_for_department,
      order: c.order ?? out.length,
      isVoice: isVoice || undefined,
    });
    if (out.length >= limit) break;
  }
  return out;
}


export interface TmdbPersonPayload {
  id: number;
  name?: string;
  biography?: string;
  birthday?: string | null;
  deathday?: string | null;
  place_of_birth?: string | null;
  known_for_department?: string;
  profile_path?: string | null;
  popularity?: number;
  also_known_as?: string[];
  combined_credits?: {
    cast?: {
      id: number;
      media_type?: string;
      title?: string;
      name?: string;
      character?: string;
      poster_path?: string | null;
      release_date?: string;
      first_air_date?: string;
      genre_ids?: number[];
      adult?: boolean;
      vote_average?: number;
      popularity?: number;
    }[];
  };
}

/** Age-safety for filmography credits (same rules as catalog mapping). */
function creditAllowed(genreIds: number[], adult: boolean, mode: AgeMode): boolean {
  if (mode === "adult") return true;
  if (adult) return false;
  if (mode === "teen") return true;
  // kids: strictly family/kids genres, never horror/thriller/crime
  return (
    (genreIds.includes(10751) || genreIds.includes(10762)) &&
    !genreIds.some((id) => [27, 53, 80].includes(id))
  );
}

const NON_SCRIPTED_GENRES = new Set([10767, 10763, 10764]); // Talk, News, Reality
const NON_SCRIPTED_CHARACTER =
  /^(self|himself|herself|themselves|guest|special guest|host|co-host|cohost|presenter|interviewee|contestant|judge|panelist)\b/i;

/**
 * Talk-show / news / reality appearances (character "Self", "Guest", host…)
 * are not acting roles. They stay in the filmography but sort after every
 * scripted acting/voice credit, so Known For leads with real work
 * (Breaking Bad) instead of late-night appearances (Tonight Show/Conan).
 */
export function isScriptedCredit(character: string, genreIds: number[] = []): boolean {
  if (genreIds.some((id) => NON_SCRIPTED_GENRES.has(id))) return false;
  if (NON_SCRIPTED_CHARACTER.test(character.trim())) return false;
  return true;
}

/** Pure person mapper (exported for offline mock-payload verification). */
export function mapPersonPayload(payload: TmdbPersonPayload, mode: AgeMode): PersonDetail {
  const byTitle = new Map<string, FilmographyCredit & { scripted: boolean }>();
  for (const c of payload.combined_credits?.cast ?? []) {
    if (c.media_type !== "movie" && c.media_type !== "tv") continue;
    const name = (c.title ?? c.name ?? "").trim();
    if (!name || !c.id) continue;
    if (!creditAllowed(c.genre_ids ?? [], Boolean(c.adult), mode)) continue;
    const kind = c.media_type;
    const titleId = `tmdb-${kind}-${c.id}`;
    const { character, isVoice } = splitVoice(c.character);
    const year = Number((c.release_date ?? c.first_air_date ?? "").slice(0, 4)) || undefined;
    const credit: FilmographyCredit & { scripted: boolean } = {
      scripted: isScriptedCredit(character, c.genre_ids ?? []),
      titleId,
      tmdbId: c.id,
      kind,
      name,
      year,
      character,
      isVoice: isVoice || undefined,
      posterUrl: c.poster_path ? `https://image.tmdb.org/t/p/w342${c.poster_path}` : undefined,
      score: c.vote_average ? Math.round(c.vote_average * 10) / 10 : undefined,
      popularity: c.popularity ?? 0,
    };
    const existing = byTitle.get(titleId);
    // Same title, multiple roles: keep the most prominent credit, merge
    // distinct character names so voice roles aren't lost. A scripted role
    // upgrades a Self/guest credit for the same title.
    if (!existing) byTitle.set(titleId, credit);
    else {
      if (credit.scripted && !existing.scripted) {
        existing.scripted = true;
        existing.character = character || existing.character;
        existing.isVoice = credit.isVoice || existing.isVoice;
      } else if (character && existing.character && !existing.character.includes(character)) {
        existing.character = `${existing.character} / ${character}`;
        existing.isVoice = existing.isVoice || credit.isVoice;
      } else if (character && !existing.character) {
        existing.character = character;
        existing.isVoice = credit.isVoice;
      }
      existing.popularity = Math.max(existing.popularity, credit.popularity);
    }
  }
  // Scripted acting/voice first (by popularity), then talk/news/reality
  // appearances (by popularity). If everything is non-scripted, list is
  // simply popularity-ordered — never emptied by the deprioritization.
  const filmography = [...byTitle.values()]
    .sort((a, b) =>
      a.scripted === b.scripted
        ? b.popularity - a.popularity
        : a.scripted
          ? -1
          : 1,
    )
    .slice(0, 24)
    .map(({ scripted: _scripted, ...credit }) => credit);
  return {
    id: payload.id,
    name: payload.name?.trim() || "Unknown",
    biography: payload.biography?.trim() || "",
    birthday: payload.birthday ?? undefined,
    deathday: payload.deathday ?? undefined,
    placeOfBirth: payload.place_of_birth?.trim() || undefined,
    knownForDepartment: payload.known_for_department,
    profileUrl: payload.profile_path
      ? `https://image.tmdb.org/t/p/w500${payload.profile_path}`
      : undefined,
    popularity: payload.popularity ?? 0,
    alsoKnownAs: (payload.also_known_as ?? []).filter(Boolean).slice(0, 6),
    filmography,
  };
}

