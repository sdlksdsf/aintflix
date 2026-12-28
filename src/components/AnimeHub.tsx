"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Preferences, SessionPayload, Title, WatchEntry } from "@/lib/types";
import {
  Art,
  LoadMoreBar,
  PagedError,
  SkeletonGrid,
  durationLabel,
  fmtCount,
  titleSnapshotsOf,
  useServerPaged,
  type CardHandlers,
} from "./ui";

/**
 * Anime Hub V3 — portrait-poster-first layout inspired by Crunchyroll /
 * HiAnime / AniList patterns (spotlight hero, trending strip, simulcast
 * calendar, ranked chart, sub/dub badges, A–Z browse) with AintFlix
 * branding and modern glass tweaks. Catalog arrives age-filtered.
 * Hooks stay above every early return (see scripts/check_hooks_order.mjs).
 */

type AudioFilter = "all" | "sub" | "dub" | "simulcast";
type ExploreSort = "popularity" | "rating" | "year" | "az";
type BrowseTab = "popular" | "new" | "simulcast" | "calendar" | "az";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const GENRE_ORDER = [
  "Action", "Fantasy", "Romance", "Comedy", "Drama", "Sci-Fi",
  "Adventure", "Animation", "Thriller", "Mystery", "Horror", "Family",
];

/** Deterministic weekly drop day for a simulcast title (Mon = 0). */
function dropDay(t: Title): number {
  let hash = 0;
  for (let i = 0; i < t.id.length; i++) hash = (hash * 31 + t.id.charCodeAt(i)) >>> 0;
  return hash % 7;
}

function AudioBadges({ t }: { t: Title }) {
  return (
    <span className="ah-badges">
      {t.sub && <span className="ah-badge sub" title="Subtitled">CC SUB</span>}
      {t.dub && <span className="ah-badge dub" title="Dubbed">♪ DUB</span>}
      {t.simulcast && <span className="ah-badge sim">SIMULCAST</span>}
    </span>
  );
}

/** Crunchyroll-style portrait key-art card: 2:3 poster, hover overlay, meta below. */
function PosterCard({ t, h }: { t: Title; h: CardHandlers }) {
  const inList = h.inList(t);
  return (
    <article
      className="ah-poster"
      tabIndex={0}
      role="button"
      aria-label={`${t.name}, anime, ${t.year}`}
      onClick={() => h.onOpen(t)}
      onKeyDown={(e) => { if (e.key === "Enter") h.onOpen(t); }}
    >
      <div className="ah-poster-art">
        <Art title={t} wide={false} />
        <div className="ah-poster-overlay">
          <p>{t.synopsis}</p>
          <div className="ah-poster-actions" onClick={(e) => e.stopPropagation()}>
            <button className="ah-play" aria-label={`Play ${t.name}`} onClick={() => h.onPlay(t)}>▶</button>
            <button
              className={`ah-list-btn${inList ? " on" : ""}`}
              aria-label={inList ? `Remove ${t.name} from watchlist` : `Add ${t.name} to watchlist`}
              onClick={() => h.onToggleList(t)}
            >
              {inList ? "✓" : "+"}
            </button>
          </div>
        </div>
      </div>
      <div className="ah-poster-meta">
        <b>{t.name}</b>
        <span className="ah-meta-line">
          <span className="ah-score">★ {t.score.toFixed(1)}</span>
          <span>{t.year}</span>
          <AudioBadges t={t} />
        </span>
        <small>{t.genres.slice(0, 2).join(" · ")}</small>
      </div>
    </article>
  );
}

function PosterRow({ title, sub, titles, h }: { title: string; sub?: string; titles: Title[]; h: CardHandlers }) {
  const track = useRef<HTMLDivElement>(null);
  if (!titles.length) return null;
  const scroll = (dir: number) =>
    track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: "smooth" });
  return (
    <section className="ah-section" aria-label={title}>
      <div className="ah-head">
        <h2>{title}</h2>
        {sub && <span>{sub}</span>}
      </div>
      <div className="ah-track-wrap">
        <button className="ah-arrow left" aria-label={`Scroll ${title} left`} onClick={() => scroll(-1)}>‹</button>
        <div className="ah-track" ref={track}>
          {titles.map((t) => <PosterCard key={t.id} t={t} h={h} />)}
        </div>
        <button className="ah-arrow right" aria-label={`Scroll ${title} right`} onClick={() => scroll(1)}>›</button>
      </div>
    </section>
  );
}

