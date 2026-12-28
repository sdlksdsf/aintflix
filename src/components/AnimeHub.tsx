"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Preferences, SessionPayload, Title } from "@/lib/types";
import { Art, PagedGrid, Row, durationLabel, type CardHandlers } from "./ui";

/**
 * Anime Hub — Crunchyroll-inspired (orange accent, simulcast calendar,
 * sub/dub filtering, ranked chart, genre tiles) with AintFlix branding.
 * Catalog arrives already age-filtered from the server; nothing here
 * bypasses kids/teen/adult modes.
 */

type AudioFilter = "all" | "sub" | "dub" | "simulcast";
type ExploreSort = "popularity" | "rating" | "year" | "az";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const GENRE_ORDER = [
  "Shonen", "Action", "Fantasy", "Romance", "Slice of Life", "Comedy",
  "Drama", "Sci-Fi", "Adventure", "Supernatural", "Animation", "Thriller",
];

/** Deterministic weekly drop day for a simulcast title (Mon = 0). */
function dropDay(t: Title): number {
  let hash = 0;
  for (let i = 0; i < t.id.length; i++) hash = (hash * 31 + t.id.charCodeAt(i)) >>> 0;
  return hash % 7;
}

function subDubLabel(t: Title): string {
  if (t.sub && t.dub) return "Sub · Dub";
  if (t.dub) return "Dub";
  if (t.sub) return "Sub";
  return "";
}

