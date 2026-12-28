"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DEFAULT_PREFS, type CustomList, type Preferences, type RatingValue, type CastMember, type FilmographyCredit, type SessionPayload, type Title, type WatchEntry } from "@/lib/types";
import { ALL_GENRES, episodesFor } from "@/lib/catalog";
import { moreLikeThis, recommend } from "@/lib/recommend";
import {
  Art,
  Card,
  LoadMoreBar,
  PagedError,
  Row,
  SkeletonGrid,
  durationLabel,
  fmtCount,
  fmtTime,
  sanitizeTitleSnapshots,
  sanitizeTitles,
  titleSnapshotsOf,
  useServerPaged,
  type CardHandlers,
  type ServerPaged,
  type SessionWithSnapshots,
} from "./ui";
import Player from "./Player";
import AnimeHub from "./AnimeHub";
import { CastRow, PersonView } from "./CastPerson";

export type View = "home" | "movies" | "series" | "anime" | "kids" | "adult" | "search" | "mylist" | "history" | "settings";

const api = async (path: string, init?: RequestInit) => {
  const res = await fetch(path, { headers: { "content-type": "application/json" }, ...init });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
};

/* Defensive normalization: a partial/old session or catalog payload (e.g.
   saved before a feature shipped) must never crash the logged-in UI. */
function normalizeSession(data: unknown): SessionPayload | null {
  const d = data as Partial<SessionWithSnapshots> | null;
  if (!d || !d.user) return null;
  const out: SessionWithSnapshots = {
    ...(d as SessionPayload),
    preferences: { ...DEFAULT_PREFS, ...(d.preferences ?? {}) },
    history: Array.isArray(d.history) ? d.history.filter((h) => h && typeof h.titleId === "string") : [],
    watchlist: Array.isArray(d.watchlist) ? d.watchlist.filter((x) => typeof x === "string") : [],
    ratings: d.ratings && typeof d.ratings === "object" ? d.ratings : {},
    lists: Array.isArray(d.lists)
      ? d.lists.filter(Boolean).map((l) => ({ ...l, titleIds: Array.isArray(l.titleIds) ? l.titleIds : [] }))
      : [],
    titleSnapshots: sanitizeTitleSnapshots(d.titleSnapshots),
  };
  return out;
}

/**
 * Merge titleSnapshots returned by watchlist/lists/history mutations (plus an
 * optional locally-known title) into the session. Returns the same session
 * object when nothing new arrived, so frequent progress saves don't re-render.
 */
function withSnapshots(
  s: SessionPayload,
  data: Record<string, unknown> | null | undefined,
  local?: Title,
): SessionPayload {
  const incoming = sanitizeTitleSnapshots(data?.titleSnapshots);
  if (local && !incoming[local.id]) incoming[local.id] = local;
  const current = titleSnapshotsOf(s);
  const fresh = Object.entries(incoming).filter(([id]) => !current[id]);
  if (!fresh.length) return s;
  const next: SessionWithSnapshots = {
    ...s,
    titleSnapshots: { ...current, ...Object.fromEntries(fresh) },
  };
  return next;
}

