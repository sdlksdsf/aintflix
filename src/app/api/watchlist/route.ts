import { NextResponse } from "next/server";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
import { mergeTitleSnapshots, sanitizeTitleSnapshot } from "@/lib/types";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const titleId = typeof body.titleId === "string" ? body.titleId.slice(0, 120) : "";
  if (!titleId) return err("titleId is required.");
  const data = await getUserData(user.id);
  const watchlist = data.watchlist.includes(titleId)
    ? data.watchlist.filter((id) => id !== titleId)
    : [titleId, ...data.watchlist].slice(0, 500);
  // Optional Title snapshot (browse/search finds render later even when
  // not in the loaded catalog). Sanitized server-side; kept on removal,
  // since history/lists may still reference the id.
  const snapshot = sanitizeTitleSnapshot(body.snapshot, titleId);
  const titleSnapshots = mergeTitleSnapshots(data.titleSnapshots, snapshot);
  await saveUserData(user.id, snapshot ? { watchlist, titleSnapshots } : { watchlist });
  return NextResponse.json({ watchlist, titleSnapshots });
}
