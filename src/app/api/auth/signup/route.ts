import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { cleanName, clientIp, isEmail, newId, passwordIssues, rateLimit, setSessionCookie, sessionPayload, validDob, verifyHuman } from "@/lib/auth";
import { createUser, getUserByEmail } from "@/lib/store";
import { createVerificationToken, emailConfigured, sendVerificationEmail, siteOrigin } from "@/lib/email";
import { err, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`signup:${ip}`, 10, 15 * 60_000).ok) return err("Too many attempts. Please wait a few minutes.", 429);
  const body = await readJson(req);
  if (!(await verifyHuman(body, ip))) return err("Human verification failed. Please try the challenge again.", 400);

  const name = cleanName(body.name);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2) return err("Please enter your name.");
  if (!isEmail(email)) return err("Please enter a valid email address.");
  const issues = passwordIssues(password);
  if (issues.length) return err(`Password needs ${issues.join(", ")}.`);
  if (!validDob(body.dob)) return err("Please enter a valid date of birth.");
  if (body.agree !== true) return err("Please agree to the Terms of Service and Privacy Policy.");

  const existing = await getUserByEmail(email);
  if (existing) {
    if (emailConfigured() && existing.emailVerified === false)
      return err("This email is registered but not verified yet. Check your inbox or resend the verification email.", 409, { code: "email_unverified", email });
    return err("An account with this email already exists. Try signing in.", 409);
  }

  const verify = emailConfigured() ? createVerificationToken() : null;
  const user = {
    id: newId(),
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    dob: body.dob as string,
    createdAt: new Date().toISOString(),
    // No email provider configured -> cannot deliver verification, so
    // auto-verify rather than locking everyone out. Adding RESEND_API_KEY
    // turns enforcement on automatically for new signups.
    emailVerified: !verify,
    verificationTokenHash: verify?.hash ?? null,
    verificationExpiresAt: verify?.expiresAt ?? null,
    verificationSentAt: verify ? new Date().toISOString() : null,
  };
  await createUser(user);
  if (verify) {
    const sent = await sendVerificationEmail({ to: email, name, token: verify.token, origin: siteOrigin(req) });
    return NextResponse.json(
      {
        verificationRequired: true,
        email,
        emailSent: sent.sent,
        message: sent.sent
          ? "Account created. We sent a verification email — open the link in it to enter AintFlix."
          : "Account created, but the verification email could not be sent. Use Resend below to try again.",
      },
      { status: 201 },
    );
  }
  await setSessionCookie(user.id);
  return NextResponse.json(await sessionPayload(user), { status: 201 });
}