const ROW_LABELS: Record<string, string> = {
  continue: "Continue Watching",
  top10: "Top 10 Today",
  trending: "Trending Now",
  recommended: "Recommended For You",
  movies: "Movies",
  series: "Series",
  anime: "Anime",
  kids: "Kids & Family",
  new: "New & Popular",
};
const ACCENTS = ["#e50914", "#7c3aed", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#f97316", "#e5e5e5"];
const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL || "";

/* ---------------- Captcha ---------------- */
function Captcha({
  onChange,
  refreshKey,
}: {
  onChange: (payload: Record<string, unknown>) => void;
  refreshKey: number;
}) {
  const [mode, setMode] = useState<"loading" | "builtin" | "turnstile">("loading");
  const [question, setQuestion] = useState("");
  const [token, setToken] = useState("");
  const [answer, setAnswer] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setMode("loading");
    setAnswer("");
    const { data } = await api("/api/captcha");
    if (data.mode === "turnstile") {
      setMode("turnstile");
      const w = window as unknown as {
        turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => void };
        __afTurnstile?: (t: string) => void;
      };
      w.__afTurnstile = (t: string) => onChange({ turnstileToken: t });
      const render = () => {
        if (boxRef.current && w.turnstile) {
          boxRef.current.innerHTML = "";
          w.turnstile.render(boxRef.current, { sitekey: data.siteKey, callback: "__afTurnstile", theme: "dark" });
        }
      };
      if (w.turnstile) render();
      else {
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.onload = render;
        document.head.appendChild(s);
      }
    } else {
      setMode("builtin");
      setQuestion(data.question ?? "");
      setToken(data.token ?? "");
      onChange({ captchaToken: data.token ?? "", captchaAnswer: "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (mode === "turnstile")
    return (
      <div className="captcha-box">
        <b>Verify you are human</b>
        <div ref={boxRef} style={{ marginTop: 12 }} />
      </div>
    );
  return (
    <div className="captcha-box">
      <b>🤖 Human check — {mode === "loading" ? "loading…" : question}</b>
      <div className="row">
        <input
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            onChange({ captchaToken: token, captchaAnswer: e.target.value });
          }}
          placeholder="Your answer"
          aria-label="Human check answer"
          autoComplete="off"
        />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
          ↻ New
        </button>
      </div>
    </div>
  );
}

/* ---------------- Auth ---------------- */
function AuthScreen({ onAuthed }: { onAuthed: (s: SessionPayload) => void }) {
  const [tab, setTab] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [agree, setAgree] = useState(false);
  const [website, setWebsite] = useState("");
  const [captcha, setCaptcha] = useState<Record<string, unknown>>({});
  const [captchaKey, setCaptchaKey] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyPending, setVerifyPending] = useState("");
  const [notice, setNotice] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const resendVerification = async (target: string) => {
    if (!target || resendIn > 0) return;
    setNotice("");
    const { data } = await api("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email: target }),
    });
    setNotice(data.message ?? "If that email has an unverified account, a new verification link is on its way.");
    setResendIn(60);
  };

  const strength = useMemo(() => {
    let s = 0;
    if (password.length >= 8) s++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) s++;
    if (/[0-9]/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password) || password.length >= 14) s++;
    return s;
  }, [password]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (tab === "up" && !agree) {
      setError("Please agree to the Terms of Service and Privacy Policy to create your account.");
      return;
    }
    setBusy(true);
    const body =
      tab === "up"
        ? { name, email, password, dob, agree, website, formStartedAt: startedAt.current, ...captcha }
        : { email, password, website, formStartedAt: startedAt.current, ...captcha };
    const { ok, data } = await api(tab === "up" ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!ok) {
      setError(data.error ?? "Something went wrong. Please try again.");
      if (data.code === "email_unverified") setVerifyPending(data.email ?? email);
      setCaptchaKey((k) => k + 1);
      startedAt.current = Date.now() - 2000;
      return;
    }
    if (data.verificationRequired) {
      setVerifyPending(data.email ?? email);
      setNotice(data.message ?? "We sent a verification email — open the link in it to enter AintFlix.");
      setResendIn(60);
      return;
    }
    onAuthed(data as SessionPayload);
  };

  if (verifyPending) {
    return (
      <div className="auth-wrap">
        <div className="auth-shade" aria-hidden />
        <div className="auth-card" style={{ position: "relative", zIndex: 1 }}>
          <span className="logo">
            Aint<span>Flix</span>
          </span>
          <h1 style={{ fontSize: 24, margin: "18px 0 8px" }}>📧 Verify your email</h1>
          <p className="auth-tag">
            We sent a verification link to <b>{verifyPending}</b>. Open it to confirm your email and enter AintFlix.
            The link expires in 24 hours. Check spam/promotions if you don&apos;t see it.
          </p>
          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && <p className="hint" role="status">{notice}</p>}
          <button
            type="button"
            className="btn btn-accent btn-wide"
            disabled={resendIn > 0}
            onClick={() => void resendVerification(verifyPending)}
          >
            {resendIn > 0 ? `Resend email in ${resendIn}s` : "Resend verification email"}
          </button>
          <p className="auth-alt">
            Already verified?{" "}
            <button type="button" className="linklike" onClick={() => { setVerifyPending(""); setTab("in"); setError(""); setNotice(""); }}>
              Sign in
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <div className="auth-bg" aria-hidden>
        {Array.from({ length: 36 }).map((_, i) => (
          <i
            key={i}
            style={{
              background: `linear-gradient(150deg, hsl(${(i * 53) % 360} 78% 36%), hsl(${(i * 53 + 80) % 360} 85% 15%))`,
            }}
          />
        ))}
      </div>
      <div className="auth-shade" aria-hidden />
      <form className="auth-card" onSubmit={submit} noValidate>
        <span className="logo">
          Aint<span>Flix</span>
        </span>
        <p className="auth-tag">
          Movies, series &amp; anime — picked for you, on every device.
          <br />
          Unlimited previews. Smart recommendations. Zero boredom.
        </p>
        <div className="auth-tabs" role="tablist">
          <button type="button" className={tab === "in" ? "on" : ""} onClick={() => setTab("in")}>
            Sign In
          </button>
          <button type="button" className={tab === "up" ? "on" : ""} onClick={() => setTab("up")}>
            Create Account
          </button>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {tab === "up" && (
          <div className="field">
            <label htmlFor="af-name">Your name</label>
            <input id="af-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivera" autoComplete="name" />
          </div>
        )}
        <div className="field">
          <label htmlFor="af-email">Email</label>
          <input
            id="af-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
        <div className="field">
          <label htmlFor="af-password">Password</label>
          <input
            id="af-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={tab === "up" ? "8+ chars, upper, lower, number" : "Your password"}
            autoComplete={tab === "up" ? "new-password" : "current-password"}
          />
          {tab === "up" && password && (
            <>
              <div className="strength">
                <i
                  style={{
                    width: `${strength * 25}%`,
                    background: ["#e50914", "#f97316", "#f5c518", "#46d369"][strength - 1] ?? "#e50914",
                  }}
                />
              </div>
              <p className="hint">{["Too weak", "Getting there", "Good", "Strong"][strength - 1] ?? "Too weak"}</p>
            </>
          )}
        </div>
        {tab === "up" && (
          <div className="field">
            <label htmlFor="af-dob">Date of birth</label>
            <input id="af-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
            <p className="hint">
              Your age sets your catalog: under 13 gets Kids only, 13–17 skips mature titles, 18+ unlocks everything.
              You can change it later in Settings (password required).
            </p>
          </div>
        )}
        <input
          className="honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="Leave this empty"
        />
        <Captcha onChange={setCaptcha} refreshKey={captchaKey} />
        {tab === "up" && (
          <label className="check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              I agree to the <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>.
            </span>
          </label>
        )}
        <button className="btn btn-accent btn-wide" disabled={busy} type="submit">
          {busy ? "Please wait…" : tab === "up" ? "Create my account" : "Sign in"}
        </button>
        <p className="auth-alt">
          By {tab === "up" ? "creating an account" : "signing in"} you agree to our <Link href="/terms">Terms of Service</Link>{" "}
          and <Link href="/privacy">Privacy Policy</Link>.
        </p>
        <div className="demo-box">
          Just exploring? Use the demo account
          <br />
          <code>demo@aintflix.app</code> · <code>Demo1234!</code>
          <br />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => {
              setTab("in");
              setEmail("demo@aintflix.app");
              setPassword("Demo1234!");
            }}
          >
            Fill demo login
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Detail modal ---------------- */
function Detail({
  title,
  catalog,
  session,
  matchInfo,
  onClose,
  onPlay,
  onToggleList,
  onRate,
  onOpen,
  onAddToList,
  onCreateList,
  onOpenCredit,
}: {
  title: Title;
  catalog: Title[];
  session: SessionPayload;
  matchInfo?: { match: number; reason: string };
  onClose: () => void;
  onPlay: (t: Title, episodeLabel?: string) => void;
  onToggleList: (t: Title) => void;
  onRate: (t: Title, v: RatingValue | null) => void;
  onOpen: (t: Title) => void;
  onAddToList: (listId: string, t: Title) => void;
  onCreateList: (name: string, t?: Title) => void;
  onOpenCredit: (credit: FilmographyCredit) => void;
}) {
  const generatedEpisodes = useMemo(() => episodesFor(title), [title]);
  const [season, setSeason] = useState(1);
  const [detailData, setDetailData] = useState<{
    cast: string[];
    castDetailed?: CastMember[];
    certification?: string;
    runtimeMin?: number;
    trailerKey?: string;
    totalSeasons?: number;
    totalEpisodes?: number;
    seasonsList: { season: number; name: string; episodeCount: number }[];
    episodes: typeof generatedEpisodes;
    synopsis?: string;
    logoUrl?: string;
    posterUrl?: string;
    backdropUrl?: string;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(title.source === "tmdb");
  useEffect(() => {
    let cancelled = false;
    setDetailLoading(true);
    api(`/api/title?id=${encodeURIComponent(title.id)}&season=${season}`).then(({ ok, data }) => {
      if (cancelled) return;
      if (ok && data.detail) setDetailData(data.detail);
      setDetailLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [title.id, season]);
  const enriched: Title = {
    ...title,
    cast: detailData?.cast?.length ? detailData.cast : title.cast,
    maturity: detailData?.certification ?? title.maturity,
    runtimeMin: detailData?.runtimeMin ?? title.runtimeMin,
    seasons: detailData?.totalSeasons ?? title.seasons,
    episodes: detailData?.totalEpisodes ?? title.episodes,
    trailerKey: detailData?.trailerKey ?? title.trailerKey,
    synopsis: detailData?.synopsis ?? title.synopsis,
    posterUrl: detailData?.posterUrl ?? title.posterUrl,
    backdropUrl: detailData?.backdropUrl ?? title.backdropUrl,
  };
  const episodes = detailData ? detailData.episodes : generatedEpisodes.filter((e) => e.season === season);
  const seasonsList =
    detailData?.seasonsList ??
    [...new Set(generatedEpisodes.map((e) => e.season))].map((sn) => ({
      season: sn,
      name: `Season ${sn}`,
      episodeCount: generatedEpisodes.filter((e) => e.season === sn).length,
    }));
  const [newList, setNewList] = useState("");
  const [selectedPerson, setSelectedPerson] = useState<CastMember | null>(null);
  const historyEntry = session.history.find((h) => h.titleId === title.id);
  const rating = session.ratings[title.id];
  const inList = session.watchlist.includes(title.id);
  const similar = useMemo(() => moreLikeThis(catalog, title), [catalog, title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !selectedPerson) onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, selectedPerson]);

  const castDetailed: CastMember[] =
    detailData?.castDetailed?.length
      ? detailData.castDetailed
      : enriched.cast.map((name, i) => ({ name, character: "", order: i }));

  return (
    <>
    <div className="modal-back" onClick={onClose} role="dialog" aria-modal="true" aria-label={title.name}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <div className="modal-hero">
          <Art title={enriched} size="hero" />
          <div className="shade" />
          <div className="modal-hero-body">
            <span className="preview-badge">
              AintFlix {title.type === "anime" ? "Anime" : title.type === "series" ? "Series" : "Film"}
              {title.simulcast ? " · Simulcast" : ""}
            </span>
            {detailData?.logoUrl ? (
              // Official English title-treatment logo from TMDB
              // eslint-disable-next-line @next/next/no-img-element
              <img className="modal-logo" src={detailData.logoUrl} alt={title.name} />
            ) : (
              <h2>{title.name}</h2>
            )}
            <div style={{ display: "flex", gap: 11, flexWrap: "wrap" }}>
              <button className="btn btn-play" onClick={() => onPlay(title, historyEntry?.episodeLabel)}>
                ▶ {historyEntry && !historyEntry.completed ? `Resume ${fmtTime(historyEntry.positionSec)}` : "Play preview"}
              </button>
              <button className="btn btn-glass" onClick={() => onToggleList(title)}>
                {inList ? "✓ In My List" : "+ My List"}
              </button>
              {enriched.trailerKey && (
                <a
                  className="btn btn-glass"
                  href={`https://www.youtube.com/watch?v=${enriched.trailerKey}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Official trailer ↗
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="modal-body">
          <div className="modal-grid">
            <div>
              <div className="hero-meta" style={{ color: "var(--muted)", textShadow: "none" }}>
                {matchInfo && <span className="match">{matchInfo.match}% Match</span>}
                <span>{title.year}</span>
                <span className="maturity" style={{ borderColor: "var(--muted)", color: "var(--text)", background: "none" }}>
                  {enriched.maturity}
                </span>
                <span className="ep-count-pill">{durationLabel(enriched)}</span>
                <span>★ {title.score.toFixed(1)}/10</span>
                {title.type === "anime" && (
                  <span>
                    {title.sub ? "Sub" : ""}
                    {title.sub && title.dub ? " · " : ""}
                    {title.dub ? "Dub" : ""} · watching in {session.preferences.animeAudio === "dub" ? "Dub" : "Sub"}
                  </span>
                )}
              </div>
              {matchInfo && <p style={{ color: "#46d369", fontWeight: 700, marginTop: 10, fontSize: 14 }}>{matchInfo.reason}</p>}
              <p className="syn">{enriched.synopsis}</p>
              <div className="rate-row">
                <span className="lbl">Rate this:</span>
                {(
                  [
                    ["love", "❤️ Love it"],
                    ["like", "👍 Like"],
                    ["notforme", "👎 Not for me"],
                  ] as [RatingValue, string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    className={`chip${rating === v ? " on" : ""}`}
                    onClick={() => onRate(title, rating === v ? null : v)}
                    aria-pressed={rating === v}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p style={{ color: "var(--muted)", fontSize: 13.5, lineHeight: 1.6 }}>
                Playback is an open-license preview stream. Connect a licensed source in Settings for full-length
                playback — AintFlix never hosts pirated content.
              </p>
            </div>
            <div>
              <p className="fact">
                <span>Genres: </span>
                {title.genres.join(", ")}
              </p>
              <p className="fact">
                <span>This title is: </span>
                {title.kids ? "Kids & Family" : title.adult ? "Mature (18+)" : title.genres.slice(0, 2).join(" & ")}
              </p>
              <div className="field" style={{ marginTop: 18 }}>
                <label htmlFor="af-add-list">Add to a custom list</label>
                <select
                  id="af-add-list"
                  className="select"
                  style={{ width: "100%" }}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) onAddToList(e.target.value, title);
                    e.target.value = "";
                  }}
                >
                  <option value="">Choose a list…</option>
                  {session.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.titleIds.includes(title.id) ? "✓ " : ""}
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "flex", gap: 9 }}>
                <input
                  value={newList}
                  onChange={(e) => setNewList(e.target.value)}
                  placeholder="New list name"
                  aria-label="New list name"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: "var(--surface)",
                    border: "1.5px solid var(--border)",
                    borderRadius: 10,
                    padding: "11px 13px",
                  }}
                />
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    if (newList.trim().length >= 2) {
                      onCreateList(newList.trim(), title);
                      setNewList("");
                    }
                  }}
                >
                  Create
                </button>
              </div>
            </div>
          </div>

          <CastRow
            cast={castDetailed}
            isAnime={title.type === "anime"}
            loading={detailLoading && !detailData}
            onSelect={setSelectedPerson}
          />

          {title.type !== "movie" && (
            <>
              <div className="ep-head">
                <div>
                  <h3>Episodes</h3>
                  <p className="ep-total">
                    {detailLoading && !detailData
                      ? "Loading seasons & episodes…"
                      : enriched.seasons
                        ? `${enriched.seasons} Season${enriched.seasons > 1 ? "s" : ""}${enriched.episodes ? ` · ${enriched.episodes} Episodes total` : ""}`
                        : "Episode guide"}
                  </p>
                </div>
                {seasonsList.length > 1 && (
                  <select className="select" value={season} onChange={(e) => setSeason(Number(e.target.value))} aria-label="Season">
                    {seasonsList.map((sn) => (
                      <option key={sn.season} value={sn.season}>
                        {sn.name} ({sn.episodeCount} episode{sn.episodeCount === 1 ? "" : "s"})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {detailLoading && !detailData ? (
                <div aria-label="Loading episodes">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="ep-skeleton" />
                  ))}
                </div>
              ) : episodes.length ? (
                episodes.map((e) => (
                  <button
                    key={`${e.season}-${e.episode}`}
                    className="episode"
                    onClick={() => onPlay(title, `S${e.season}:E${e.episode}`)}
                  >
                    <span className="ep-num">{e.episode}</span>
                    <span
                      className="ep-art"
                      style={
                        e.stillUrl
                          ? undefined
                          : {
                              background: `linear-gradient(135deg, hsl(${(title.hues[0] + e.episode * 14) % 360} 72% 32%), hsl(${title.hues[1]} 80% 16%))`,
                            }
                      }
                    >
                      {e.stillUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={e.stillUrl} alt="" loading="lazy" />
                      ) : null}
                      <span className="ep-play">▶</span>
                    </span>
                    <span className="ep-main">
                      <b>
                        {e.name} <span>{e.runtimeMin}m</span>
                      </b>
                      <p>{e.synopsis}</p>
                      {(e.airDate || e.rating) && (
                        <small className="ep-meta">
                          {e.airDate
                            ? new Date(`${e.airDate}T00:00:00`).toLocaleDateString(undefined, {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              })
                            : ""}
                          {e.airDate && e.rating ? " · " : ""}
                          {e.rating ? `★ ${e.rating.toFixed(1)}` : ""}
                        </small>
                      )}
                    </span>
                  </button>
                ))
              ) : (
                <p style={{ color: "var(--muted)", padding: "14px 4px" }}>No episodes listed for this season yet.</p>
              )}
            </>
          )}

          <div className="ep-head">
            <h3>More Like This</h3>
          </div>
          <div className="more-grid">
            {similar.map((t) => (
              <button key={t.id} className="more-card" onClick={() => onOpen(t)}>
                <div className="card-art">
                  <Art title={t} />
                </div>
                <div className="mc-body">
                  <b>{t.name}</b>
                  <div className="meta" style={{ display: "flex", gap: 8, color: "var(--muted)", fontSize: 12.5, marginTop: 5 }}>
                    <span className="maturity" style={{ borderColor: "var(--muted)", color: "var(--text)", background: "none" }}>
                      {t.maturity}
                    </span>
                    <span>{t.year}</span>
                    <span>★ {t.score.toFixed(1)}</span>
                  </div>
                  <p>{t.synopsis}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
    {selectedPerson && (
      <PersonView
        member={selectedPerson}
        onBack={() => setSelectedPerson(null)}
        onOpenCredit={(credit) => {
          setSelectedPerson(null);
          onOpenCredit(credit);
        }}
      />
    )}
    </>
  );
}

/* ---------------- Settings ---------------- */
function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return <button className={`switch${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={onClick} />;
}

function Settings({
  session,
  savePrefs,
  refreshSession,
  toast,
  signOut,
}: {
  session: SessionPayload;
  savePrefs: (patch: Partial<Preferences> & { kidsPin?: string | null; pin?: string }) => Promise<boolean>;
  refreshSession: () => Promise<void>;
  toast: (m: string) => void;
  signOut: () => void;
}) {
  const p = session.preferences;
  const u = session.user;
  const [name, setName] = useState(u.name);
  const [dob, setDob] = useState(u.dob);
  const [agePassword, setAgePassword] = useState("");
  const [curPassword, setCurPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pin, setPin] = useState("");
  const [exitPin, setExitPin] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const account = async (body: Record<string, unknown>, success: string) => {
    setMsg("");
    setErrMsg("");
    const { ok, data } = await api("/api/account", { method: "POST", body: JSON.stringify(body) });
    if (!ok) {
      setErrMsg(data.error ?? "Something went wrong.");
      return null;
    }
    setMsg(success);
    return data;
  };

  const moveRow = (idx: number, dir: number) => {
    const order = [...p.rowOrder];
    const j = idx + dir;
    if (j < 0 || j >= order.length) return;
    [order[idx], order[j]] = [order[j], order[idx]];
    void savePrefs({ rowOrder: order });
  };

  return (
    <div className="settings">
      {msg && <div className="form-ok">{msg}</div>}
      {errMsg && (
        <div className="form-error" role="alert">
          {errMsg}
        </div>
      )}

      <section className="panel">
        <h2>Appearance &amp; homepage</h2>
        <p className="panel-sub">Make AintFlix yours. Changes save to your account and follow you across devices.</p>
        <div className="set-row">
          <div className="lbl">
            <b>Accent color</b>
            <small>Buttons, highlights and the logo glow.</small>
          </div>
          <div className="swatches">
            {ACCENTS.map((c) => (
              <button
                key={c}
                className={`swatch${p.accent === c ? " on" : ""}`}
                style={{ background: c }}
                aria-label={`Accent ${c}`}
                onClick={() => void savePrefs({ accent: c })}
              />
            ))}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Theme</b>
            <small>Cinematic dark, clean light, or pure black &amp; white.</small>
          </div>
          <div className="seg">
            {(["dark", "light", "mono"] as const).map((t) => (
              <button key={t} className={p.theme === t ? "on" : ""} onClick={() => void savePrefs({ theme: t })}>
                {t === "dark" ? "Dark" : t === "light" ? "Light" : "B&W"}
              </button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Card density</b>
          </div>
          <div className="seg">
            {(["cozy", "compact"] as const).map((d) => (
              <button key={d} className={p.density === d ? "on" : ""} onClick={() => void savePrefs({ density: d })}>
                {d === "cozy" ? "Cozy" : "Compact"}
              </button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Autoplay hero previews</b>
            <small>Rotate the cinematic banner on the home screen.</small>
          </div>
          <Switch on={p.autoplayPreviews} label="Autoplay previews" onClick={() => void savePrefs({ autoplayPreviews: !p.autoplayPreviews })} />
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Reduce motion</b>
            <small>Calms animations across the whole site.</small>
          </div>
          <Switch on={p.reduceMotion} label="Reduce motion" onClick={() => void savePrefs({ reduceMotion: !p.reduceMotion })} />
        </div>
        <div style={{ marginTop: 16 }}>
          <b style={{ fontSize: 15 }}>Homepage rows — order &amp; visibility</b>
          {p.rowOrder.map((row, i) => (
            <div className="row-order-item" key={row}>
              <b>{ROW_LABELS[row] ?? row}</b>
              <button className="mini-btn" aria-label={`Move ${ROW_LABELS[row]} up`} onClick={() => moveRow(i, -1)}>
                ↑
              </button>
              <button className="mini-btn" aria-label={`Move ${ROW_LABELS[row]} down`} onClick={() => moveRow(i, 1)}>
                ↓
              </button>
              <Switch
                on={!p.hiddenRows.includes(row)}
                label={`Show ${ROW_LABELS[row]}`}
                onClick={() =>
                  void savePrefs({
                    hiddenRows: p.hiddenRows.includes(row)
                      ? p.hiddenRows.filter((r) => r !== row)
                      : [...p.hiddenRows, row],
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Playback &amp; audio</h2>
        <p className="panel-sub">
          Preview streams are open-license samples. Connect a licensed source to unlock full-length playback for your
          catalog.
        </p>
        <div className="set-row">
          <div className="lbl">
            <b>Dolby Atmos / Spatial Audio</b>
            <small>
              Enables spatial enhancement (wider stage, lifted dialogue) in the player via Web Audio. True Dolby Atmos
              passthrough depends on your device, speakers/headphones and licensed Atmos content — a website cannot
              switch Atmos on by itself, and we won&apos;t pretend otherwise.
            </small>
          </div>
          <Switch on={p.spatialAudio} label="Spatial audio" onClick={() => void savePrefs({ spatialAudio: !p.spatialAudio })} />
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Default quality</b>
          </div>
          <div className="seg">
            {(["auto", "480p", "720p", "1080p", "4K"] as const).map((q) => (
              <button key={q} className={p.quality === q ? "on" : ""} onClick={() => void savePrefs({ quality: q })}>
                {q === "auto" ? "Auto" : q}
              </button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Anime audio</b>
            <small>Default for anime with both options.</small>
          </div>
          <div className="seg">
            {(["sub", "dub"] as const).map((a) => (
              <button key={a} className={p.animeAudio === a ? "on" : ""} onClick={() => void savePrefs({ animeAudio: a })}>
                {a === "sub" ? "Subtitled" : "Dubbed"}
              </button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Subtitle language &amp; size</b>
          </div>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <select className="select" value={p.subtitleLanguage} onChange={(e) => void savePrefs({ subtitleLanguage: e.target.value })} aria-label="Subtitle language">
              {["en", "es", "fr", "de", "hi", "ur", "ja", "ko", "ar"].map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
            <div className="seg">
              {(["S", "M", "L"] as const).map((s) => (
                <button key={s} className={p.subtitleSize === s ? "on" : ""} onClick={() => void savePrefs({ subtitleSize: s })}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Interface language</b>
          </div>
          <select className="select" value={p.language} onChange={(e) => void savePrefs({ language: e.target.value })} aria-label="Interface language">
            <option value="en">English</option>
            <option value="es">Español</option>
            <option value="fr">Français</option>
            <option value="de">Deutsch</option>
            <option value="ur">اردو</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
      </section>

      <section className="panel">
        <h2>Profile, age &amp; Kids Mode</h2>
        <p className="panel-sub">
          Signed in as {u.email} · Age {u.age} · Catalog mode: <b>{u.ageMode}</b>. Age is self-declared and used for
          age-gating (not government ID verification). Kids see only kids titles everywhere — home, search,
          recommendations and Top 10.
        </p>
        <div className="field">
          <label htmlFor="set-name">Display name</label>
          <div style={{ display: "flex", gap: 9 }}>
            <input id="set-name" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const d = await account({ action: "changeName", name }, "Name updated.");
                if (d) await refreshSession();
              }}
            >
              Save
            </button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="set-dob">Change date of birth (password required)</label>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <input id="set-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} style={{ flex: 1, minWidth: 170 }} />
            <input
              type="password"
              value={agePassword}
              onChange={(e) => setAgePassword(e.target.value)}
              placeholder="Current password"
              aria-label="Current password for age change"
              style={{ flex: 1, minWidth: 170 }}
            />
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const d = await account({ action: "changeAge", dob, password: agePassword }, "Date of birth updated. Your catalog mode may have changed.");
                if (d) {
                  setAgePassword("");
                  await refreshSession();
                }
              }}
            >
              Update age
            </button>
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Kids Mode</b>
            <small>Strictly kids titles only, everywhere. Optional PIN to exit.</small>
          </div>
          <Switch
            on={p.kidsMode}
            label="Kids Mode"
            onClick={async () => {
              if (p.kidsMode && p.kidsPinHash) {
                const ok = await savePrefs({ kidsMode: false, pin: exitPin });
                if (!ok) setErrMsg("Enter your 4-digit Kids PIN below, then toggle Kids Mode off.");
                else setExitPin("");
              } else {
                await savePrefs({ kidsMode: !p.kidsMode });
              }
            }}
          />
        </div>
        {p.kidsMode && p.kidsPinHash && (
          <div className="field">
            <label htmlFor="exit-pin">Kids PIN (to exit Kids Mode)</label>
            <input id="exit-pin" inputMode="numeric" maxLength={4} value={exitPin} onChange={(e) => setExitPin(e.target.value.replace(/\D/g, ""))} placeholder="••••" />
          </div>
        )}
        <div className="field">
          <label htmlFor="set-pin">{p.kidsPinHash ? "Change Kids PIN" : "Set a Kids PIN (optional)"}</label>
          <div style={{ display: "flex", gap: 9 }}>
            <input
              id="set-pin"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              placeholder="4 digits"
              style={{ flex: 1 }}
            />
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                if (/^\d{4}$/.test(pin)) {
                  await savePrefs({ kidsPin: pin });
                  setPin("");
                  toast("Kids PIN saved.");
                } else setErrMsg("PIN must be exactly 4 digits.");
              }}
            >
              Save PIN
            </button>
            {p.kidsPinHash && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  await savePrefs({ kidsPin: null });
                  toast("Kids PIN removed.");
                }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
        <div className="set-row">
          <div className="lbl">
            <b>Maturity level</b>
            <small>Cap what this account can see, even below your age mode.</small>
          </div>
          <div className="seg">
            {(
              [
                ["all", "All"],
                ["teen", "Teen"],
                ["kids", "Kids"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} className={p.maturityCap === v ? "on" : ""} onClick={() => void savePrefs({ maturityCap: v })}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Connection status</h2>
        <p className="panel-sub">
          Database: <b>{session.dbMode === "postgres" ? "Postgres connected — accounts sync across devices" : session.dbMode === "blob" ? "Persistent cloud storage — your account, history and lists sync across all your devices" : "In-memory demo mode (accounts do not persist)"}</b>
          <br />
          Catalog: <b>{session.catalogMode === "tmdb" ? "TMDB (live posters, backdrops & trailers)" : "Built-in seed catalog"}</b>
          <br />
          Captcha: <b>{session.turnstileSiteKey ? "Cloudflare Turnstile" : "Built-in human challenge"}</b>
          <br />
          Email verification: <b>{session.emailMode === "resend" ? "On — new accounts must verify their email" : "Not configured — accounts auto-verify until an email provider is added"}</b>
        </p>
        {session.emailMode !== "resend" && (
          <p className="panel-sub">
            To require email verification: create a free Resend account, verify your domain (DNS records Resend gives
            you), create an API key, then set <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> (e.g.{" "}
            <code>AintFlix &lt;hello@yourdomain.com&gt;</code>) in Vercel environment variables and redeploy.
            Verification then turns on automatically for new signups.
          </p>
        )}
        {session.dbMode === "memory" && (
          <p className="panel-sub">
            To make accounts permanent and cross-device, connect a Vercel Blob store (sets{" "}
            <code>BLOB_READ_WRITE_TOKEN</code> automatically) or create a free Postgres database (Neon or Supabase) and set{" "}
            <code>DATABASE_URL</code> in your hosting environment variables, then redeploy. Postgres is recommended at scale.
          </p>
        )}
      </section>

      <section className="panel">
        <h2>Account &amp; data</h2>
        <p className="panel-sub">Change your password, export everything we store about you, or delete your account.</p>
        <div className="field">
          <label>Change password</label>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <input type="password" value={curPassword} onChange={(e) => setCurPassword(e.target.value)} placeholder="Current password" aria-label="Current password" style={{ flex: 1, minWidth: 170 }} />
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" aria-label="New password" style={{ flex: 1, minWidth: 170 }} />
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const d = await account({ action: "changePassword", password: curPassword, newPassword }, "Password updated.");
                if (d) {
                  setCurPassword("");
                  setNewPassword("");
                }
              }}
            >
              Update
            </button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 11, flexWrap: "wrap", marginTop: 8 }}>
          <button
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              const d = await account({ action: "export" }, "Your data export is downloading.");
              if (d) {
                const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "aintflix-my-data.json";
                a.click();
                URL.revokeObjectURL(a.href);
              }
            }}
          >
            ⬇ Export my data (JSON)
          </button>
          <button className="btn btn-ghost btn-sm" onClick={signOut}>
            Sign out
          </button>
        </div>
      </section>

      <section className="panel danger">
        <h2>Delete account</h2>
        <p className="panel-sub">Permanent. Your history, lists, ratings and preferences are erased.</p>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder="Current password" aria-label="Password to delete account" className="select" style={{ flex: 1, minWidth: 170, padding: 13 }} />
          <input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder="Type DELETE" aria-label="Type DELETE to confirm" className="select" style={{ flex: 1, minWidth: 150, padding: 13 }} />
          <button
            className="btn btn-accent btn-sm"
            onClick={async () => {
              const d = await account(
                { action: "deleteAccount", password: deletePassword, confirm: deleteConfirm },
                "Account deleted.",
              );
              if (d) signOut();
            }}
          >
            Delete forever
          </button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- Main app ---------------- */
export default function App({ initialView = "home" }: { initialView?: View }) {
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [catalog, setCatalog] = useState<Title[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [view, setView] = useState<View>(initialView);
  const [detail, setDetail] = useState<Title | null>(null);
  const [playing, setPlaying] = useState<{ title: Title; episodeLabel?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("All");
  const [sort, setSort] = useState("popularity");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [heroIdx, setHeroIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [splash, setSplash] = useState<"show" | "leaving" | "gone">("show");
  const [onboardGenres, setOnboardGenres] = useState<string[]>([]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 4200);
  }, []);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    const { ok, data } = await api("/api/catalog");
    if (ok) setCatalog(sanitizeTitles(data.titles));
    setCatalogLoading(false);
  }, []);

  const refreshSession = useCallback(async () => {
    const { ok, data } = await api("/api/auth/me");
    if (ok) {
      setSession(normalizeSession(data));
      await loadCatalog();
    }
  }, [loadCatalog]);

  // Splash starts visible in the server-rendered HTML (no first-paint flash).
  // The app loads behind it; on repeat visits it is removed on mount while
  // still covering the screen, so there is never a flash either way.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("af-splash")) {
        setSplash("gone");
        return;
      }
      sessionStorage.setItem("af-splash", "1");
    } catch {
      /* storage blocked: play splash, never crash */
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const leaveAt = reduced ? 550 : 2350;
    const t1 = setTimeout(() => setSplash("leaving"), leaveAt);
    const t2 = setTimeout(() => setSplash("gone"), leaveAt + 600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const skipSplash = useCallback(() => {
    setSplash((cur) => {
      if (cur !== "show") return cur;
      setTimeout(() => setSplash("gone"), 420);
      return "leaving";
    });
  }, []);

  useEffect(() => {
    if (splash !== "show") return;
    const onKey = () => skipSplash();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [splash, skipSplash]);

  useEffect(() => {
    (async () => {
      const { ok, data } = await api("/api/auth/me");
      if (ok) {
        setSession(normalizeSession(data));
        await loadCatalog();
      }
      setAuthChecked(true);
    })();
  }, [loadCatalog]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const prefs = session?.preferences;
  useEffect(() => {
    if (!prefs) return;
    document.documentElement.style.setProperty("--accent", prefs.accent);
    document.documentElement.dataset.theme = prefs.theme;
    document.body.classList.toggle("reduce-motion", prefs.reduceMotion);
    document.body.classList.toggle("density-compact", prefs.density === "compact");
  }, [prefs]);

  const effectiveMode = useMemo(() => {
    if (!session) return "adult" as const;
    if (session.user.ageMode === "kids" || prefs?.kidsMode || prefs?.maturityCap === "kids") return "kids" as const;
    if (session.user.ageMode === "teen" || prefs?.maturityCap === "teen") return "teen" as const;
    return "adult" as const;
  }, [session, prefs]);

  const byId = useMemo(() => new Map(catalog.map((t) => [t.id, t])), [catalog]);
  const recs = useMemo(
    () =>
      session
        ? recommend(catalog, session.history, session.ratings, session.watchlist, prefs?.favoriteGenres ?? [])
        : [],
    [catalog, session, prefs],
  );
  const recMap = useMemo(() => new Map(recs.map((r) => [r.title.id, { match: r.match, reason: r.reason }])), [recs]);

  const heroTitles = useMemo(
    () => [...catalog].sort((a, b) => b.popularity - a.popularity).slice(0, 5),
    [catalog],
  );
  useEffect(() => {
    if (!prefs?.autoplayPreviews || prefs.reduceMotion || heroTitles.length < 2 || view !== "home") return;
    const t = setInterval(() => setHeroIdx((i) => (i + 1) % heroTitles.length), 7000);
    return () => clearInterval(t);
  }, [prefs, heroTitles.length, view]);

  // Titles saved/played from server-paginated grids may not be in the
  // preload catalog; their snapshots (stored with the session) resolve them.
  const snapshots = titleSnapshotsOf(session);
  const resolveTitle = (id: string): Title | undefined => byId.get(id) ?? snapshots[id];
  // Latest title lookup for saveProgress (stable callback, Player-friendly).
  const titleLookupRef = useRef<Map<string, Title>>(new Map());
  useEffect(() => {
    const map = new Map<string, Title>(Object.entries(snapshots));
    for (const t of catalog) map.set(t.id, t);
    if (playing) map.set(playing.title.id, playing.title);
    if (detail) map.set(detail.id, detail);
    titleLookupRef.current = map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, session, playing, detail]);

  // Server-paginated browse/search. NOTE: these hooks must stay above the
  // !authChecked / !session early returns below — hooks after a conditional
  // return change the hook count between signed-out and signed-in renders
  // and crash React ("Rendered more hooks than during the previous render").
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 450);
    return () => clearTimeout(t);
  }, [query]);

  const browseUrl = (type: string) => (page: number) =>
    `/api/browse?type=${type}&genre=${encodeURIComponent(genre)}&sort=${sort}&page=${page}`;
  const moviesPaged = useServerPaged({
    enabled: Boolean(session) && view === "movies",
    resetKey: `movie|${genre}|${sort}|${effectiveMode}`,
    buildUrl: browseUrl("movie"),
  });
  const seriesPaged = useServerPaged({
    enabled: Boolean(session) && view === "series",
    resetKey: `series|${genre}|${sort}|${effectiveMode}`,
    buildUrl: browseUrl("series"),
  });
  const kidsPaged = useServerPaged({
    enabled: Boolean(session) && view === "kids",
    resetKey: `kids|${genre}|${sort}|${effectiveMode}`,
    buildUrl: browseUrl("kids"),
  });
  const adultPaged = useServerPaged({
    enabled: Boolean(session) && view === "adult" && effectiveMode === "adult",
    resetKey: `adult|${genre}|${sort}|${effectiveMode}`,
    buildUrl: browseUrl("adult"),
  });
  const searchPaged = useServerPaged({
    enabled: Boolean(session) && debouncedQuery.length >= 2,
    resetKey: `search|${debouncedQuery}|${effectiveMode}`,
    buildUrl: (page) => `/api/search?q=${encodeURIComponent(debouncedQuery)}&page=${page}`,
    keepWhenDisabled: false,
  });

  const savePrefs = useCallback(
    async (patch: Partial<Preferences> & { kidsPin?: string | null; pin?: string }): Promise<boolean> => {
      const { ok, data } = await api("/api/preferences", { method: "PUT", body: JSON.stringify(patch) });
      if (!ok) {
        toast(data.error ?? "Could not save settings.");
        return false;
      }
      setSession((s) => (s ? { ...s, preferences: { ...DEFAULT_PREFS, ...(data.preferences ?? {}) } } : s));
      if ("kidsMode" in patch || "maturityCap" in patch) await loadCatalog();
      return true;
    },
    [loadCatalog, toast],
  );

  const toggleList = useCallback(
    async (t: Title) => {
      const { ok, data } = await api("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ titleId: t.id, snapshot: t }),
      });
      if (ok) {
        const watchlist = data.watchlist as string[];
        setSession((s) => (s ? withSnapshots({ ...s, watchlist }, data, watchlist.includes(t.id) ? t : undefined) : s));
        toast(watchlist.includes(t.id) ? `Added “${t.name}” to My List` : `Removed “${t.name}” from My List`);
      }
    },
    [toast],
  );

  const rate = useCallback(
    async (t: Title, v: RatingValue | null) => {
      const { ok, data } = await api("/api/ratings", { method: "POST", body: JSON.stringify({ titleId: t.id, value: v }) });
      if (ok) {
        setSession((s) => (s ? { ...s, ratings: data.ratings as Record<string, RatingValue> } : s));
        toast(v === "love" ? "Loved it — more like this coming up." : v === "like" ? "Noted. Recommendations updated." : v === "notforme" ? "Got it — we'll show less like this." : "Rating cleared.");
      }
    },
    [toast],
  );

  const saveProgress = useCallback((titleId: string, positionSec: number, durationSec: number, episodeLabel?: string) => {
    const snapshot = titleLookupRef.current.get(titleId);
    setSession((s) => {
      if (!s) return s;
      const entry: WatchEntry = {
        titleId,
        positionSec,
        durationSec,
        episodeLabel,
        updatedAt: new Date().toISOString(),
        completed: durationSec > 0 && positionSec / durationSec >= 0.92,
      };
      return withSnapshots({ ...s, history: [entry, ...s.history.filter((h) => h.titleId !== titleId)] }, null, snapshot);
    });
    void api("/api/history", {
      method: "POST",
      body: JSON.stringify({ titleId, positionSec, durationSec, episodeLabel, snapshot }),
    }).then(({ ok, data }) => {
      if (ok) setSession((s) => (s ? withSnapshots(s, data) : s));
    });
  }, []);

  const removeHistory = useCallback(async (t: Title) => {
    const { ok, data } = await api(`/api/history?titleId=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    if (ok) setSession((s) => (s ? withSnapshots({ ...s, history: data.history as WatchEntry[] }, data) : s));
  }, []);

  const createList = useCallback(
    async (name: string, t?: Title) => {
      const { ok, data } = await api("/api/lists", {
        method: "POST",
        body: JSON.stringify({ name, titleId: t?.id, snapshot: t }),
      });
      if (ok) {
        setSession((s) => (s ? withSnapshots({ ...s, lists: data.lists as CustomList[] }, data, t) : s));
        toast(`List “${name}” created${t ? ` with “${t.name}”` : ""}.`);
      } else toast(data.error ?? "Could not create list.");
    },
    [toast],
  );

  const toggleInCustomList = useCallback(
    async (listId: string, t: Title) => {
      const { ok, data } = await api("/api/lists", {
        method: "PUT",
        body: JSON.stringify({ id: listId, toggleTitleId: t.id, snapshot: t }),
      });
      if (ok) {
        const list = (data.lists as CustomList[]).find((l) => l.id === listId);
        setSession((s) =>
          s ? withSnapshots({ ...s, lists: data.lists as CustomList[] }, data, list?.titleIds.includes(t.id) ? t : undefined) : s,
        );
        toast(list?.titleIds.includes(t.id) ? `Added to “${list.name}”` : `Removed from “${list?.name}”`);
      }
    },
    [toast],
  );

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" });
    setSession(null);
    setCatalog([]);
    setView("home");
    setMenuOpen(false);
  }, []);

  const handlers: CardHandlers = {
    onOpen: (t) => setDetail(t),
    onPlay: (t) => setPlaying({ title: t, episodeLabel: session?.history.find((h) => h.titleId === t.id)?.episodeLabel }),
    onToggleList: toggleList,
    inList: (t) => session?.watchlist.includes(t.id) ?? false,
    matchFor: (t) => recMap.get(t.id),
    progressFor: (t) => {
      const h = session?.history.find((x) => x.titleId === t.id);
      return h && h.durationSec > 0 && !h.completed ? h.positionSec / h.durationSec : undefined;
    },
  };

  const splashNode =
    splash !== "gone" ? (
      <div
        className={`splash${splash === "leaving" ? " leaving" : ""}`}
        role="presentation"
        aria-hidden={splash === "leaving"}
        onClick={skipSplash}
      >
        <div className="splash-stars" aria-hidden>
          {Array.from({ length: 22 }).map((_, i) => (
            <i
              key={i}
              style={
                {
                  "--x": `${(i * 41 + 7) % 100}%`,
                  "--y": `${(i * 29 + 11) % 100}%`,
                  "--d": `${(i % 7) * 0.22}s`,
                  "--s": `${2 + (i % 3)}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
        <div className="splash-beam" aria-hidden />
        <div className="splash-a">A</div>
        <div className="splash-name" aria-label="AintFlix">
          {"AINTFLIX".split("").map((ch, i) => (
            <span key={i} style={{ animationDelay: `${0.85 + i * 0.07}s` }}>
              {ch}
            </span>
          ))}
        </div>
        <div className="splash-tag">EVERY STORY. ONE PLACE.</div>
        <div className="splash-progress" aria-hidden>
          <i />
        </div>
        <button
          className="splash-skip"
          onClick={(e) => {
            e.stopPropagation();
            skipSplash();
          }}
        >
          Skip intro
        </button>
      </div>
    ) : null;

  if (!authChecked) {
    return (
      <>
        {splashNode}
        <div className="loading-screen">
          <span className="logo">
            Aint<span>Flix</span>
          </span>
        </div>
      </>
    );
  }

  if (!session) {
    return (
      <>
        {splashNode}
        <div className={splash === "leaving" ? "app-reveal" : undefined}>
        <AuthScreen
          onAuthed={async (s) => {
            setSession(normalizeSession(s) ?? s);
            await loadCatalog();
          }}
        />
        <Footer />
        </div>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </>
    );
  }

  const go = (v: View) => {
    setView(v);
    setGenre("All");
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  // Genre chips cover the full server catalog, not just the preload rows.
  const availableGenres = [...new Set([...ALL_GENRES, ...catalog.flatMap((t) => t.genres)])].sort();

  const continueWatching = session.history
    .filter((h) => !h.completed && h.positionSec > 5)
    .map((h) => resolveTitle(h.titleId))
    .filter((t): t is Title => Boolean(t));
  const trending = [...catalog].sort((a, b) => b.popularity - a.popularity);
  const hero = heroTitles[heroIdx % Math.max(1, heroTitles.length)];

  const rowTitles = (key: string): Title[] => {
    switch (key) {
      case "continue":
        return continueWatching;
      case "top10":
        return trending.slice(0, 10);
      case "trending":
        return trending.slice(0, 18);
      case "recommended":
        return recs.map((r) => r.title);
      case "movies":
        return catalog.filter((t) => t.type === "movie").sort((a, b) => b.popularity - a.popularity);
      case "series":
        return catalog.filter((t) => t.type === "series").sort((a, b) => b.popularity - a.popularity);
      case "anime":
        return catalog.filter((t) => t.type === "anime").sort((a, b) => b.popularity - a.popularity);
      case "kids":
        return catalog.filter((t) => t.kids).sort((a, b) => b.popularity - a.popularity);
      case "new":
        return [...catalog].sort((a, b) => b.year - a.year || b.popularity - a.popularity).slice(0, 18);
      default:
        return [];
    }
  };

  // Genre chips + sort + server-paginated grid, shared by Movies / Series /
  // Kids (below the preload rows) / Adult. Genre or sort changes reset the
  // paged hook via its resetKey; previous titles stay dimmed while loading.
  const browseSection = (paged: ServerPaged, noun: string, sortId: string) => (
    <>
      <div className="chips" role="group" aria-label="Genres">
        {["All", ...availableGenres].map((g) => (
          <button key={g} className={`chip${genre === g ? " on" : ""}`} aria-pressed={genre === g} onClick={() => setGenre(g)}>
            {g}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <label htmlFor={sortId}>Sort by</label>
        <select id={sortId} className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="popularity">Most popular</option>
          <option value="rating">Highest rated</option>
          <option value="year">Newest</option>
          <option value="az">A–Z</option>
        </select>
        <span className="browse-count" aria-live="polite">
          {paged.totalResults !== null ? (
            <>
              <b>{fmtCount(paged.totalResults)}</b> {noun}
              {genre !== "All" ? ` in ${genre}` : ""}
            </>
          ) : paged.loading ? (
            "Loading…"
          ) : (
            ""
          )}
        </span>
      </div>
      {paged.loading && !paged.titles.length ? (
        <SkeletonGrid />
      ) : paged.error && !paged.titles.length ? (
        <PagedError message={paged.error} onRetry={paged.retry} />
      ) : paged.titles.length ? (
        <>
          <div className={`grid${paged.refreshing ? " refreshing" : ""}`} aria-busy={paged.refreshing}>
            {paged.titles.map((t) => (
              <Card key={t.id} title={t} h={handlers} />
            ))}
          </div>
          <LoadMoreBar paged={paged} noun={noun} />
        </>
      ) : (
        <div className="empty">
          <b>Nothing here yet</b>
          Try another genre — your {effectiveMode} catalog updates as new titles land.
        </div>
      )}
    </>
  );

  const browseView = (title: string, sub: string, paged: ServerPaged, noun: string, sortId: string) => (
    <main className="page">
      <div className="page-head">
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {browseSection(paged, noun, sortId)}
    </main>
  );

  const searching = query.trim() !== debouncedQuery || searchPaged.loading || searchPaged.refreshing;

  const historyGroups = (() => {
    const groups = new Map<string, WatchEntry[]>();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (const h of session.history) {
      const d = new Date(h.updatedAt);
      const days = Math.floor((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
      const label = days <= 0 ? "Today" : days === 1 ? "Yesterday" : days <= 7 ? "This week" : "Earlier";
      groups.set(label, [...(groups.get(label) ?? []), h]);
    }
    return [...groups.entries()];
  })();

  const navItems: [View, string][] = [
    ["home", "Home"],
    ["movies", "Movies"],
    ["series", "Series"],
    ["anime", "Anime"],
    ["kids", "Kids"],
    ...(effectiveMode === "adult" ? [["adult", "Adult 18+"] as [View, string]] : []),
    ["mylist", "My List"],
  ];

  return (
    <div className={splash === "leaving" ? "app-reveal" : undefined}>
      {splashNode}
      <header className={`nav${scrolled ? " scrolled" : ""}`}>
        <button className="logo" onClick={() => go("home")} aria-label="AintFlix home">
          Aint<span>Flix</span>
        </button>
        <nav className="nav-links" aria-label="Main">
          {navItems.map(([v, label]) => (
            <button key={v} className={view === v ? "active" : ""} onClick={() => go(v)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="nav-right">
          <label className="nav-search">
            <span aria-hidden>⌕</span>
            <input
              value={query}
              placeholder="Titles, genres, people"
              aria-label="Search"
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value) setView("search");
              }}
              onFocus={() => query && setView("search")}
            />
          </label>
          <span className={`mode-badge${effectiveMode === "kids" ? " kids" : effectiveMode === "teen" ? " teen" : ""}`}>
            {effectiveMode === "kids" ? "Kids" : effectiveMode === "teen" ? "Teen" : "18+ Adult"}
          </span>
          <div className="menu-wrap">
            <button className="avatar-btn" aria-label="Account menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
              {session.user.name.charAt(0).toUpperCase()}
            </button>
            {menuOpen && (
              <div className="menu">
                <div className="menu-head">
                  <b>{session.user.name}</b>
                  <small>
                    {session.user.email} · {effectiveMode} mode
                  </small>
                </div>
                <button onClick={() => go("history")}>Watch history</button>
                <button onClick={() => go("mylist")}>My List &amp; custom lists</button>
                <button onClick={() => go("settings")}>Settings &amp; customization</button>
                <Link href="/help">Help &amp; FAQ</Link>
                <button onClick={() => void signOut()}>Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {view === "home" && (
        <main>
          {hero ? (
            <section className="hero" aria-label={`Featured: ${hero.name}`}>
              <div className="hero-art" key={hero.id}>
                <Art title={hero} size="hero" />
              </div>
              <div className="hero-shade" />
              <div className="hero-body" key={`body-${hero.id}`}>
                <div className="hero-kicker">
                  <span className="a">A</span> {hero.type === "anime" ? "Anime" : hero.type === "series" ? "Series" : "Film"}
                  {hero.simulcast ? " · Simulcast" : ""} · #{heroIdx + 1} trending today
                </div>
                <h1>{hero.name}</h1>
                <div className="hero-meta">
                  {recMap.get(hero.id) && <span className="match">{recMap.get(hero.id)!.match}% Match</span>}
                  <span>{hero.year}</span>
                  <span className="maturity">{hero.maturity}</span>
                  <span>{durationLabel(hero)}</span>
                  <span>★ {hero.score.toFixed(1)}</span>
                  <span>{hero.genres.slice(0, 3).join(" · ")}</span>
                </div>
                <p className="hero-syn">{hero.synopsis}</p>
                <div className="hero-actions">
                  <button className="btn btn-play" onClick={() => handlers.onPlay(hero)}>
                    ▶ Play
                  </button>
                  <button className="btn btn-glass" onClick={() => setDetail(hero)}>
                    ⓘ More Info
                  </button>
                  <button className="btn btn-glass" onClick={() => void toggleList(hero)}>
                    {session.watchlist.includes(hero.id) ? "✓ My List" : "+ My List"}
                  </button>
                </div>
                <p style={{ marginTop: 16 }}>
                  <span className="preview-badge">Preview stream · connect a licensed source in Settings for full playback</span>
                </p>
              </div>
              <div className="hero-dots" role="tablist" aria-label="Featured titles">
                {heroTitles.map((t, i) => (
                  <button key={t.id} className={i === heroIdx ? "on" : ""} aria-label={t.name} onClick={() => setHeroIdx(i)} />
                ))}
              </div>
            </section>
          ) : (
            <div className="page">
              <div className="grid">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="skeleton" />
                ))}
              </div>
            </div>
          )}
          <div className="rows">
            {catalogLoading && !catalog.length ? (
              <div className="grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="skeleton" />
                ))}
              </div>
            ) : (
              <>
                {(prefs?.rowOrder ?? []).map((key) => {
                  if (prefs?.hiddenRows.includes(key)) return null;
                  if (key === "kids" && effectiveMode === "kids") return null;
                  const titles = rowTitles(key);
                  if (!titles.length) return null;
                  return (
                    <Row
                      key={key}
                      title={
                        key === "top10"
                          ? `Top 10 ${effectiveMode === "kids" ? "Kids Titles" : "Today"}`
                          : ROW_LABELS[key]
                      }
                      sub={
                        key === "recommended"
                          ? "Based on what you watch, finish and rate"
                          : key === "continue"
                            ? "Pick up right where you left off — on any device"
                            : undefined
                      }
                      titles={titles}
                      h={
                        key === "continue"
                          ? { ...handlers, onRemoveHistory: (t) => void removeHistory(t) }
                          : handlers
                      }
                      top10={key === "top10"}
                    />
                  );
                })}
                {(prefs?.favoriteGenres.length ? prefs.favoriteGenres.slice(0, 3) : ["Action", "Comedy", "Drama"]).map(
                  (g) => (
                    <Row
                      key={`genre-${g}`}
                      title={`${g} picks for you`}
                      titles={catalog.filter((t) => t.genres.includes(g)).sort((a, b) => b.popularity - a.popularity)}
                      h={handlers}
                    />
                  ),
                )}
              </>
            )}
          </div>
        </main>
      )}

      {view === "movies" &&
        browseView(
          "Movies",
          "Blockbusters, classics and hidden gems — filtered for your age mode.",
          moviesPaged,
          "movies",
          "sort-movies",
        )}
      {view === "series" &&
        browseView(
          "Series",
          "Binge-worthy shows with episode progress that follows you.",
          seriesPaged,
          "series",
          "sort-series",
        )}
      {view === "kids" && (
        <main className="page">
          <div className="kids-hero">
            <h1>🌈 Kids &amp; Family</h1>
            <p>
              A strictly kids-only space: every title here is family-safe, and Kids Mode keeps the whole site this way —
              home, search, recommendations and Top 10 included.
            </p>
          </div>
          <Row title="Loved by kids" titles={catalog.filter((t) => t.kids).sort((a, b) => b.popularity - a.popularity)} h={handlers} />
          <Row title="Family movie night" titles={catalog.filter((t) => t.kids && t.type === "movie")} h={handlers} />
          <Row title="Animated adventures" titles={catalog.filter((t) => t.kids && t.genres.includes("Animation"))} h={handlers} />
          <div className="page-head" style={{ marginTop: 26 }}>
            <h1 style={{ fontSize: 34 }}>Browse all kids titles</h1>
            <p>Every family-safe title in the catalog — pick a genre or keep loading more.</p>
          </div>
          {browseSection(kidsPaged, "kids titles", "sort-kids")}
        </main>
      )}
      {view === "adult" &&
        (effectiveMode === "adult" ? (
          <main className="page">
            <div className="page-head">
              <h1>Adult 18+</h1>
              <p>Mature-rated movies and series (R / TV-MA), unlocked because this account is 18+. Age is self-declared at signup and can only be changed with your password.</p>
            </div>
            <div className="banner">🔞 This section contains mature themes. It never appears for kids or teen accounts, in search, or in recommendations.</div>
            {browseSection(adultPaged, "mature titles", "sort-adult")}
          </main>
        ) : (
          <main className="page">
            <div className="empty">
              <b>18+ only</b>
              This section is available to adult accounts. Your current mode is {effectiveMode}.
            </div>
          </main>
        ))}

      {view === "anime" && (
        <AnimeHub
          catalog={catalog}
          session={session}
          handlers={handlers}
          animeAudio={prefs?.animeAudio ?? "sub"}
          reduceMotion={Boolean(prefs?.reduceMotion)}
          savePrefs={savePrefs}
          listsNode={
            <ListManager session={session} catalog={catalog} handlers={handlers} createList={createList} setSession={setSession} toast={toast} />
          }
        />
      )}

      {view === "search" && (
        <main className="page">
          <div className="page-head">
            <h1>{query ? `Results for “${query}”` : "Search"}</h1>
            <p>
              Search titles, genres and cast — best matches first. Results always respect your {effectiveMode} age
              mode.
              {searchPaged.totalResults !== null && debouncedQuery.length >= 2 && (
                <>
                  {" "}
                  <span className="browse-count" aria-live="polite">
                    <b>{fmtCount(searchPaged.totalResults)}</b> result{searchPaged.totalResults === 1 ? "" : "s"} for “
                    {debouncedQuery}”
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="chips">
            {["All", ...availableGenres.slice(0, 14)].map((g) => (
              <button
                key={g}
                className={`chip${query === g ? " on" : ""}`}
                onClick={() => setQuery(g === "All" ? "" : g)}
              >
                {g}
              </button>
            ))}
          </div>
          {searching && debouncedQuery.length >= 2 && (
            <p className="filter-note" role="status">
              Searching the full catalog…
            </p>
          )}
          {debouncedQuery.length < 2 ? (
            <div className="empty">
              <b>{query ? "Keep typing…" : "Start typing to search"}</b>
              Try a title, a genre like “Sci-Fi”, or an actor&apos;s name.
            </div>
          ) : searchPaged.loading && !searchPaged.titles.length ? (
            <SkeletonGrid />
          ) : searchPaged.error && !searchPaged.titles.length ? (
            <PagedError message={searchPaged.error} onRetry={searchPaged.retry} />
          ) : searchPaged.titles.length ? (
            <>
              <div className={`grid${searching ? " refreshing" : ""}`} aria-busy={searching}>
                {searchPaged.titles.map((t) => (
                  <Card key={t.id} title={t} h={handlers} />
                ))}
              </div>
              <LoadMoreBar paged={searchPaged} noun="results" />
            </>
          ) : (
            <div className="empty">
              <b>No matches for “{debouncedQuery}”</b>
              Try a title, a genre like “Sci-Fi”, or an actor&apos;s name.
            </div>
          )}
        </main>
      )}

      {view === "mylist" && (
        <main className="page">
          <div className="page-head">
            <h1>My List</h1>
            <p>Everything you saved, plus your custom lists. Synced to your account.</p>
          </div>
          {session.watchlist.map((id) => resolveTitle(id)).filter(Boolean).length ? (
            <div className="grid">
              {session.watchlist
                .map((id) => resolveTitle(id))
                .filter((t): t is Title => Boolean(t))
                .map((t) => (
                  <Card key={t.id} title={t} h={handlers} />
                ))}
            </div>
          ) : (
            <div className="empty">
              <b>Your list is empty</b>
              Tap + on any title to save it here for later.
            </div>
          )}
          <div className="page-head" style={{ marginTop: 20 }}>
            <h1 style={{ fontSize: 34 }}>Custom lists</h1>
          </div>
          <ListManager session={session} catalog={catalog} handlers={handlers} createList={createList} setSession={setSession} toast={toast} />
        </main>
      )}

      {view === "history" && (
        <main className="page">
          <div className="page-head">
            <h1>Watch history</h1>
            <p>Resume anything, remove single titles, or clear it all. History powers your recommendations.</p>
          </div>
          {session.history.length > 0 && (
            <div className="toolbar">
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const { ok, data } = await api("/api/history", { method: "DELETE" });
                  if (ok) {
                    setSession((s) => (s ? withSnapshots({ ...s, history: data.history as WatchEntry[] }, data) : s));
                    toast("Watch history cleared.");
                  }
                }}
              >
                Clear all history
              </button>
            </div>
          )}
          {historyGroups.length ? (
            historyGroups.map(([label, entries]) => (
              <section className="history-group" key={label}>
                <h3>{label}</h3>
                {entries.map((h) => {
                  const t = resolveTitle(h.titleId);
                  if (!t) return null;
                  const pct = h.durationSec > 0 ? Math.min(100, Math.round((h.positionSec / h.durationSec) * 100)) : 0;
                  return (
                    <div className="history-item" key={h.titleId}>
                      <button className="thumb" onClick={() => setPlaying({ title: t, episodeLabel: h.episodeLabel })} aria-label={`Resume ${t.name}`}>
                        <Art title={t} />
                      </button>
                      <div className="grow">
                        <b>
                          {t.name}
                          {h.episodeLabel ? ` · ${h.episodeLabel}` : ""}
                        </b>
                        <small>
                          {h.completed ? "Finished" : `${fmtTime(h.positionSec)} of ${fmtTime(h.durationSec)} (${pct}%)`} ·{" "}
                          {new Date(h.updatedAt).toLocaleString()}
                        </small>
                        <div className="progress" style={{ maxWidth: 420 }}>
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <button className="btn btn-play btn-sm" onClick={() => setPlaying({ title: t, episodeLabel: h.episodeLabel })}>
                        ▶ Resume
                      </button>
                      <button className="icon-btn" aria-label={`Remove ${t.name} from history`} onClick={() => void removeHistory(t)}>
                        ✕
                      </button>
                    </div>
                  );
                })}
              </section>
            ))
          ) : (
            <div className="empty">
              <b>Nothing watched yet</b>
              Press play on anything and it will show up here with your exact resume point.
            </div>
          )}
        </main>
      )}

      {view === "settings" && (
        <main className="page">
          <div className="page-head" style={{ textAlign: "center" }}>
            <h1>Settings</h1>
            <p style={{ margin: "8px auto 0" }}>Customize your homepage, playback, age mode and account.</p>
          </div>
          <Settings session={session} savePrefs={savePrefs} refreshSession={refreshSession} toast={toast} signOut={() => void signOut()} />
        </main>
      )}

      <Footer />

      <nav className="bottom-nav" aria-label="Mobile">
        {(
          [
            ["home", "⌂", "Home"],
            ["movies", "🎬", "Movies"],
            ["anime", "✦", "Anime"],
            ["search", "⌕", "Search"],
            ["mylist", "＋", "My List"],
            ["settings", "⚙", "Settings"],
          ] as [View, string, string][]
        ).map(([v, icon, label]) => (
          <button key={v} className={view === v ? "active" : ""} onClick={() => go(v)}>
            <span className="ic">{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      {detail && (
        <Detail
          key={detail.id}
          title={detail}
          catalog={catalog}
          session={session}
          matchInfo={recMap.get(detail.id)}
          onClose={() => setDetail(null)}
          onPlay={(t, ep) => {
            setDetail(null);
            setPlaying({ title: t, episodeLabel: ep });
          }}
          onToggleList={(t) => void toggleList(t)}
          onRate={(t, v) => void rate(t, v)}
          onOpen={(t) => setDetail(t)}
          onAddToList={(listId, t) => void toggleInCustomList(listId, t)}
          onCreateList={(name, t) => void createList(name, t)}
          onOpenCredit={(credit) => {
            const known = resolveTitle(credit.titleId);
            if (known) {
              setDetail(known);
              return;
            }
            // Not in loaded catalog: minimal shell, /api/title enriches it
            // (and age-gates it server-side) when the detail opens.
            setDetail({
              id: credit.titleId,
              name: credit.name,
              type: credit.kind === "tv" ? "series" : "movie",
              year: credit.year ?? new Date().getFullYear(),
              maturity: "PG-13",
              score: credit.score ?? 0,
              genres: [],
              cast: [],
              synopsis: "",
              kids: false,
              adult: false,
              popularity: Math.min(100, Math.round(credit.popularity)),
              hues: [350, 20],
              posterUrl: credit.posterUrl,
              source: "tmdb",
            });
          }}
        />
      )}

      {playing && prefs && (
        <Player
          title={playing.title}
          episodeLabel={playing.episodeLabel}
          resumeSec={
            session.history.find((h) => h.titleId === playing.title.id && h.episodeLabel === playing.episodeLabel)
              ?.positionSec ?? 0
          }
          prefs={prefs}
          onClose={() => setPlaying(null)}
          onProgress={saveProgress}
          toast={toast}
        />
      )}

      {prefs && !prefs.onboarded && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="Pick your favorite genres">
          <div className="modal" style={{ maxWidth: 640, padding: "38px clamp(22px,5vw,44px)" }}>
            <h2 style={{ fontSize: 30, fontWeight: 900 }}>What do you love watching?</h2>
            <p style={{ color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>
              Pick a few genres and your recommendations start smart from day one. You can change this anytime.
            </p>
            <div className="onboard-genres">
              {ALL_GENRES.filter((g) => availableGenres.includes(g)).slice(0, 18).map((g) => (
                <button
                  key={g}
                  className={`chip${onboardGenres.includes(g) ? " on" : ""}`}
                  onClick={() =>
                    setOnboardGenres(onboardGenres.includes(g) ? onboardGenres.filter((x) => x !== g) : [...onboardGenres, g])
                  }
                >
                  {g}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 11, flexWrap: "wrap" }}>
              <button
                className="btn btn-accent"
                onClick={async () => {
                  await savePrefs({ favoriteGenres: onboardGenres, onboarded: true });
                  toast("Recommendations personalized. Enjoy!");
                }}
              >
                Start watching
              </button>
              <button className="btn btn-ghost" onClick={() => void savePrefs({ onboarded: true })}>
                Skip for now
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}

function ListManager({
  session,
  catalog,
  handlers,
  createList,
  setSession,
  toast,
}: {
  session: SessionPayload;
  catalog: Title[];
  handlers: CardHandlers;
  createList: (name: string, t?: Title) => Promise<void>;
  setSession: React.Dispatch<React.SetStateAction<SessionPayload | null>>;
  toast: (m: string) => void;
}) {
  const [name, setName] = useState("");
  const byId = new Map(catalog.map((t) => [t.id, t]));
  const snapshots = titleSnapshotsOf(session);
  const resolveTitle = (id: string): Title | undefined => byId.get(id) ?? snapshots[id];
  return (
    <div>
      <div className="toolbar">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New list name (e.g. Weekend Anime)"
          aria-label="New list name"
          className="select"
          style={{ flex: "1 1 260px", padding: 13 }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim().length >= 2) {
              void createList(name.trim());
              setName("");
            }
          }}
        />
        <button
          className="btn btn-accent btn-sm"
          onClick={() => {
            if (name.trim().length >= 2) {
              void createList(name.trim());
              setName("");
            } else toast("Give your list a name (at least 2 characters).");
          }}
        >
          + Create list
        </button>
      </div>
      {session.lists.length ? (
        session.lists.map((list) => (
          <section className="list-card" key={list.id}>
            <div className="list-card-head">
              <h3>{list.name}</h3>
              <span style={{ color: "var(--muted)", fontSize: 13.5 }}>{list.titleIds.length} titles</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const next = window.prompt("Rename list", list.name);
                  if (next && next.trim().length >= 2) {
                    const { ok, data } = await api("/api/lists", {
                      method: "PUT",
                      body: JSON.stringify({ id: list.id, name: next.trim() }),
                    });
                    if (ok) setSession((s) => (s ? withSnapshots({ ...s, lists: data.lists as CustomList[] }, data) : s));
                  }
                }}
              >
                Rename
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  if (!window.confirm(`Delete list “${list.name}”?`)) return;
                  const { ok, data } = await api(`/api/lists?id=${encodeURIComponent(list.id)}`, { method: "DELETE" });
                  if (ok) {
                    setSession((s) => (s ? withSnapshots({ ...s, lists: data.lists as CustomList[] }, data) : s));
                    toast(`List “${list.name}” deleted.`);
                  }
                }}
              >
                Delete
              </button>
            </div>
            {list.titleIds.map((id) => resolveTitle(id)).filter(Boolean).length ? (
              <div className="list-strip">
                {list.titleIds
                  .map((id) => resolveTitle(id))
                  .filter((t): t is Title => Boolean(t))
                  .map((t) => (
                    <Card key={t.id} title={t} h={handlers} />
                  ))}
              </div>
            ) : (
              <p style={{ color: "var(--muted)" }}>Empty — open any title and choose “Add to a custom list”.</p>
            )}
          </section>
        ))
      ) : (
        <div className="empty">
          <b>No custom lists yet</b>
          Create one above, then add titles from any title page.
        </div>
      )}
    </div>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <span className="logo">
        Aint<span>Flix</span>
      </span>
      <nav className="footer-links" aria-label="Footer">
        <Link href="/about">About</Link>
        <Link href="/help">Help &amp; FAQ</Link>
        <Link href="/terms">Terms of Service</Link>
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/cookies">Cookie Policy</Link>
        <Link href="/dmca">DMCA</Link>
        {REPO_URL ? (
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub repository ↗
          </a>
        ) : (
          <span title="Set NEXT_PUBLIC_REPO_URL to link your public repository">GitHub repository (link in Settings env)</span>
        )}
      </nav>
      <p>
        AintFlix is a streaming experience &amp; catalog app. Playback uses official trailers and open-license preview
        streams, or a licensed source connected by the operator — never pirated content. This product uses the TMDB API
        but is not endorsed or certified by TMDB.
      </p>
      <p style={{ marginTop: 8 }}>© {new Date().getFullYear()} AintFlix. Made for movie nights everywhere.</p>
    </footer>
  );
}
