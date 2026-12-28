import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/auth";
import { getUserByVerificationTokenHash, updateUser } from "@/lib/store";
import { hashToken, tokenExpired, tokenMatches } from "@/lib/email";
import { err, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

async function verify(token: string) {
  if (!token || token.length > 200) return err("This verification link is invalid.", 400, { code: "invalid_token" });
  const user = await getUserByVerificationTokenHash(hashToken(token));
  if (!user || !tokenMatches(token, user.verificationTokenHash))
    return err("This verification link is invalid or has already been used.", 400, { code: "invalid_token" });
  if (user.emailVerified)
    return NextResponse.json({ ok: true, alreadyVerified: true, message: "Your email is already verified. You can sign in." });
  if (tokenExpired(user.verificationExpiresAt))
    return err("This verification link has expired. Request a new one below.", 410, { code: "expired_token", email: user.email });
  await updateUser(user.id, {
    emailVerified: true,
    verificationTokenHash: null,
    verificationExpiresAt: null,
    verificationSentAt: null,
  });
  return NextResponse.json({ ok: true, message: "Email verified. You can now sign in to AintFlix." });
}

export async function GET(req: Request) {
  if (!rateLimit(`verify:${clientIp(req)}`, 30, 15 * 60_000).ok)
    return err("Too many attempts. Please wait a few minutes.", 429);
  return verify(new URL(req.url).searchParams.get("token") ?? "");
}

export async function POST(req: Request) {
  if (!rateLimit(`verify:${clientIp(req)}`, 30, 15 * 60_000).ok)
    return err("Too many attempts. Please wait a few minutes.", 429);
  const body = await readJson(req);
  return verify(typeof body.token === "string" ? body.token : "");
}
