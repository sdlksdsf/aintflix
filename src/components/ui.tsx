"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionPayload, Title } from "@/lib/types";

export const typeLabel = (t: Title) => (t.type === "movie" ? "Movie" : t.type === "series" ? "Series" : "Anime");
export const durationLabel = (t: Title) =>
  t.type === "movie"
    ? t.runtimeMin
      ? `${Math.floor(t.runtimeMin / 60)}h ${t.runtimeMin % 60}m`
      : "Movie"
    : t.seasons
      ? `${t.seasons} Season${t.seasons > 1 ? "s" : ""}${t.episodes ? ` · ${t.episodes} Episodes` : ""}`
      : t.type === "anime"
        ? "Anime series"
        : "Series";
export const fmtTime = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** Swap the TMDB size segment (…/t/p/w780/…) for a sharper/lighter variant. */
const tmdbSize = (url: string, size: string) => url.replace(/\/t\/p\/w\d+\//, `/t/p/${size}/`);
const srcSetFor = (url: string, sizes: string[]) =>
  url.includes("image.tmdb.org") ? sizes.map((z) => `${tmdbSize(url, z)} ${z.slice(1)}w`).join(", ") : undefined;

/**
 * Official key art per surface — never the wrong art stretched:
 * wide (16:9) = TMDB backdrop, portrait (2:3) = official poster.
 * If the matching art is missing, the other art is shown whole
 * (object-fit:contain) over a blurred fill of itself — no cropped faces.
 * size="hero" upgrades backdrop to w1280; cards use w780/w500 + srcSet.
 */
export function Art({
  title,
  wide = true,
  size = "card",
}: {
  title: Title;
  wide?: boolean;
  size?: "card" | "hero";
}) {
  const primary = wide ? title.backdropUrl : title.posterUrl;
  const secondary = wide ? title.posterUrl : title.backdropUrl;
  if (primary) {
    const src = size === "hero" && wide ? tmdbSize(primary, "w1280") : primary;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        srcSet={srcSetFor(primary, wide ? ["w780", "w1280"] : ["w342", "w500", "w780"])}
        sizes={size === "hero" ? "100vw" : wide ? "(max-width: 700px) 70vw, 320px" : "(max-width: 700px) 45vw, 220px"}
        alt={title.name}
        loading={size === "hero" ? "eager" : "lazy"}
        decoding="async"
      />
    );
  }
  if (secondary) {
    return (
      <span className="art-fill" role="img" aria-label={title.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="art-fill-bg" src={secondary} alt="" aria-hidden loading="lazy" decoding="async" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="art-fill-fg" src={secondary} alt="" aria-hidden loading="lazy" decoding="async" />
      </span>
    );
  }
  const [h1, h2] = title.hues;
  return (
    <div
      className="art-fallback"
      data-initial={title.name.replace(/^The /, "").charAt(0)}
      style={{
        background: `linear-gradient(135deg, hsl(${h1} 78% 34%) 0%, hsl(${h2} 84% 16%) 72%), radial-gradient(circle at 82% 12%, hsl(${h2} 95% 62% / .65), transparent 55%)`,
      }}
      aria-label={title.name}
      role="img"
    >
      <span className="art-type">
        AintFlix {typeLabel(title)}
        {title.simulcast ? " · Simulcast" : ""}
      </span>
      <span className="art-title">{title.name}</span>
    </div>
  );
}

export interface CardHandlers {
  onOpen: (t: Title) => void;
  onPlay: (t: Title) => void;
  onToggleList: (t: Title) => void;
  inList: (t: Title) => boolean;
  matchFor?: (t: Title) => { match: number; reason: string } | undefined;
  progressFor?: (t: Title) => number | undefined;
  onRemoveHistory?: (t: Title) => void;
}

export function Card({ title, h, portrait = false }: { title: Title; h: CardHandlers; portrait?: boolean }) {
  const m = h.matchFor?.(title);
  const progress = h.progressFor?.(title);
  const inList = h.inList(title);
  return (
    <article
      className="card"
      tabIndex={0}
      role="button"
      aria-label={`${title.name}, ${typeLabel(title)}, ${title.year}`}
      onClick={() => h.onOpen(title)}
      onKeyDown={(e) => {
        if (e.key === "Enter") h.onOpen(title);
      }}
    >
      <div className="card-art">
        <Art title={title} wide={!portrait} />
        <div className="card-badges">
          {title.simulcast && <span className="pill accent">Simulcast</span>}
          {title.type === "anime" && title.sub && <span className="pill">Sub{title.dub ? " · Dub" : ""}</span>}
          {title.kids && <span className="pill gold">Kids</span>}
          {title.adult && <span className="pill accent">18+</span>}
        </div>
      </div>
      <div className="card-info" onClick={(e) => e.stopPropagation()}>
        <div className="actions">
          <button className="icon-btn solid" aria-label={`Play ${title.name}`} onClick={() => h.onPlay(title)}>
            ▶
          </button>
          <button
            className={`icon-btn${inList ? " on" : ""}`}
            aria-label={inList ? `Remove ${title.name} from My List` : `Add ${title.name} to My List`}
            onClick={() => h.onToggleList(title)}
          >
            {inList ? "✓" : "+"}
          </button>
          <span style={{ flex: 1 }} />
          {h.onRemoveHistory && (
            <button className="icon-btn" aria-label={`Remove ${title.name} from history`} onClick={() => h.onRemoveHistory!(title)}>
              ✕
            </button>
          )}
          <button className="icon-btn" aria-label={`More about ${title.name}`} onClick={() => h.onOpen(title)}>
            ⌄
          </button>
        </div>
        <div className="meta">
          {m && <span className="match">{m.match}% Match</span>}
          <span className="maturity" style={{ borderColor: "var(--muted)", color: "var(--text)" }}>
            {title.maturity}
          </span>
          <span>{durationLabel(title)}</span>
          <span>★ {title.score.toFixed(1)}</span>
          <span>{title.year}</span>
        </div>
        <div className="genres">{title.genres.slice(0, 3).join("  ·  ")}</div>
        {m && <div className="reason">{m.reason}</div>}
        {progress !== undefined && (
          <div className="progress" aria-label={`${Math.round(progress * 100)}% watched`}>
            <i style={{ width: `${Math.min(100, Math.max(2, progress * 100))}%` }} />
          </div>
        )}
      </div>
    </article>
  );
}

export function Row({
  title,
  sub,
  titles,
  h,
  top10 = false,
}: {
  title: string;
  sub?: string;
  titles: Title[];
  h: CardHandlers;
  top10?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  if (!titles.length) return null;
  const scroll = (dir: number) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: "smooth" });
  return (
    <section className="row" aria-label={title}>
      <div className="row-head">
        <h2>{title}</h2>
        {sub && <span className="row-sub">{sub}</span>}
      </div>
      <div className="row-track-wrap">
        <button className="row-arrow left" aria-label={`Scroll ${title} left`} onClick={() => scroll(-1)}>
          ‹
        </button>
        <div className="row-track" ref={track}>
          {top10
            ? titles.slice(0, 10).map((t, i) => (
                <div className="top10-card" key={t.id}>
                  <span className="top10-num" aria-hidden>
                    {i + 1}
                  </span>
                  <Card title={t} h={h} portrait />
                </div>
              ))
            : titles.map((t) => <Card key={t.id} title={t} h={h} />)}
        </div>
        <button className="row-arrow right" aria-label={`Scroll ${title} right`} onClick={() => scroll(1)}>
          ›
        </button>
      </div>
    </section>
  );
}

