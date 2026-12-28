import { NextResponse } from "next/server";
import { dbMode } from "@/lib/store";
import { catalogMode } from "@/lib/tmdb";
import { turnstileConfigured } from "@/lib/auth";
import { emailMode } from "@/lib/email";
import { geoHealthField } from "@/lib/geo";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "aintflix",
    database: dbMode(),
    catalog: catalogMode(),
    email: emailMode(),
    captcha: turnstileConfigured() ? "turnstile" : "builtin",
    geo: geoHealthField(),
    time: new Date().toISOString(),
  });
}
