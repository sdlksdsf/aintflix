import { NextResponse } from "next/server";
import { getSessionUser } from "./auth";
import type { DbUser } from "./store";

export const err = (message: string, status = 400, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: message, ...extra }, { status });

export async function requireUser(): Promise<DbUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return err("Please sign in to continue.", 401);
  return user;
}
export const isResponse = (v: DbUser | NextResponse): v is NextResponse => v instanceof NextResponse;

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
