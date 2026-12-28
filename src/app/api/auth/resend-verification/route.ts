import { NextResponse } from "next/server";
import { clientIp, isEmail, rateLimit } from "@/lib/auth";
import { getUserByEmail, updateUser } from "@/lib/store";
import { createVerificationToken, emailConfigured, sendVerificationEmail, siteOrigin } from "@/lib/email";
import { err, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";
const GENERIC = "If that email has an unverified AintFlix account, a new verification link is on its way.";

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`resend:${ip}`, 10, 15 * 60_000).ok)
    return err("Too many attempts. Please wait a few minutes.", 429);
  const body = await readJson(req);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  // Generic response always: never reveal whether an account exists.
  if (!isEmail(email) || !emailConfigured()) return NextResponse.json({ ok: true, message: GENERIC });
  if (!rateLimit(`resend-email:${email}`, 5, 60 * 60_000).ok)
    return NextResponse.json({ ok: true, message: GENERIC });

  const user = await getUserByEmail(email);
  if (user && user.emailVerified === false) {
    const last = user.verificationSentAt ? new Date(user.verificationSentAt).getTime() : 0;
    if (Date.now() - last >= 60_000) {
      const verify = createVerificationToken(); // new token invalidates the old one
      await updateUser(user.id, {
        verificationTokenHash: verify.hash,
        verificationExpiresAt: verify.expiresAt,
        verificationSentAt: new Date().toISOString(),
      });
      await sendVerificationEmail({ to: email, name: user.name, token: verify.token, origin: siteOrigin(req) });
    }
  }
  return NextResponse.json({ ok: true, message: GENERIC });
}
