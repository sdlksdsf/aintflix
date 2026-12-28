// Explainable recommendation engine (client-safe, pure functions).
// Signals, Netflix-style: what you finished, what you rated love/like/not-for-me,
// your list, onboarding genre picks, recency, plus a popularity/score prior.
// Every recommendation carries a human reason ("Because you watched X").
import type { RatingValue, Title, WatchEntry } from "./types";

export interface Scored {
  title: Title;
  score: number; // raw
  match: number; // 55-99 display %
  reason: string;
}

export function recommend(
  catalog: Title[],
  history: WatchEntry[],
  ratings: Record<string, RatingValue>,
  watchlist: string[],
  favoriteGenres: string[],
  limit = 24,
): Scored[] {
  const byId = new Map(catalog.map((t) => [t.id, t]));
  const genreAffinity = new Map<string, number>();
  const typeAffinity = new Map<string, number>();
  const castAffinity = new Map<string, number>();
  const watchedIds = new Set<string>();
  let strongestSeed: { title: Title; weight: number } | null = null;

  const addAffinity = (t: Title, w: number) => {
    for (const g of t.genres) genreAffinity.set(g, (genreAffinity.get(g) ?? 0) + w);
    typeAffinity.set(t.type, (typeAffinity.get(t.type) ?? 0) + w * 0.6);
    for (const c of t.cast) castAffinity.set(c, (castAffinity.get(c) ?? 0) + w * 0.8);
  };

  const now = Date.now();
  for (const h of history) {
    const t = byId.get(h.titleId);
    if (!t) continue;
    watchedIds.add(t.id);
    const completion = h.durationSec > 0 ? Math.min(1, h.positionSec / h.durationSec) : 0;
    const ageDays = Math.max(0, (now - new Date(h.updatedAt).getTime()) / 86_400_000);
    const recency = Math.exp(-ageDays / 45);
    const w = (0.4 + completion * 1.6 + (h.completed ? 1 : 0)) * (0.5 + recency);
    addAffinity(t, w);
    if (!strongestSeed || w > strongestSeed.weight) strongestSeed = { title: t, weight: w };
  }
  for (const [id, r] of Object.entries(ratings)) {
    const t = byId.get(id);
    if (!t) continue;
    const w = r === "love" ? 3 : r === "like" ? 1.6 : -3.2;
    addAffinity(t, w);
    if (r === "love" && (!strongestSeed || w > strongestSeed.weight)) strongestSeed = { title: t, weight: w };
  }
  for (const id of watchlist) {
    const t = byId.get(id);
    if (t) addAffinity(t, 0.9);
  }
  for (const g of favoriteGenres) genreAffinity.set(g, (genreAffinity.get(g) ?? 0) + 1.4);

  const hasSignal = genreAffinity.size > 0;
  const scored: Scored[] = [];
  for (const t of catalog) {
    if (watchedIds.has(t.id)) continue;
    if (ratings[t.id] === "notforme") continue;
    let s = t.popularity * 0.02 + (t.score - 6.5) * 0.35; // quality/popularity prior
    let bestGenre = "";
    let bestGenreW = 0;
    for (const g of t.genres) {
      const w = genreAffinity.get(g) ?? 0;
      s += w;
      if (w > bestGenreW) {
        bestGenreW = w;
        bestGenre = g;
      }
    }
    s += typeAffinity.get(t.type) ?? 0;
    let sharedCast = "";
    for (const c of t.cast) {
      const w = castAffinity.get(c) ?? 0;
      if (w > 0) {
        s += w;
        if (!sharedCast) sharedCast = c;
      }
    }
    if (watchlist.includes(t.id)) s += 0.5;

    let reason: string;
    if (strongestSeed && t.genres.some((g) => strongestSeed!.title.genres.includes(g))) {
      reason = `Because you watched ${strongestSeed.title.name}`;
    } else if (sharedCast) {
      reason = `Starring ${sharedCast}, from titles you enjoyed`;
    } else if (bestGenre && favoriteGenres.includes(bestGenre)) {
      reason = `You picked ${bestGenre} as a favorite`;
    } else if (bestGenre && bestGenreW > 0.5) {
      reason = `More ${bestGenre} for you`;
    } else if (!hasSignal) {
      reason = "Popular with viewers right now";
    } else {
      reason = "Picked for your taste";
    }
    scored.push({ title: t, score: s, match: 0, reason });
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);
  const max = top[0]?.score ?? 1;
  const min = top[top.length - 1]?.score ?? 0;
  for (const item of top) {
    const norm = max > min ? (item.score - min) / (max - min) : 1;
    item.match = Math.round(72 + norm * 27); // 72-99%
  }
  return top;
}

export function moreLikeThis(catalog: Title[], seed: Title, limit = 12): Title[] {
  return catalog
    .filter((t) => t.id !== seed.id)
    .map((t) => {
      let s = 0;
      for (const g of t.genres) if (seed.genres.includes(g)) s += 2;
      if (t.type === seed.type) s += 1.5;
      for (const c of t.cast) if (seed.cast.includes(c)) s += 2.5;
      s += t.popularity * 0.01;
      return { t, s };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.t);
}
