import { NextResponse } from "next/server";
import { issueChallenge, turnstileConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  if (turnstileConfigured()) {
    return NextResponse.json({ mode: "turnstile", siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY });
  }
  const { token, question } = await issueChallenge();
  return NextResponse.json({ mode: "builtin", token, question });
}