export default function AnimeHub({
  catalog,
  session,
  handlers,
  animeAudio,
  reduceMotion,
  savePrefs,
  listsNode,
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
  const exploreRef = useRef<HTMLDivElement>(null);

  /* ---------- featured carousel ---------- */
  const featured = useMemo(() => {
    const sim = anime.filter((t) => t.simulcast);
    const pool = sim.length >= 3 ? sim : anime;
    return pool.slice(0, 5);
  }, [anime]);
  const [featIdx, setFeatIdx] = useState(0);
  const [featPaused, setFeatPaused] = useState(false);
  useEffect(() => {
    if (featPaused || reduceMotion || featured.length < 2) return;
    const t = setInterval(() => setFeatIdx((i) => (i + 1) % featured.length), 6000);
    return () => clearInterval(t);
  }, [featPaused, reduceMotion, featured.length]);
  const feat = featured[featIdx % Math.max(1, featured.length)];

  /* ---------- filtering ---------- */
  const baseFiltered = useMemo(() => {
    switch (audioFilter) {
      case "sub":
        return anime.filter((t) => t.sub);
      case "dub":
        return anime.filter((t) => t.dub);
      case "simulcast":
        return anime.filter((t) => t.simulcast);
      default:
        return anime;
    }
  }, [anime, audioFilter]);

  const genreTiles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of anime) for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
    const ordered = [
      ...GENRE_ORDER.filter((g) => counts.has(g)),
      ...[...counts.keys()].filter((g) => !GENRE_ORDER.includes(g)).sort(),
    ];
    return ordered.map((g, i) => ({ genre: g, count: counts.get(g) ?? 0, hue: (i * 47 + 18) % 360 }));
  }, [anime]);

  const explore = useMemo(() => {
    let list = baseFiltered;
    if (genre !== "All") list = list.filter((t) => t.genres.includes(genre));
    if (letter !== "All") {
      list = list.filter((t) => {
        const first = t.name.replace(/^The /, "").charAt(0).toUpperCase();
        return letter === "#" ? !/[A-Z]/.test(first) : first === letter;
      });
    }
    const arr = [...list];
    if (sort === "rating") arr.sort((a, b) => b.score - a.score);
    else if (sort === "year") arr.sort((a, b) => b.year - a.year || b.popularity - a.popularity);
    else if (sort === "az") arr.sort((a, b) => a.name.localeCompare(b.name));
    else arr.sort((a, b) => b.popularity - a.popularity);
    return arr;
  }, [baseFiltered, genre, letter, sort]);

  const pickGenre = (g: string) => {
    setGenre(g);
    exploreRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  };

  /* ---------- derived sections ---------- */
  const simulcast = useMemo(() => anime.filter((t) => t.simulcast), [anime]);
  const todayIdx = (new Date().getDay() + 6) % 7; // Mon = 0
  const calendar = useMemo(
    () =>
      DAYS.map((day, i) => ({
        day,
        isToday: i === todayIdx,
        titles: simulcast.filter((t) => dropDay(t) === i).sort((a, b) => b.popularity - a.popularity),
      })),
    [simulcast, todayIdx],
  );

  const continueAnime = useMemo(
    () =>
      session.history
        .filter((h) => !h.completed && h.positionSec > 5)
        .map((h) => byId.get(h.titleId))
        .filter((t): t is Title => Boolean(t) && t!.type === "anime"),
    [session.history, byId],
  );

  const chart = useMemo(
    () => [...anime].sort((a, b) => b.popularity + b.score * 4 - (a.popularity + a.score * 4)).slice(0, 10),
    [anime],
  );

  const maxYear = anime.reduce((m, t) => Math.max(m, t.year), 0);
  const rows: { title: string; sub?: string; titles: Title[] }[] = [
    {
      title: "This season",
      sub: "Fresh drops and returning favourites",
      titles: baseFiltered.filter((t) => t.year >= maxYear - 1),
    },
    { title: "Dubbed in English", sub: "Full English voice cast", titles: baseFiltered.filter((t) => t.dub) },
    {
      title: "Subtitled essentials",
      sub: "Original audio, top-rated",
      titles: baseFiltered.filter((t) => t.sub && t.score >= 8).sort((a, b) => b.score - a.score),
    },
    {
      title: "Hidden gems",
      sub: "Loved by fans, missed by the crowd",
      titles: baseFiltered
        .filter((t) => t.score >= 7.5 && t.popularity < 70)
        .sort((a, b) => b.score - a.score),
    },
    {
      title: "Anime films",
      sub: "One sitting, full story",
      titles: baseFiltered.filter((t) => t.runtimeMin && (!t.seasons || t.seasons <= 1)),
    },
  ];

  const watchlistAnime = session.watchlist.filter((id) => byId.get(id)?.type === "anime").length;
  const letters = ["All", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), "#"];

  if (!anime.length) {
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
      {/* ---------- Featured carousel ---------- */}
      {feat && (
        <section
          className="anime-feat"
          aria-label={`Featured anime: ${feat.name}`}
          onMouseEnter={() => setFeatPaused(true)}
          onMouseLeave={() => setFeatPaused(false)}
          onFocus={() => setFeatPaused(true)}
          onBlur={() => setFeatPaused(false)}
        >
          <div className="anime-feat-art" key={feat.id}>
            <Art title={feat} />
          </div>
          <div className="anime-feat-shade" />
          <div className="anime-feat-body" key={`body-${feat.id}`}>
            <div className="anime-kicker">
              <span className="anime-kicker-mark">A</span> Anime Hub
              {feat.simulcast ? " · Simulcast" : " · Featured"}
            </div>
            <h1>{feat.name}</h1>
            <div className="anime-feat-meta">
              <span className="anime-score">★ {feat.score.toFixed(1)}</span>
              <span>{feat.year}</span>
              <span className="maturity">{feat.maturity}</span>
              <span>{durationLabel(feat)}</span>
              {subDubLabel(feat) && <span className="anime-badge">{subDubLabel(feat)}</span>}
              {feat.simulcast && <span className="anime-badge solid">New episodes weekly</span>}
              <span>{feat.genres.slice(0, 3).join(" · ")}</span>
            </div>
            <p className="anime-feat-syn">{feat.synopsis}</p>
            <div className="hero-actions">
              <button className="btn anime-btn-play" onClick={() => handlers.onPlay(feat)}>
                ▶ Play
              </button>
              <button className="btn btn-glass" onClick={() => handlers.onOpen(feat)}>
                ⓘ More Info
              </button>
              <button className="btn btn-glass" onClick={() => handlers.onToggleList(feat)}>
                {handlers.inList(feat) ? "✓ Watchlist" : "+ Watchlist"}
              </button>
            </div>
          </div>
          {featured.length > 1 && (
            <>
              <button
                className="anime-feat-arrow left"
                aria-label="Previous featured anime"
                onClick={() => setFeatIdx((i) => (i - 1 + featured.length) % featured.length)}
              >
                ‹
              </button>
              <button
                className="anime-feat-arrow right"
                aria-label="Next featured anime"
                onClick={() => setFeatIdx((i) => (i + 1) % featured.length)}
              >
                ›
              </button>
              <div className="anime-feat-dots" role="tablist" aria-label="Featured anime">
                {featured.map((t, i) => (
                  <button
                    key={t.id}
                    className={i === featIdx % featured.length ? "on" : ""}
                    aria-label={t.name}
                    onClick={() => setFeatIdx(i)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* ---------- Stats + sub/dub controls ---------- */}
      <div className="anime-stats" aria-label="Anime catalog stats">
        <span>
          <b>{simulcast.length}</b> simulcasting now
        </span>
        <span>
          <b>{anime.filter((t) => t.dub).length}</b> dubbed
        </span>
        <span>
          <b>{anime.length}</b> titles
        </span>
        <span>
          <b>{watchlistAnime}</b> in your watchlist
        </span>
      </div>

      <div className="anime-controls">
        <div className="anime-audio-pref">
          <span>I watch anime:</span>
          <div className="seg anime-seg" role="group" aria-label="Anime audio preference">
            {(["sub", "dub"] as const).map((a) => (
              <button
                key={a}
                className={animeAudio === a ? "on" : ""}
                aria-pressed={animeAudio === a}
                onClick={() => void savePrefs({ animeAudio: a })}
              >
                {a === "sub" ? "Subtitled" : "Dubbed"}
              </button>
            ))}
          </div>
        </div>
        <div className="chips anime-filter-chips" role="group" aria-label="Filter anime">
          {(
            [
              ["all", "All anime"],
              ["sub", "Sub"],
              ["dub", "Dub"],
              ["simulcast", "Simulcast"],
            ] as [AudioFilter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              className={`chip${audioFilter === value ? " on" : ""}`}
              aria-pressed={audioFilter === value}
              onClick={() => setAudioFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ---------- Simulcast calendar ---------- */}
      {simulcast.length > 0 && (
        <section className="anime-section" aria-label="Simulcast release calendar">
          <div className="row-head">
            <h2>Simulcast calendar</h2>
            <span className="row-sub">Weekly drop schedule · today is highlighted</span>
          </div>
          <div className="anime-calendar">
            {calendar.map(({ day, isToday, titles }) => (
              <div key={day} className={`anime-cal-day${isToday ? " today" : ""}`}>
                <div className="anime-cal-head">
                  {day}
                  {isToday && <span className="anime-cal-today">Today</span>}
                </div>
                {titles.length ? (
                  titles.map((t) => (
                    <button key={t.id} className="anime-cal-item" onClick={() => handlers.onOpen(t)}>
                      <span className="anime-cal-thumb">
                        <Art title={t} wide={false} />
                      </span>
                      <span className="anime-cal-main">
                        <b>{t.name}</b>
                        <small>
                          {subDubLabel(t) || "Sub"} · ★ {t.score.toFixed(1)}
                        </small>
                        {isToday && <span className="anime-new-ep">NEW EP</span>}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="anime-cal-empty">No drops</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---------- Continue watching ---------- */}
      {continueAnime.length > 0 && (
        <Row title="Continue watching anime" sub="Pick up the episode you left" titles={continueAnime} h={handlers} />
      )}

      {/* ---------- Top anime chart ---------- */}
      <section className="anime-section" aria-label="Top anime chart">
        <div className="row-head">
          <h2>Top anime</h2>
          <span className="row-sub">Most watched and highest rated right now</span>
        </div>
        <ol className="anime-chart">
          {chart.map((t, i) => (
            <li key={t.id}>
              <button className="anime-chart-item" onClick={() => handlers.onOpen(t)}>
                <span className={`anime-rank${i < 3 ? " top" : ""}`}>{i + 1}</span>
                <span className="anime-chart-thumb">
                  <Art title={t} wide={false} />
                </span>
                <span className="anime-chart-main">
                  <b>{t.name}</b>
                  <small>
                    ★ {t.score.toFixed(1)} · {t.year} · {t.genres.slice(0, 2).join(" · ")}
                  </small>
                </span>
                {subDubLabel(t) && <span className="anime-badge">{subDubLabel(t)}</span>}
                {t.simulcast && <span className="anime-badge solid">Simulcast</span>}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- Genre tiles ---------- */}
      <section className="anime-section" aria-label="Browse anime by genre">
        <div className="row-head">
          <h2>Browse by genre</h2>
          <span className="row-sub">Tap a genre to explore it below</span>
        </div>
        <div className="anime-genre-tiles">
          <button
            className={`anime-genre-tile${genre === "All" ? " on" : ""}`}
            style={{ background: "linear-gradient(135deg,#f47521,#b83a00)" }}
            onClick={() => pickGenre("All")}
          >
            <b>All anime</b>
            <small>{anime.length} titles</small>
          </button>
          {genreTiles.map(({ genre: g, count, hue }) => (
            <button
              key={g}
              className={`anime-genre-tile${genre === g ? " on" : ""}`}
              style={{
                background: `linear-gradient(135deg,hsl(${hue} 82% 42%),hsl(${(hue + 55) % 360} 85% 24%))`,
              }}
              onClick={() => pickGenre(g)}
              aria-pressed={genre === g}
            >
              <b>{g}</b>
              <small>
                {count} title{count === 1 ? "" : "s"}
              </small>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- Explore grid ---------- */}
      <div ref={exploreRef} className="anime-explore-anchor" />
      <section aria-label="Explore anime">
        <div className="row-head">
          <h2>Explore {genre === "All" ? "anime" : `${genre} anime`}</h2>
          <span className="row-sub">
            {explore.length} title{explore.length === 1 ? "" : "s"}
            {audioFilter !== "all" ? ` · ${audioFilter}` : ""}
          </span>
        </div>
        <div className="toolbar anime-toolbar">
          <label htmlFor="anime-sort">Sort by</label>
          <select
            id="anime-sort"
            className="select"
            value={sort}
            onChange={(e) => setSort(e.target.value as ExploreSort)}
          >
            <option value="popularity">Most popular</option>
            <option value="rating">Top rated</option>
            <option value="year">Newest</option>
            <option value="az">A–Z</option>
          </select>
        </div>
        <div className="anime-letters" role="group" aria-label="Filter by first letter">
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
        {explore.length ? (
          <PagedGrid titles={explore} h={handlers} />
        ) : (
          <div className="empty">
            <b>No anime matches those filters</b>
            Try another genre, letter, or switch the Sub / Dub / Simulcast filter above.
          </div>
        )}
      </section>

      {/* ---------- Curated rows ---------- */}
      {rows
        .filter((r) => r.titles.length > 0)
        .map((r) => (
          <Row key={r.title} title={r.title} sub={r.sub} titles={r.titles.slice(0, 18)} h={handlers} />
        ))}

      {/* ---------- Your lists ---------- */}
      <div className="page-head" style={{ marginTop: 26 }}>
        <h1 style={{ fontSize: 34 }}>Your lists</h1>
        <p>Build your own collections for any mood — seasonal watchlists, all-time favourites, rewatch queues.</p>
      </div>
      {listsNode}
    </main>
  );
}
