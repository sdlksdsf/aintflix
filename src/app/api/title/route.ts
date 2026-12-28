import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { ageFilter, episodesFor } from "@/lib/catalog";
import { getCatalog, getTitleDetail, type TitleDetail } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { err, isResponse, requireUser } from "@/lib/api";
import type { Title } from "@/lib/types";

export const dynamic = "force-dynamic";

// Real season/episode/cast/certification data for one title.
// Auth-required and age-mode safe: kids/teen accounts never receive
// adult title details, even by guessing an ID.
export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);

  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const season = Math.max(0, Math.min(60, Number(url.searchParams.get("season") ?? 1) || 1));
  if (!id) return err("Missing title id.", 400);

  const catalog = await getCatalog();
  const catalogTitle = catalog.find((t) => t.id === id);

  const seedDetail = (t: Title, source: "seed" | "fallback"): TitleDetail => {
    const episodes = episodesFor(t);
    const counts = new Map<number, number>();
    for (const e of episodes) counts.set(e.season, (counts.get(e.season) ?? 0) + 1);
    return {
      id: t.id,
      source,
      cast: t.cast,
      castDetailed: t.cast.map((name, i) => ({ name, character: "", order: i })),
      certification: t.maturity,
      runtimeMin: t.runtimeMin,
      trailerKey: t.trailerKey,
      totalSeasons: t.type === "movie" ? undefined : t.seasons,
      totalEpisodes: t.type === "movie" ? undefined : t.episodes,
      seasonsList: [...counts.entries()].map(([s, c]) => ({
        season: s,
        name: `Season ${s}`,
        episodeCount: c,
      })),
      episodes: episodes.filter((e) => e.season === season),
      adult: t.adult,
      kids: t.kids,
      synopsis: t.synopsis,
    };
  };

  // Known catalog title: enforce the same age filter as the catalog API.
  if (catalogTitle && ageFilter([catalogTitle], mode, data.preferences.maturityCap).length === 0) {
    return err("This title is not available in your age mode.", 403);
  }

  if (id.startsWith("tmdb-")) {
    try {
      const detail = await getTitleDetail(catalogTitle, id, season);
      if (detail) {
        // Titles found via search may not be in the loaded catalog;
        // gate them on the detail payload's own adult/kids flags.
        if (!catalogTitle) {
          if (mode === "kids" && !detail.kids) return err("This title is not available in Kids Mode.", 403);
          if (mode !== "adult" && detail.adult) return err("This title is 18+ only.", 403);
        }
        return NextResponse.json({ detail });
      }
    } catch (e) {
      console.error("[AintFlix] TMDB detail fetch failed:", e);
      if (catalogTitle) return NextResponse.json({ detail: seedDetail(catalogTitle, "fallback") });
      return err("Could not load title details right now.", 502);
    }
  }

  if (catalogTitle) return NextResponse.json({ detail: seedDetail(catalogTitle, "seed") });
  return err("Title not found.", 404);
}
