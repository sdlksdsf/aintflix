"use client";
import { useRef, useState } from "react";
import type { Title } from "@/lib/types";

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
