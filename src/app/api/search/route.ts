import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { ageFilter } from "@/lib/catalog";
import { getCatalog, searchTmdb } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { isResponse, requireUser } from "@/lib/api";
import type { Title } from "@/lib/types";

export const dynamic = "force-dynamic";

// Search the loaded catalog + TMDB itself (so results reach beyond the
// 1000+ loaded titles). Always age-filtered server-side.
export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ titles: [], count: 0 });
  const needle = q.toLowerCase();

  const catalog = await getCatalog();
  const local = catalog.filter(
    (t) =>
      t.name.toLowerCase().includes(needle) ||
      t.genres.some((g) => g.toLowerCase().includes(needle)) ||
      t.cast.some((c) => c.toLowerCase().includes(needle)),
  );

  let remote: Title[] = [];
  try {
    remote = await searchTmdb(q);
  } catch (e) {
    console.error("[AintFlix] TMDB search failed, local results only:", e);
  }

  const seen = new Set<string>();
  const merged: Title[] = [];
  for (const t of [...local, ...remote]) {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      merged.push(t);
    }
  }
  const titles = ageFilter(merged, mode, data.preferences.maturityCap)
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, 80);
  return NextResponse.json({ titles, count: titles.length });
}
