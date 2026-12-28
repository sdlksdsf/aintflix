import { NextResponse } from "next/server";
import { sha256 } from "@/lib/auth";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
import { DEFAULT_PREFS, type Preferences } from "@/lib/types";
export const dynamic = "force-dynamic";

const ACCENTS = ["#e50914", "#7c3aed", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#f97316", "#e5e5e5"];
const ROWS = DEFAULT_PREFS.rowOrder;

function sanitize(input: Record<string, unknown>, current: Preferences): Preferences {
  const p: Preferences = { ...current };
  if (typeof input.accent === "string" && ACCENTS.includes(input.accent)) p.accent = input.accent;
  if (["dark", "light", "mono"].includes(input.theme as string)) p.theme = input.theme as Preferences["theme"];
  if (Array.isArray(input.rowOrder)) {
    const rows = input.rowOrder.filter((r): r is string => typeof r === "string" && ROWS.includes(r));
    p.rowOrder = [...rows, ...ROWS.filter((r) => !rows.includes(r))];
  }
  if (Array.isArray(input.hiddenRows))
    p.hiddenRows = input.hiddenRows.filter((r): r is string => typeof r === "string" && ROWS.includes(r));
  if (["cozy", "compact"].includes(input.density as string)) p.density = input.density as Preferences["density"];
  if (typeof input.autoplayPreviews === "boolean") p.autoplayPreviews = input.autoplayPreviews;
  if (typeof input.reduceMotion === "boolean") p.reduceMotion = input.reduceMotion;
  if (typeof input.language === "string") p.language = input.language.slice(0, 12);
  if (typeof input.subtitleLanguage === "string") p.subtitleLanguage = input.subtitleLanguage.slice(0, 12);
  if (["S", "M", "L"].includes(input.subtitleSize as string)) p.subtitleSize = input.subtitleSize as Preferences["subtitleSize"];
  if (typeof input.spatialAudio === "boolean") p.spatialAudio = input.spatialAudio;
  if (["auto", "480p", "720p", "1080p", "4K"].includes(input.quality as string))
    p.quality = input.quality as Preferences["quality"];
  if (typeof input.kidsMode === "boolean") p.kidsMode = input.kidsMode;
  if (["all", "teen", "kids"].includes(input.maturityCap as string))
    p.maturityCap = input.maturityCap as Preferences["maturityCap"];
  if (["sub", "dub"].includes(input.animeAudio as string)) p.animeAudio = input.animeAudio as Preferences["animeAudio"];
  if (Array.isArray(input.favoriteGenres))
    p.favoriteGenres = input.favoriteGenres.filter((x): x is string => typeof x === "string").slice(0, 12);
  if (typeof input.onboarded === "boolean") p.onboarded = input.onboarded;
  if (typeof input.kidsPin === "string" && /^\d{4}$/.test(input.kidsPin)) p.kidsPinHash = sha256(input.kidsPin);
  if (input.kidsPin === null) delete p.kidsPinHash;
  return p;
}

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  return NextResponse.json({ preferences: data.preferences });
}

export async function PUT(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const data = await getUserData(user.id);
  // Exiting Kids Mode requires the PIN when one is set.
  if (data.preferences.kidsMode && body.kidsMode === false && data.preferences.kidsPinHash) {
    if (typeof body.pin !== "string" || sha256(body.pin) !== data.preferences.kidsPinHash) {
      return err("Enter the 4-digit Kids PIN to exit Kids Mode.", 403, { pinRequired: true });
    }
  }
  const preferences = sanitize(body, data.preferences);
  await saveUserData(user.id, { preferences });
  return NextResponse.json({ preferences });
}
