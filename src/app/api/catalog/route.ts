import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { ageFilter } from "@/lib/catalog";
import { getCatalog } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { isResponse, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

// Age-filtered catalog. Kids/teen accounts can never receive adult titles
// from this API, regardless of what the client asks for.
export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);
  let titles = ageFilter(await getCatalog(), mode, data.preferences.maturityCap);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").toLowerCase().trim();
  const type = url.searchParams.get("type");
  const genre = url.searchParams.get("genre");
  if (type && ["movie", "series", "anime"].includes(type)) titles = titles.filter((t) => t.type === type);
  if (genre) titles = titles.filter((t) => t.genres.includes(genre));
  if (q) {
    titles = titles.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.genres.some((g) => g.toLowerCase().includes(q)) ||
        t.cast.some((c) => c.toLowerCase().includes(q)),
    );
  }
  return NextResponse.json({ titles, mode, count: titles.length });
}
