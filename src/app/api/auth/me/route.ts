import { NextResponse } from "next/server";
import { getSessionUser, sessionPayload } from "@/lib/auth";
import { err } from "@/lib/api";
export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getSessionUser();
  if (!user) return err("Not signed in.", 401);
  return NextResponse.json(await sessionPayload(user));
}
