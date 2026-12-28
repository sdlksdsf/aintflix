"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function VerifyInner() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"checking" | "ok" | "error">("checking");
  const [message, setMessage] = useState("Verifying your email…");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setState("ok");
          setMessage(data.message ?? "Email verified. You can now sign in to AintFlix.");
        } else {
          setState("error");
          setMessage(data.error ?? "This verification link is invalid or has expired.");
          if (typeof data.email === "string") setEmail(data.email);
        }
      } catch {
        setState("error");
        setMessage("Could not reach AintFlix. Check your connection and try the link again.");
      }
    })();
  }, [token]);

  const resend = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(data.message ?? data.error ?? "If that email has an unverified account, a new link is on its way.");
    } catch {
      setNotice("Could not send right now. Please try again in a minute.");
    }
    setBusy(false);
  };

  return (
    <div className="auth-wrap">
      <div className="auth-shade" aria-hidden />
      <div className="auth-card" style={{ position: "relative", zIndex: 1 }}>
        <span className="logo">
          Aint<span>Flix</span>
        </span>
        <h1 style={{ fontSize: 24, margin: "18px 0 8px" }}>
          {state === "checking" ? "Verifying…" : state === "ok" ? "✅ Email verified" : "Link problem"}
        </h1>
        <p className="auth-tag">{message}</p>
        {state === "ok" && (
          <Link href="/" className="btn btn-accent btn-wide" style={{ display: "inline-block", textAlign: "center" }}>
            Sign in to AintFlix
          </Link>
        )}
        {state === "error" && (
          <form onSubmit={resend}>
            <div className="field">
              <label htmlFor="af-verify-email">Email</label>
              <input
                id="af-verify-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>
            <button className="btn btn-accent btn-wide" disabled={busy} type="submit">
              {busy ? "Sending…" : "Resend verification email"}
            </button>
            {notice && <p className="hint" role="status" style={{ marginTop: 12 }}>{notice}</p>}
            <p className="auth-alt">
              Already verified? <Link href="/">Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={null}>
      <VerifyInner />
    </Suspense>
  );
}
