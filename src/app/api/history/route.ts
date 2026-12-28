import { NextResponse } from "next/server";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
import { mergeTitleSnapshots, sanitizeTitleSnapshot, type WatchEntry } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  return NextResponse.json({ history: data.history, titleSnapshots: data.titleSnapshots ?? {} });
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const titleId = typeof body.titleId === "string" ? body.titleId.slice(0, 120) : "";
  if (!titleId) return err("titleId is required.");
  const positionSec = Math.max(0, Number(body.positionSec) || 0);
  const durationSec = Math.max(0, Number(body.durationSec) || 0);
  const entry: WatchEntry = {
    titleId,
    positionSec,
    durationSec,
    episodeLabel: typeof body.episodeLabel === "string" ? body.episodeLabel.slice(0, 40) : undefined,
    updatedAt: new Date().toISOString(),
    completed: durationSec > 0 && positionSec / durationSec >= 0.92,
  };
  const data = await getUserData(user.id);
  const history = [entry, ...data.history.filter((h) => h.titleId !== titleId)].slice(0, 300);
  const snapshot = sanitizeTitleSnapshot(body.snapshot, titleId);
  const titleSnapshots = mergeTitleSnapshots(data.titleSnapshots, snapshot);
  await saveUserData(user.id, snapshot ? { history, titleSnapshots } : { history });
  return NextResponse.json({ history, titleSnapshots });
}

export async function DELETE(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const titleId = new URL(req.url).searchParams.get("titleId");
  const data = await getUserData(user.id);
  const history = titleId ? data.history.filter((h) => h.titleId !== titleId) : [];
  await saveUserData(user.id, { history });
  // Snapshots are kept: watchlist/lists may still reference the id.
  return NextResponse.json({ history, titleSnapshots: data.titleSnapshots ?? {} });
}
