import { NextResponse } from "next/server";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
import type { RatingValue } from "@/lib/types";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const titleId = typeof body.titleId === "string" ? body.titleId.slice(0, 120) : "";
  const value = body.value;
  if (!titleId) return err("titleId is required.");
  if (value !== null && !["love", "like", "notforme"].includes(value as string)) return err("Invalid rating.");
  const data = await getUserData(user.id);
  const ratings = { ...data.ratings };
  if (value === null) delete ratings[titleId];
  else ratings[titleId] = value as RatingValue;
  await saveUserData(user.id, { ratings });
  return NextResponse.json({ ratings });
}
