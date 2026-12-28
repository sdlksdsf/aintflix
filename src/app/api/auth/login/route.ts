import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { clientIp, isEmail, rateLimit, setSessionCookie, sessionPayload, verifyHuman } from "@/lib/auth";
import { getAttempts, getUserByEmail, setAttempts } from "@/lib/store";
import { err, readJson } from "@/lib/api";
import { emailConfigured } from "@/lib/email";

export const dynamic = "force-dynamic";
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`login:${ip}`, 30, 15 * 60_000).ok) return err("Too many attempts. Please wait a few minutes.", 429);
  const body = await readJson(req);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isEmail(email) || !password) return err("Enter your email and password.");
  if (!(await verifyHuman(body, ip))) return err("Human verification failed. Please try the challenge again.", 400);

  const key = `${email}|${ip}`;
  const attempts = await getAttempts(key);
  if (attempts.lockedUntil && new Date(attempts.lockedUntil).getTime() > Date.now()) {
    const mins = Math.ceil((new Date(attempts.lockedUntil).getTime() - Date.now()) / 60_000);
    return err(`Account temporarily locked after too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, 423, { lockedMinutes: mins });
  }

  const user = await getUserByEmail(email);
  // Always run bcrypt to avoid timing-based user enumeration.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
  if (!user || !ok) {
    const count = attempts.count + 1;
    const locked = count >= MAX_FAILURES;
    await setAttempts(key, { count: locked ? 0 : count, lockedUntil: locked ? new Date(Date.now() + LOCK_MS).toISOString() : null });
    if (locked) return err("Too many failed attempts. This account is locked for 15 minutes.", 423, { lockedMinutes: 15 });
    return err(`Invalid email or password. ${MAX_FAILURES - count} attempt${MAX_FAILURES - count === 1 ? "" : "s"} remaining before lockout.`, 401);
  }

  if (emailConfigured() && user.emailVerified === false) {
    await setAttempts(key, { count: 0, lockedUntil: null });
    return err("Please verify your email before signing in. Check your inbox, or resend the verification email.", 403, {
      code: "email_unverified",
      email,
    });
  }
  await setAttempts(key, { count: 0, lockedUntil: null });
  await setSessionCookie(user.id);
  return NextResponse.json(await sessionPayload(user));
}