/** 16:9 episode-style card for Continue Watching / Latest Episodes. */
function WideCard({
  t, h, badge, progress, caption,
}: {
  t: Title; h: CardHandlers; badge?: string; progress?: number; caption?: string;
}) {
  return (
    <article
      className="ah-wide"
      tabIndex={0}
      role="button"
      aria-label={t.name}
      onClick={() => h.onOpen(t)}
      onKeyDown={(e) => { if (e.key === "Enter") h.onOpen(t); }}
    >
      <div className="ah-wide-art">
        <Art title={t} wide />
        <span className="ah-wide-play" aria-hidden>▶</span>
        {badge && <span className="ah-ep-badge">{badge}</span>}
        {progress !== undefined && (
          <span className="ah-progress"><i style={{ width: `${Math.min(100, Math.max(2, progress * 100))}%` }} /></span>
        )}
      </div>
      <div className="ah-wide-meta">
        <b>{t.name}</b>
        <span className="ah-meta-line">
          {caption && <span>{caption}</span>}
          <span className="ah-score">★ {t.score.toFixed(1)}</span>
          <AudioBadges t={t} />
        </span>
      </div>
    </article>
  );
}

export default function AnimeHub({
  catalog, session, handlers, animeAudio, reduceMotion, savePrefs, listsNode,
}: {
  catalog: Title[];
  session: SessionPayload;
  handlers: CardHandlers;
  animeAudio: Preferences["animeAudio"];
  reduceMotion: boolean;
  savePrefs: (patch: Partial<Preferences>) => Promise<boolean>;
  listsNode: ReactNode;
}) {
  const anime = useMemo(
    () => catalog.filter((t) => t.type === "anime").sort((a, b) => b.popularity - a.popularity),
    [catalog],
  );
  const byId = useMemo(() => new Map(catalog.map((t) => [t.id, t])), [catalog]);

  const [audioFilter, setAudioFilter] = useState<AudioFilter>("all");
  const [genre, setGenre] = useState("All");
  const [letter, setLetter] = useState("All");
  const [sort, setSort] = useState<ExploreSort>("popularity");
  const [format, setFormat] = useState<"all" | "tv" | "film">("all");
  const [tab, setTab] = useState<BrowseTab>("popular");
  const exploreRef = useRef<HTMLDivElement>(null);
  const simulcastRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const trendingRef = useRef<HTMLDivElement>(null);

  /* ---------- spotlight carousel ---------- */
  const featured = useMemo(() => {
    const sim = anime.filter((t) => t.simulcast);
    return (sim.length >= 3 ? sim : anime).slice(0, 5);
  }, [anime]);
  const [featIdx, setFeatIdx] = useState(0);
  const [featPaused, setFeatPaused] = useState(false);
  useEffect(() => {
    if (featPaused || reduceMotion || featured.length < 2) return;
    const t = setInterval(() => setFeatIdx((i) => (i + 1) % featured.length), 6000);
    return () => clearInterval(t);
  }, [featPaused, reduceMotion, featured.length]);
  const feat = featured[featIdx % Math.max(1, featured.length)];
  const stepFeat = (dir: number) =>
    setFeatIdx((i) => (i + dir + featured.length) % Math.max(1, featured.length));

  /* ---------- filtering ---------- */
  const baseFiltered = useMemo(() => {
    switch (audioFilter) {
      case "sub": return anime.filter((t) => t.sub);
      case "dub": return anime.filter((t) => t.dub);
      case "simulcast": return anime.filter((t) => t.simulcast);
      default: return anime;
    }
  }, [anime, audioFilter]);

  const genreTiles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of anime) for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
    // Fall back to the standard genre list when the spotlight catalog is
    // empty, so genre browsing still works against the server catalog.
    const ordered = counts.size
      ? [
          ...GENRE_ORDER.filter((g) => counts.has(g)),
          ...[...counts.keys()].filter((g) => !GENRE_ORDER.includes(g)).sort(),
        ]
      : GENRE_ORDER;
    return ordered.map((g, i) => ({ genre: g, count: counts.get(g) ?? 0, hue: (i * 47 + 18) % 360 }));
  }, [anime]);

  /* Explore is server-paginated over the full anime catalog. Genre, sort
     and format go to the API; a selected letter forces A–Z server order and
     filters the loaded titles client-side (load more to browse deeper).
     The sub/dub/simulcast filter also applies to loaded titles only. */
  const effectiveSort: ExploreSort = letter !== "All" ? "az" : sort;
  const explorePaged = useServerPaged({
    enabled: true,
    resetKey: `anime|${genre}|${effectiveSort}|${format}|${session.user.ageMode}|${session.preferences.kidsMode}|${session.preferences.maturityCap}`,
    buildUrl: (page) =>
      `/api/browse?type=anime&genre=${encodeURIComponent(genre)}&sort=${effectiveSort}&page=${page}` +
      (format === "all" ? "" : `&format=${format}`),
  });

  const explore = useMemo(() => {
    let list = explorePaged.titles;
    if (audioFilter === "sub") list = list.filter((t) => t.sub);
    else if (audioFilter === "dub") list = list.filter((t) => t.dub);
    else if (audioFilter === "simulcast") list = list.filter((t) => t.simulcast);
    if (letter !== "All") {
      list = list.filter((t) => {
        const first = t.name.replace(/^The /, "").charAt(0).toUpperCase();
        return letter === "#" ? !/[A-Z]/.test(first) : first === letter;
      });
    }
    return list;
  }, [explorePaged.titles, audioFilter, letter]);
  const clientFiltered = audioFilter !== "all" || letter !== "All";

  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) =>
    ref.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });

  const pickGenre = (g: string) => { setGenre(g); scrollTo(exploreRef); };

  const pickTab = (next: BrowseTab) => {
    setTab(next);
    if (next !== "az") setLetter("All");
    if (next === "popular") { setSort("popularity"); scrollTo(trendingRef); }
    else if (next === "new") { setSort("year"); scrollTo(exploreRef); }
    else if (next === "simulcast") { setAudioFilter("simulcast"); scrollTo(simulcastRef); }
    else if (next === "calendar") scrollTo(calendarRef);
    else { setSort("az"); scrollTo(exploreRef); }
  };

  const randomAnime = () => {
    if (!anime.length) return;
    handlers.onOpen(anime[Math.floor(Math.random() * anime.length)]);
  };

  /* ---------- derived sections ---------- */
  const simulcast = useMemo(() => anime.filter((t) => t.simulcast), [anime]);
  const todayIdx = (new Date().getDay() + 6) % 7;
  const calendar = useMemo(
    () => DAYS.map((day, i) => ({
      day, isToday: i === todayIdx,
      titles: simulcast.filter((t) => dropDay(t) === i).sort((a, b) => b.popularity - a.popularity),
    })),
    [simulcast, todayIdx],
  );
  const latest = useMemo(
    () => [...simulcast].sort((a, b) => Number(dropDay(b) === todayIdx) - Number(dropDay(a) === todayIdx) || b.popularity - a.popularity),
    [simulcast, todayIdx],
  );
  const trending = useMemo(() => anime.slice(0, 10), [anime]);
  const chart = useMemo(
    () => [...anime].sort((a, b) => b.popularity + b.score * 4 - (a.popularity + a.score * 4)).slice(0, 10),
    [anime],
  );
  const snapshots = titleSnapshotsOf(session);
  const continueAnime = useMemo(
    () => session.history
      .filter((entry) => !entry.completed && entry.positionSec > 5)
      .map((entry) => ({ entry, title: byId.get(entry.titleId) ?? snapshots[entry.titleId] }))
      .filter((x): x is { entry: WatchEntry; title: Title } => Boolean(x.title) && x.title!.type === "anime"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.history, byId, session],
  );

  const maxYear = anime.reduce((m, t) => Math.max(m, t.year), 0);
  const mainRows: { title: string; sub?: string; titles: Title[] }[] = [
    { title: "This Season", sub: "Fresh drops and returning favourites", titles: baseFiltered.filter((t) => t.year >= maxYear - 1) },
    { title: "Dubbed in English", sub: "Full English voice cast", titles: baseFiltered.filter((t) => t.dub) },
    { title: "Subtitled Essentials", sub: "Original audio, top-rated", titles: baseFiltered.filter((t) => t.sub && t.score >= 8).sort((a, b) => b.score - a.score) },
    { title: "Hidden Gems", sub: "Loved by fans, missed by the crowd", titles: baseFiltered.filter((t) => t.score >= 7.5 && t.popularity < 70).sort((a, b) => b.score - a.score) },
    { title: "Anime Films", sub: "One sitting, full story", titles: baseFiltered.filter((t) => t.runtimeMin && (!t.seasons || t.seasons <= 1)) },
  ];

  const watchlistAnime = session.watchlist.filter(
    (id) => (byId.get(id) ?? snapshots[id])?.type === "anime",
  ).length;
  const letters = ["All", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), "#"];

  // Preload rows can be empty while the server catalog still has anime;
  // only show the empty state once Explore confirms there is nothing.
  if (!anime.length && !explorePaged.loading && !explorePaged.titles.length && explorePaged.totalResults === 0) {
    return (
      <main className="page anime-hub">
        <div className="empty">
          <b>No anime in your catalog yet</b>
          Your age mode filters what appears here — new anime lands in the catalog regularly.
        </div>
        {listsNode}
      </main>
    );
  }

  return (
    <main className="page anime-hub">
      {/* ---------- Anime sub-nav ---------- */}
      <div className="ah-subnav" role="navigation" aria-label="Browse anime">
        <span className="ah-subnav-brand"><i>A</i> Anime</span>
        <div className="ah-tabs" role="group" aria-label="Browse">
          {([
            ["popular", "Popular"], ["new", "New"], ["simulcast", "Simulcast"],
            ["calendar", "Release Calendar"], ["az", "A–Z"],
          ] as [BrowseTab, string][]).map(([value, label]) => (
            <button key={value} className={tab === value ? "on" : ""} aria-pressed={tab === value} onClick={() => pickTab(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="ah-subnav-right">
          <div className="ah-seg" role="group" aria-label="Anime audio preference">
            {(["sub", "dub"] as const).map((a) => (
              <button
                key={a}
                className={animeAudio === a ? "on" : ""}
                aria-pressed={animeAudio === a}
                onClick={() => void savePrefs({ animeAudio: a })}
              >
                {a === "sub" ? "SUB" : "DUB"}
              </button>
            ))}
          </div>
          <button className="ah-random" onClick={randomAnime} aria-label="Open a random anime">⚄ Random</button>
        </div>
      </div>

      {/* ---------- Spotlight hero ---------- */}
      {feat && (
        <section
          className="ah-hero"
          aria-label={`Spotlight anime: ${feat.name}`}
          tabIndex={0}
          onMouseEnter={() => setFeatPaused(true)}
          onMouseLeave={() => setFeatPaused(false)}
          onFocus={() => setFeatPaused(true)}
          onBlur={() => setFeatPaused(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") stepFeat(1);
            if (e.key === "ArrowLeft") stepFeat(-1);
          }}
        >
          <div className="ah-hero-art" key={feat.id}><Art title={feat} wide size="hero" /></div>
          <div className="ah-hero-shade" />
          <div className="ah-hero-body" key={`body-${feat.id}`}>
            <div className="ah-kicker">
              <span className="ah-kicker-mark">A</span>
              {feat.simulcast ? "Simulcast Spotlight" : "Anime Spotlight"}
            </div>
            <h1>{feat.name}</h1>
            <div className="ah-hero-meta">
              <span className="ah-score">★ {feat.score.toFixed(1)}</span>
              <span>{feat.year}</span>
              <span className="maturity">{feat.maturity}</span>
              <span>{durationLabel(feat)}</span>
              <AudioBadges t={feat} />
              <span>{feat.genres.slice(0, 3).join(" · ")}</span>
            </div>
            <p className="ah-hero-syn">{feat.synopsis}</p>
            <div className="ah-hero-actions">
              <button className="ah-btn-start" onClick={() => handlers.onPlay(feat)}>▶ Start Watching</button>
              <button className="ah-btn-glass" onClick={() => handlers.onToggleList(feat)}>
                {handlers.inList(feat) ? "✓ Watchlist" : "+ Watchlist"}
              </button>
              <button className="ah-btn-glass" onClick={() => handlers.onOpen(feat)}>More Info</button>
            </div>
          </div>
          {featured.length > 1 && (
            <div className="ah-hero-thumbs" role="tablist" aria-label="Spotlight anime">
              {featured.map((t, i) => (
                <button
                  key={t.id}
                  className={i === featIdx % featured.length ? "on" : ""}
                  aria-label={t.name}
                  aria-selected={i === featIdx % featured.length}
                  onClick={() => setFeatIdx(i)}
                >
                  <span className="ah-thumb-art"><Art title={t} wide={false} /></span>
                  {i === featIdx % featured.length && !reduceMotion && (
                    <span className={`ah-thumb-bar${featPaused ? " paused" : ""}`} key={featIdx} />
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---------- Trending strip ---------- */}
      <div ref={trendingRef} className="ah-anchor" />
      {trending.length > 0 && (
      <section className="ah-section" aria-label="Trending anime">
        <div className="ah-head"><h2>Trending</h2><span>What everyone is watching right now</span></div>
        <div className="ah-trending">
          {trending.map((t, i) => (
            <div className="ah-trend-item" key={t.id}>
              <span className="ah-trend-num" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
              <PosterCard t={t} h={handlers} />
            </div>
          ))}
        </div>
      </section>
      )}

      {/* ---------- Continue watching ---------- */}
      {continueAnime.length > 0 && (
        <section className="ah-section" aria-label="Continue watching anime">
          <div className="ah-head"><h2>Continue Watching</h2><span>Pick up the episode you left</span></div>
          <div className="ah-wide-track">
            {continueAnime.map(({ entry, title }) => (
              <WideCard
                key={title.id}
                t={title}
                h={handlers}
                badge={entry.episodeLabel ?? "Resume"}
                caption={entry.episodeLabel ? `Continue ${entry.episodeLabel}` : "Continue"}
                progress={entry.durationSec > 0 ? entry.positionSec / entry.durationSec : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* ---------- Latest episodes / simulcast ---------- */}
      {latest.length > 0 && (
        <>
          <div ref={simulcastRef} className="ah-anchor" />
          <section className="ah-section" aria-label="Latest simulcast episodes">
            <div className="ah-head"><h2>Latest Episodes</h2><span>Simulcast drops this week · today first</span></div>
            <div className="ah-wide-track">
              {latest.slice(0, 14).map((t) => (
                <WideCard
                  key={t.id}
                  t={t}
                  h={handlers}
                  badge={dropDay(t) === todayIdx ? "NEW EP" : DAYS[dropDay(t)]}
                  caption={dropDay(t) === todayIdx ? "New episode today" : `Drops ${DAYS[dropDay(t)]}`}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {/* ---------- Two-column: rows + sidebar ---------- */}
      <div className="ah-layout">
        <div className="ah-main">
          {mainRows.filter((r) => r.titles.length > 0).map((r) => (
            <PosterRow key={r.title} title={r.title} sub={r.sub} titles={r.titles.slice(0, 18)} h={handlers} />
          ))}
        </div>
        <aside className="ah-sidebar">
          <section className="ah-panel" aria-label="Top airing anime">
            <h3>Top Airing</h3>
            <ol className="ah-chart">
              {chart.map((t, i) => (
                <li key={t.id}>
                  <button className="ah-chart-item" onClick={() => handlers.onOpen(t)}>
                    <span className={`ah-rank${i < 3 ? " top" : ""}`}>{i + 1}</span>
                    <span className="ah-chart-thumb"><Art title={t} wide={false} /></span>
                    <span className="ah-chart-main">
                      <b>{t.name}</b>
                      <small>★ {t.score.toFixed(1)} · {t.genres.slice(0, 2).join(" · ")}</small>
                      <AudioBadges t={t} />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <div ref={calendarRef} className="ah-anchor" />
          {simulcast.length > 0 && (
            <section className="ah-panel" aria-label="Release calendar">
              <h3>Release Calendar</h3>
              <p className="ah-panel-sub">Weekly simulcast drop schedule</p>
              <div className="ah-cal">
                {calendar.map(({ day, isToday, titles }) => (
                  <div key={day} className={`ah-cal-day${isToday ? " today" : ""}`}>
                    <div className="ah-cal-head">
                      <span>{day}</span>
                      {isToday && <span className="ah-cal-today">Today</span>}
                      <small>{titles.length} drop{titles.length === 1 ? "" : "s"}</small>
                    </div>
                    {titles.slice(0, 4).map((t) => (
                      <button key={t.id} className="ah-cal-item" onClick={() => handlers.onOpen(t)}>
                        <span className="ah-cal-thumb"><Art title={t} wide={false} /></span>
                        <span className="ah-cal-main">
                          <b>{t.name}</b>
                          <small>★ {t.score.toFixed(1)}{t.sub ? " · SUB" : ""}{t.dub ? " · DUB" : ""}</small>
                        </span>
                        {isToday && <span className="ah-new-ep">NEW EP</span>}
                      </button>
                    ))}
                    {titles.length === 0 && <p className="ah-cal-empty">No drops</p>}
                    {titles.length > 4 && <p className="ah-cal-empty">+{titles.length - 4} more</p>}
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* ---------- Browse by genre ---------- */}
      <section className="ah-section" aria-label="Browse anime by genre">
        <div className="ah-head"><h2>Browse by Genre</h2><span>Tap a genre to explore the full catalog below · tile counts are from the spotlight catalog</span></div>
        <div className="ah-genres">
          <button
            className={`ah-genre${genre === "All" ? " on" : ""}`}
            style={{ background: "linear-gradient(135deg,#ff5e00,#b83a00)" }}
            onClick={() => pickGenre("All")}
          >
            <b>All Anime</b><small>{fmtCount(anime.length)} spotlight titles</small>
          </button>
          {genreTiles.map(({ genre: g, count, hue }) => (
            <button
              key={g}
              className={`ah-genre${genre === g ? " on" : ""}`}
              style={{ background: `linear-gradient(135deg,hsl(${hue} 82% 40%),hsl(${(hue + 55) % 360} 85% 22%))` }}
              onClick={() => pickGenre(g)}
              aria-pressed={genre === g}
            >
              <b>{g}</b><small>{fmtCount(count)} spotlight title{count === 1 ? "" : "s"}</small>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- Explore ---------- */}
      <div ref={exploreRef} className="ah-anchor" />
      <section className="ah-section" aria-label="Explore anime">
        <div className="ah-head">
          <h2>Explore {genre === "All" ? "All Anime" : `${genre} Anime`}</h2>
          <span aria-live="polite">
            {explorePaged.totalResults !== null
              ? `${fmtCount(explorePaged.totalResults)} anime titles${format === "film" ? " · films" : format === "tv" ? " · series" : ""}`
              : explorePaged.loading
                ? "Loading…"
                : ""}
            {clientFiltered && explorePaged.titles.length > 0
              ? ` · ${fmtCount(explore.length)} of ${fmtCount(explorePaged.titles.length)} loaded match${audioFilter !== "all" ? ` ${audioFilter}` : ""}${letter !== "All" ? ` “${letter}”` : ""}`
              : ""}
          </span>
        </div>
        <div className="ah-explore-bar">
          <div className="ah-filter-chips" role="group" aria-label="Filter anime">
            {([
              ["all", "All"], ["sub", "Sub"], ["dub", "Dub"], ["simulcast", "Simulcast"],
            ] as [AudioFilter, string][]).map(([value, label]) => (
              <button
                key={value}
                className={audioFilter === value ? "on" : ""}
                aria-pressed={audioFilter === value}
                onClick={() => setAudioFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ah-filter-chips" role="group" aria-label="Anime format">
            {([
              ["all", "All formats"], ["tv", "Series"], ["film", "Films"],
            ] as ["all" | "tv" | "film", string][]).map(([value, label]) => (
              <button
                key={value}
                className={format === value ? "on" : ""}
                aria-pressed={format === value}
                onClick={() => setFormat(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="ah-sort">
            Sort
            <select
              value={effectiveSort}
              disabled={letter !== "All"}
              title={letter !== "All" ? "A–Z order while a letter is selected" : undefined}
              onChange={(e) => setSort(e.target.value as ExploreSort)}
            >
              <option value="popularity">Popular</option>
              <option value="year">New</option>
              <option value="rating">Top Rated</option>
              <option value="az">A–Z</option>
            </select>
          </label>
        </div>
        <div className="ah-letters" role="group" aria-label="Filter by first letter">
          {letters.map((l) => (
            <button
              key={l}
              className={letter === l ? "on" : ""}
              aria-pressed={letter === l}
              onClick={() => setLetter(l)}
            >
              {l}
            </button>
          ))}
        </div>
        {letter !== "All" && (
          <p className="filter-note">
            A–Z sort — showing loaded titles starting with “{letter}”. Load more to browse deeper into the alphabet.
          </p>
        )}
        {audioFilter !== "all" && (
          <p className="filter-note">
            {audioFilter === "simulcast" ? "Simulcast" : audioFilter === "dub" ? "Dub" : "Sub"} filter applies to the{" "}
            {fmtCount(explorePaged.titles.length)} titles loaded so far — load more for more matches.
          </p>
        )}
        {explorePaged.loading && !explorePaged.titles.length ? (
          <SkeletonGrid portrait className="ah-grid" count={24} />
        ) : explorePaged.error && !explorePaged.titles.length ? (
          <PagedError message={explorePaged.error} onRetry={explorePaged.retry} />
        ) : explore.length ? (
          <>
            <div className={`ah-grid${explorePaged.refreshing ? " refreshing" : ""}`} aria-busy={explorePaged.refreshing}>
              {explore.map((t) => <PosterCard key={t.id} t={t} h={handlers} />)}
            </div>
            <LoadMoreBar paged={explorePaged} buttonClassName="ah-btn-glass dark" noun="anime titles" showingCount={clientFiltered ? explore.length : undefined} />
          </>
        ) : explorePaged.titles.length ? (
          <>
            <div className="empty">
              <b>No loaded titles match those filters yet</b>
              {explorePaged.hasMore
                ? "Load more to search deeper, or switch the Sub / Dub / Simulcast filter above."
                : "Try another genre, letter, or switch the Sub / Dub / Simulcast filter above."}
            </div>
            <LoadMoreBar paged={explorePaged} buttonClassName="ah-btn-glass dark" noun="anime titles" showingCount={clientFiltered ? explore.length : undefined} />
          </>
        ) : (
          <div className="empty">
            <b>No anime matches those filters</b>
            Try another genre or format.
          </div>
        )}
      </section>

      {/* ---------- Stats + your lists ---------- */}
      <div className="ah-stats" aria-label="Anime catalog stats">
        <span><b>{simulcast.length}</b> simulcasting this week</span>
        <span><b>{anime.filter((t) => t.dub).length}</b> dubbed titles</span>
        <span>
          <b>{explorePaged.totalResults !== null ? fmtCount(explorePaged.totalResults) : "…"}</b> anime titles
          {genre !== "All" ? ` in ${genre}` : ""}{format === "film" ? " · films" : format === "tv" ? " · series" : ""} to explore
        </span>
        <span><b>{watchlistAnime}</b> in your watchlist</span>
      </div>
      <div className="page-head" style={{ marginTop: 8 }}>
        <h1 style={{ fontSize: 32 }}>Your Lists</h1>
        <p>Build your own collections — seasonal watchlists, all-time favourites, rewatch queues.</p>
      </div>
      {listsNode}
    </main>
  );
}
