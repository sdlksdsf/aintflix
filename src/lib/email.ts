// Email verification via Resend HTTP API (fetch, no SDK dependency).
// Enforcement gate: without RESEND_API_KEY, email cannot be delivered, so
// signup auto-verifies instead of locking everyone out. Adding the key in
// the hosting env turns verification on automatically. Server-only.
import { createHash, randomBytes, timingSafeEqual } from "crypto";

export function emailMode(): "resend" | "not-configured" {
  return process.env.RESEND_API_KEY ? "resend" : "not-configured";
}
export const emailConfigured = () => emailMode() === "resend";

export const VERIFICATION_TTL_MS = 24 * 3600_000;

export function createVerificationToken(): { token: string; hash: string; expiresAt: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS).toISOString() };
}
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
export function tokenMatches(token: string, storedHash: string | null | undefined): boolean {
  if (!token || !storedHash) return false;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function tokenExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return true;
  const t = new Date(expiresAt).getTime();
  return Number.isNaN(t) || t <= now;
}

export function siteOrigin(req?: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (req) {
    try { return new URL(req.url).origin; } catch { /* fall through */ }
  }
  return "https://aintflix-app.vercel.app";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export async function sendVerificationEmail(opts: {
  to: string; name: string; token: string; origin: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!emailConfigured()) return { sent: false, reason: "not-configured" };
  const link = `${opts.origin}/verify?token=${encodeURIComponent(opts.token)}`;
  const from = process.env.EMAIL_FROM || "AintFlix <onboarding@resend.dev>";
  const html = `<!doctype html><html><body style="margin:0;background:#0b0b10;font-family:Arial,Helvetica,sans-serif;color:#f5f5f7">
<div style="max-width:520px;margin:0 auto;padding:40px 24px">
<div style="font-size:34px;font-weight:900;color:#e50914">Aint<span style="color:#fff">Flix</span></div>
<h1 style="font-size:24px;margin:28px 0 10px">Verify your email, ${esc(opts.name)}</h1>
<p style="color:#c9c9d1;line-height:1.6">Tap the button below to confirm this email address and enter AintFlix. The link expires in 24 hours and can be used once.</p>
<p style="margin:28px 0"><a href="${link}" style="background:#e50914;color:#fff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:8px;display:inline-block">Verify my email</a></p>
<p style="color:#8a8a95;font-size:13px;line-height:1.6">If the button doesn't work, open this link:<br><a href="${link}" style="color:#ff6b73;word-break:break-all">${link}</a></p>
<p style="color:#8a8a95;font-size:13px">Didn't create an AintFlix account? You can ignore this email.</p>
</div></body></html>`;
  const text = `Verify your email, ${opts.name}\n\nOpen this link to confirm your email and enter AintFlix (expires in 24 hours, single use):\n${link}\n\nDidn't create an AintFlix account? Ignore this email.`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [opts.to], subject: "Verify your email — AintFlix", html, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error("[AintFlix] Verification email send failed with status", res.status);
      return { sent: false, reason: `resend-${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[AintFlix] Verification email send error:", err instanceof Error ? err.message : err);
    return { sent: false, reason: "network" };
  }
}
