// Auth, captcha, rate limiting and age-mode helpers. Server-only.
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { getUserById, getUserData, type DbUser } from "./store";
import type { AgeMode, Preferences, PublicUser } from "./types";

export const SESSION_COOKIE = "aintflix_session";
const SESSION_DAYS = 30;

const g = globalThis as unknown as { __aintflixSecret?: Uint8Array; __aintflixNonces?: Map<string, number> };
function secret(): Uint8Array {
  if (process.env.AUTH_SECRET) return new TextEncoder().encode(process.env.AUTH_SECRET);
  if (!g.__aintflixSecret) {
    // Ephemeral per-process secret so zero-config demo works; production must
    // set AUTH_SECRET or sessions reset whenever the server restarts.
    g.__aintflixSecret = randomBytes(48);
    console.warn("[AintFlix] AUTH_SECRET not set — using ephemeral session secret (demo mode).");
  }
  return g.__aintflixSecret;
}

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

export async function setSessionCookie(userId: string): Promise<void> {
  const token = await signSession(userId);
  const jar = await cookies();
  const host = (await headers()).get("host") ?? "";
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Secure everywhere in production except plain-http localhost dev/testing.
    secure: process.env.NODE_ENV === "production" && !/^(localhost|127\.)/.test(host),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export async function getSessionUser(): Promise<DbUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub) return null;
    return await getUserById(payload.sub);
  } catch {
    return null;
  }
}

export function ageFromDob(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split("-").map(Number);
  if (!y || !m || !d) return 0;
  let age = now.getFullYear() - y;
  const beforeBirthday = now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

export function baseAgeMode(age: number): AgeMode {
  if (age < 13) return "kids";
  if (age < 18) return "teen";
  return "adult";
}

/** Effective catalog mode after Kids Mode / maturity cap preferences. */
export function effectiveMode(user: DbUser, prefs: Preferences): AgeMode {
  const base = baseAgeMode(ageFromDob(user.dob));
  if (base === "kids" || prefs.kidsMode || prefs.maturityCap === "kids") return "kids";
  if (base === "teen" || prefs.maturityCap === "teen") return "teen";
  return "adult";
}

export function toPublicUser(u: DbUser): PublicUser {
  const age = ageFromDob(u.dob);
  return { id: u.id, name: u.name, email: u.email, dob: u.dob, age, ageMode: baseAgeMode(age), createdAt: u.createdAt };
}

export async function sessionPayload(user: DbUser) {
  const { dbMode } = await import("./store");
  const { catalogMode } = await import("./tmdb");
  const { emailMode } = await import("./email");
  const data = await getUserData(user.id);
  return {
    user: toPublicUser(user),
    preferences: data.preferences,
    history: data.history,
    watchlist: data.watchlist,
    ratings: data.ratings,
    lists: data.lists,
    titleSnapshots: data.titleSnapshots ?? {},
    dbMode: dbMode(),
    catalogMode: catalogMode(),
    emailMode: emailMode(),
    turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null,
  };
}

// ---------- Validation ----------
export const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.length <= 254;

export function passwordIssues(pw: unknown): string[] {
  if (typeof pw !== "string") return ["Password is required."];
  const issues: string[] = [];
  if (pw.length < 8) issues.push("at least 8 characters");
  if (!/[a-z]/.test(pw)) issues.push("a lowercase letter");
  if (!/[A-Z]/.test(pw)) issues.push("an uppercase letter");
  if (!/[0-9]/.test(pw)) issues.push("a number");
  return issues;
}

export const cleanName = (s: unknown): string =>
  typeof s === "string" ? s.replace(/[<>"'`]/g, "").trim().slice(0, 60) : "";

export function validDob(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const age = ageFromDob(s);
  return age >= 0 && age <= 120 && new Date(s).getTime() <= Date.now();
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

// ---------- Rate limiting (per instance; login lockout is DB-backed) ----------
const rl = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cur = rl.get(key);
  if (!cur || cur.resetAt <= now) {
    rl.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  cur.count += 1;
  if (cur.count > limit) return { ok: false, retryAfterSec: Math.ceil((cur.resetAt - now) / 1000) };
  return { ok: true, retryAfterSec: 0 };
}

// ---------- Captcha: Turnstile when configured, built-in challenge otherwise ----------
export function turnstileConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
}

const WORDS: [string, string][] = [
  ["Type the word STREAM backwards", "maerts"],
  ["How many letters are in the word CINEMA?", "6"],
  ["Type the word POPCORN in lowercase", "popcorn"],
  ["What color do you get mixing blue and yellow? (one word)", "green"],
  ["Type the missing word: movies, series and ____", "anime"],
];

function answerHash(answer: string): string {
  return createHash("sha256").update(answer.trim().toLowerCase()).digest("hex");
}

export async function issueChallenge(): Promise<{ token: string; question: string }> {
  let question: string;
  let answer: string;
  if (randomInt(2) === 0) {
    const a = randomInt(3, 19);
    const b = randomInt(2, 15);
    const plus = randomInt(2) === 0;
    question = `What is ${a} ${plus ? "+" : "−"} ${b}?`;
    answer = String(plus ? a + b : a - b);
  } else {
    [question, answer] = WORDS[randomInt(WORDS.length)];
  }
  const nonce = randomUUID();
  const token = await new SignJWT({ nonce, ah: answerHash(answer) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secret());
  return { token, question };
}

export async function verifyHuman(body: Record<string, unknown>, ip: string): Promise<boolean> {
  // Honeypot: real users never fill the hidden "website" field.
  if (typeof body.website === "string" && body.website.trim() !== "") return false;
  // Timing: forms submitted in under 1.2s are almost certainly bots.
  if (typeof body.formStartedAt === "number" && Date.now() - body.formStartedAt < 1200) return false;

  if (turnstileConfigured()) {
    const token = body.turnstileToken;
    if (typeof token !== "string" || !token) return false;
    try {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: process.env.TURNSTILE_SECRET_KEY!,
          response: token,
          remoteip: ip,
        }),
      });
      const data = (await res.json()) as { success?: boolean };
      return data.success === true;
    } catch {
      return false;
    }
  }

  const token = body.captchaToken;
  const answer = body.captchaAnswer;
  if (typeof token !== "string" || typeof answer !== "string") return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    const nonce = String(payload.nonce ?? "");
    if (!nonce || payload.ah !== answerHash(answer)) return false;
    if (!g.__aintflixNonces) g.__aintflixNonces = new Map();
    const now = Date.now();
    for (const [k, exp] of g.__aintflixNonces) if (exp <= now) g.__aintflixNonces.delete(k);
    if (g.__aintflixNonces.has(nonce)) return false; // single-use
    g.__aintflixNonces.set(nonce, now + 5 * 60_000);
    return true;
  } catch {
    return false;
  }
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newId = () => randomUUID();