/** Grid that renders in pages of 60 so 1000+ title catalogs stay smooth. */
export function PagedGrid({ titles, h, pageSize = 60 }: { titles: Title[]; h: CardHandlers; pageSize?: number }) {
  const [visible, setVisible] = useState(pageSize);
  const resetKey = `${titles.length}:${titles[0]?.id ?? ""}:${titles[titles.length - 1]?.id ?? ""}`;
  const [lastKey, setLastKey] = useState(resetKey);
  if (resetKey !== lastKey) {
    setLastKey(resetKey);
    setVisible(pageSize);
  }
  return (
    <>
      <div className="grid">
        {titles.slice(0, visible).map((t) => (
          <Card key={t.id} title={t} h={h} />
        ))}
      </div>
      {visible < titles.length && (
        <div className="load-more">
          <button className="btn btn-ghost" onClick={() => setVisible((v) => v + pageSize)}>
            Load more ({titles.length - visible} remaining)
          </button>
          <span>
            Showing {Math.min(visible, titles.length)} of {titles.length}
          </span>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Server pagination (GET /api/browse, GET /api/search)                */
/* Response contract: { titles, page, nextPage, totalPages,            */
/* totalResults, source }. Page 1 + page 2 load up front (~40 titles); */
/* Load More appends nextPage. Stale responses are aborted/ignored.    */
/* ------------------------------------------------------------------ */

const countFmt = new Intl.NumberFormat("en-US");
/** Accurate, grouped count: 425318 -> "425,318". */
export const fmtCount = (n: number) => countFmt.format(Math.max(0, Math.round(n)));

/** Defensive title-list cleanup: a partial payload must never crash a grid. */
export function sanitizeTitles(raw: unknown): Title[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((t) => t && typeof t.id === "string" && typeof t.name === "string")
    .map((t) => ({
      ...t,
      genres: Array.isArray(t.genres) ? t.genres : [],
      cast: Array.isArray(t.cast) ? t.cast : [],
      hues: Array.isArray(t.hues) && t.hues.length >= 2 ? t.hues : [350, 20],
      score: typeof t.score === "number" ? t.score : 0,
      popularity: typeof t.popularity === "number" ? t.popularity : 0,
      year: typeof t.year === "number" ? t.year : 0,
      synopsis: typeof t.synopsis === "string" ? t.synopsis : "",
    })) as Title[];
}

/**
 * Title snapshots saved with watchlist/lists/history, so titles that are
 * not in the preload catalog still resolve in My List / Continue Watching.
 * Read defensively: older sessions/backends may not carry the field yet.
 */
export type SessionWithSnapshots = SessionPayload & { titleSnapshots?: Record<string, Title> };

export function titleSnapshotsOf(session: SessionPayload | null | undefined): Record<string, Title> {
  const raw = (session as SessionWithSnapshots | null | undefined)?.titleSnapshots;
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function sanitizeTitleSnapshots(raw: unknown): Record<string, Title> {
  const out: Record<string, Title> = {};
  const values =
    raw && typeof raw === "object" && !Array.isArray(raw) ? Object.values(raw as Record<string, unknown>) : [];
  for (const value of values) {
    const t = sanitizeTitles([value])[0];
    if (t) out[t.id] = t;
  }
  return out;
}

interface PagedResponse {
  titles: Title[];
  nextPage: number | null;
  totalPages: number | null;
  totalResults: number | null;
  source?: string;
}

async function fetchPagedPage(url: string, signal: AbortSignal): Promise<PagedResponse> {
  const res = await fetch(url, { signal, headers: { accept: "application/json" } });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !data || !Array.isArray(data.titles)) {
    throw new Error(
      typeof data?.error === "string" ? data.error : `Could not load titles (${res.status}). Please try again.`,
    );
  }
  return {
    titles: sanitizeTitles(data.titles),
    nextPage: typeof data.nextPage === "number" ? data.nextPage : null,
    totalPages: typeof data.totalPages === "number" ? data.totalPages : null,
    totalResults: typeof data.totalResults === "number" ? data.totalResults : null,
    source: typeof data.source === "string" ? data.source : undefined,
  };
}

const dedupeById = (titles: Title[]): Title[] => {
  const seen = new Set<string>();
  return titles.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
};

export interface ServerPaged {
  titles: Title[];
  /** Accurate server total for the current query (null until first load). */
  totalResults: number | null;
  totalPages: number | null;
  source?: string;
  /** First load for this key with nothing to show yet -> skeleton grid. */
  loading: boolean;
  /** Reset key changed; previous titles stay visible (dimmed) meanwhile. */
  refreshing: boolean;
  loadingMore: boolean;
  /** Initial/refresh load failed. Titles may still hold the previous set. */
  error: string | null;
  /** Load More failed; hasMore stays true so the button retries that page. */
  moreError: string | null;
  hasMore: boolean;
  loadMore: () => void;
  retry: () => void;
}

export function useServerPaged(opts: {
  enabled: boolean;
  /** Any change reloads from page 1 (genre/sort/query/age-mode/...). */
  resetKey: string;
  buildUrl: (page: number) => string;
  /** Keep loaded pages when disabled (browse views) vs clear (search). */
  keepWhenDisabled?: boolean;
}): ServerPaged {
  const { enabled, resetKey, keepWhenDisabled = true } = opts;
  const buildUrlRef = useRef(opts.buildUrl);
  buildUrlRef.current = opts.buildUrl;

  const [titles, setTitles] = useState<Title[]>([]);
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [source, setSource] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const genRef = useRef(0); // stale-response guard
  const loadedKeyRef = useRef<string | null>(null);
  const handledRetryRef = useRef(0);
  const titlesRef = useRef<Title[]>([]);
  titlesRef.current = titles;
  const nextPageRef = useRef<number | null>(null);
  nextPageRef.current = nextPage;
  const busyRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      if (!keepWhenDisabled) {
        genRef.current++;
        loadedKeyRef.current = null;
        setTitles([]);
        setTotalResults(null);
        setTotalPages(null);
        setNextPage(null);
        setError(null);
        setMoreError(null);
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        busyRef.current = false;
      }
      return;
    }
    // Re-enabling with the same key (returning to a browse view) keeps the
    // pages already loaded instead of refetching from page 1.
    if (handledRetryRef.current === retryTick && loadedKeyRef.current === resetKey) return;
    handledRetryRef.current = retryTick;

    const gen = ++genRef.current;
    const ctrl = new AbortController();
    const hadTitles = titlesRef.current.length > 0;
    busyRef.current = true;
    setLoading(!hadTitles);
    setRefreshing(hadTitles);
    setLoadingMore(false); // a stale Load More may still be in flight
    setError(null);
    setMoreError(null);

    (async () => {
      try {
        const first = await fetchPagedPage(buildUrlRef.current(1), ctrl.signal);
        if (gen !== genRef.current) return;
        let merged = dedupeById(first.titles);
        let next = first.nextPage;
        let moreErr: string | null = null;
        if (next !== null) {
          try {
            const second = await fetchPagedPage(buildUrlRef.current(next), ctrl.signal);
            if (gen !== genRef.current) return;
            merged = dedupeById([...merged, ...second.titles]);
            next = second.nextPage;
          } catch (e) {
            if (gen !== genRef.current || (e instanceof DOMException && e.name === "AbortError")) return;
            // Page 1 is still useful; Load More retries the failed page.
            moreErr = e instanceof Error ? e.message : "Could not load more titles.";
          }
        }
        loadedKeyRef.current = resetKey;
        setTitles(merged);
        setTotalResults(first.totalResults ?? merged.length);
        setTotalPages(first.totalPages);
        setSource(first.source);
        setNextPage(next);
        setMoreError(moreErr);
      } catch (e) {
        if (gen !== genRef.current || (e instanceof DOMException && e.name === "AbortError")) return;
        setError(e instanceof Error ? e.message : "Could not load titles. Please try again.");
      } finally {
        if (gen === genRef.current) {
          busyRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();

    return () => ctrl.abort();
    // buildUrl is read through a ref; resetKey captures everything it varies by.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, resetKey, keepWhenDisabled, retryTick]);

  const loadMore = useCallback(() => {
    const page = nextPageRef.current;
    if (page === null || busyRef.current) return;
    const gen = genRef.current;
    const ctrl = new AbortController();
    busyRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    (async () => {
      try {
        const data = await fetchPagedPage(buildUrlRef.current(page), ctrl.signal);
        if (gen !== genRef.current) return;
        setTitles((cur) => dedupeById([...cur, ...data.titles]));
        setNextPage(data.nextPage);
        if (data.totalResults !== null) setTotalResults(data.totalResults);
        if (data.totalPages !== null) setTotalPages(data.totalPages);
      } catch (e) {
        if (gen !== genRef.current || (e instanceof DOMException && e.name === "AbortError")) return;
        setMoreError(e instanceof Error ? e.message : "Could not load more titles.");
      } finally {
        if (gen === genRef.current) {
          busyRef.current = false;
          setLoadingMore(false);
        }
      }
    })();
  }, []);

  const retry = useCallback(() => {
    loadedKeyRef.current = null;
    setRetryTick((t) => t + 1);
  }, []);

  return {
    titles,
    totalResults,
    totalPages,
    source,
    loading,
    refreshing,
    loadingMore,
    error,
    moreError,
    hasMore: nextPage !== null,
    loadMore,
    retry,
  };
}

/** Skeleton grid with the same card aspect as the real grid (no layout shift). */
export function SkeletonGrid({
  count = 20,
  portrait = false,
  className = "grid",
}: {
  count?: number;
  portrait?: boolean;
  className?: string;
}) {
  return (
    <div className={className} aria-label="Loading titles" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`skeleton${portrait ? " portrait" : ""}`} />
      ))}
    </div>
  );
}

export function PagedError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="empty paged-error" role="alert">
      <b>Something went wrong</b>
      {message}
      <div>
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          ↻ Retry
        </button>
      </div>
    </div>
  );
}

/**
 * Footer under a server-paginated grid: refresh/more errors with retry,
 * Load More with spinner, and an honest "Showing X of Y" count.
 */
export function LoadMoreBar({
  paged,
  buttonClassName = "btn btn-ghost",
  noun = "titles",
  showingCount,
}: {
  paged: ServerPaged;
  buttonClassName?: string;
  noun?: string;
  /** When a client-side filter hides some loaded titles, pass the visible count. */
  showingCount?: number;
}) {
  if (!paged.titles.length && !paged.error) return null;
  return (
    <div className="load-more">
      {paged.error && paged.titles.length > 0 && (
        <span className="more-error" role="alert">
          {paged.error}{" "}
          <button className="linklike" onClick={paged.retry}>
            Retry
          </button>
        </span>
      )}
      {paged.moreError && (
        <span className="more-error" role="alert">
          {paged.moreError}
        </span>
      )}
      {paged.hasMore ? (
        <button className={buttonClassName} onClick={paged.loadMore} disabled={paged.loadingMore || paged.refreshing}>
          {paged.loadingMore ? (
            <>
              <span className="spinner" aria-hidden /> Loading more…
            </>
          ) : paged.moreError ? (
            "↻ Retry loading more"
          ) : (
            "Load more"
          )}
        </button>
      ) : null}
      <span aria-live="polite">
        {showingCount !== undefined && showingCount !== paged.titles.length ? (
          <>
            Showing {fmtCount(showingCount)} matching · {fmtCount(paged.titles.length)} loaded
            {paged.totalResults !== null ? ` of ${fmtCount(paged.totalResults)} ${noun}` : ""}
          </>
        ) : (
          <>
            Showing {fmtCount(paged.titles.length)}
            {paged.totalResults !== null ? ` of ${fmtCount(paged.totalResults)} ${noun}` : ` ${noun}`}
          </>
        )}
        {!paged.hasMore && paged.titles.length > 0 ? " — that's everything" : ""}
      </span>
    </div>
  );
}
