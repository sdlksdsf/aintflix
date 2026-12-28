import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { ageFilter, SEED_CATALOG } from "@/lib/catalog";
import { BrowseParamError, browseSeed, parseBrowseParams } from "@/lib/browse";
import { browseTmdb } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { err, isResponse, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

// Paged browse over the full catalog (TMDB discover/search, seed fallback).
// GET /api/browse?type=movie|series|anime|kids|adult|all&genre=<name|All>
//   &sort=popularity|rating|year|az&page=N&year=YYYY&query=&format=film|tv
// -> { titles, page, nextPage, totalPages, totalResults, source }
// Invalid type/sort/format/year -> 400. Page is a global page across
// year buckets, clamped 1..25000 (explicit year/query: TMDB 500 cap).
// Anon -> 401.
// Age rules are enforced in the TMDB plan AND by post-filter here, so a
// kids/teen account can never receive adult titles from this API.
export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;

  let params;
  try {
    params = parseBrowseParams(new URL(req.url).searchParams);
  } catch (e) {
    if (e instanceof BrowseParamError) return err(e.message, 400);
    throw e;
  }

  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);
  const cap = data.preferences.maturityCap;

  let result;
  try {
    result = await browseTmdb(params, mode, cap);
  } catch (e) {
    console.error("[AintFlix] TMDB browse failed, serving seed page:", e);
    result = browseSeed(SEED_CATALOG, params, mode, cap);
  }
  const titles = ageFilter(result.titles, mode, cap);
  return NextResponse.json({ ...result, titles });
}
