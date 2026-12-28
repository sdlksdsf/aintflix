import { NextResponse } from "next/server";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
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
  await saveUserData(user.id, { watchlist });
  return NextResponse.json({ watchlist });
}
