import { NextResponse } from "next/server";
import { effectiveMode } from "@/lib/auth";
import { catalogMode, getPerson } from "@/lib/tmdb";
import { getUserData } from "@/lib/store";
import { err, isResponse, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

// Real biography + filmography for one cast / voice actor (TMDB person).
// Auth-required; filmography is filtered by the viewer's age mode.
export async function GET(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;

  const idParam = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^\d+$/.test(idParam)) return err("Invalid person id.", 400);
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) return err("Invalid person id.", 400);

  if (catalogMode() === "seed") {
    return err("Biographies need the TMDB catalog connection.", 503);
  }

  const data = await getUserData(user.id);
  const mode = effectiveMode(user, data.preferences);
  try {
    const person = await getPerson(id, mode);
    if (!person) return err("Person not found.", 404);
    return NextResponse.json({ person });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    console.error("[AintFlix] TMDB person fetch failed:", msg);
    if (msg.includes("TMDB 404")) return err("Person not found.", 404);
    return err("Could not load this biography right now.", 502);
  }
}
