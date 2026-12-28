import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { ageFilter, SEED_CATALOG } from "@/lib/catalog";
import { parseSearchParams, searchSeed } from "@/lib/browse";
import { catalogMode, getCatalog, searchTmdbPage } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { isResponse, requireUser } from "@/lib/api";
import type { Title } from "@/lib/types";

export const dynamic = "force-dynamic";

// Paged search. GET /api/search?q=&page=N
// -> { titles, count, page, nextPage, totalPages, totalResults, source }
// Page 1 merges loaded-catalog matches (name/genre/cast, so genre and cast
// searches work) ahead of TMDB /search/multi results, deduped; later pages
// are pure TMDB pages. totalResults is TMDB's total (local extras on page 1
// are not counted in it; seed mode reports the seed total). Always
// age-filtered server-side. Anon -> 401.
const MAX_LOCAL_EXTRAS = 40;

export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);
  const cap = data.preferences.maturityCap;

  const { q, page } = parseSearchParams(new URL(req.url).searchParams);
  if (q.length < 2) {
    return NextResponse.json({
      titles: [], count: 0, page, nextPage: null,
      totalPages: 0, totalResults: 0, source: catalogMode(),
    });
  }

  let result;
  try {
    result = await searchTmdbPage(q, page, mode, cap);
  } catch (e) {
    console.error("[AintFlix] TMDB search failed, serving seed page:", e);
    result = searchSeed(SEED_CATALOG, q, page, mode, cap);
  }

  let titles = result.titles;
  if (page === 1 && result.source === "tmdb") {
    const needle = q.toLowerCase();
    const local = ageFilter(await getCatalog(), mode, cap)
      .filter(
        (t) =>
          t.name.toLowerCase().includes(needle) ||
          t.genres.some((g) => g.toLowerCase().includes(needle)) ||
          t.cast.some((c) => c.toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, MAX_LOCAL_EXTRAS);
    const seen = new Set<string>();
    const merged: Title[] = [];
    for (const t of [...local, ...titles]) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        merged.push(t);
      }
    }
    titles = merged;
  }

  titles = ageFilter(titles, mode, cap);
  return NextResponse.json({ ...result, titles, count: titles.length });
}
