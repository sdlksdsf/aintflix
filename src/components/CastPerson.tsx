"use client";
import { useEffect, useState } from "react";
import type { CastMember, FilmographyCredit, PersonDetail } from "@/lib/types";

/* Cast / voice-cast row + person biography view (real TMDB data only).
   Seed mode: names with initials avatars, no fabricated bios. */

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

function hueOf(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function Avatar({ name, url, size = "md" }: { name: string; url?: string; size?: "md" | "lg" }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`cast-avatar ${size}`} src={url} alt={name} loading="lazy" decoding="async" />;
  }
  const h = hueOf(name);
  return (
    <span
      className={`cast-avatar cast-initials ${size}`}
      style={{ background: `linear-gradient(135deg, hsl(${h} 72% 38%), hsl(${(h + 60) % 360} 78% 20%))` }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function CastRow({
  cast,
  isAnime,
  loading,
  onSelect,
}: {
  cast: CastMember[];
  isAnime: boolean;
  loading: boolean;
  onSelect: (member: CastMember) => void;
}) {
  const heading = isAnime ? "Voice Cast" : "Cast";
  if (!cast.length && !loading) return null;
  return (
    <section className="cast-section" aria-label={heading}>
      <div className="ep-head">
        <h3>{heading}</h3>
        {cast.some((c) => c.id) && <span className="cast-hint">Tap a person for biography</span>}
      </div>
      {loading && !cast.length ? (
        <div className="cast-row" aria-label="Loading cast">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="cast-card cast-skeleton" aria-hidden>
              <span className="cast-avatar md skeleton-pulse" />
              <span className="skel-line" />
              <span className="skel-line short" />
            </div>
          ))}
        </div>
      ) : (
        <div className="cast-row">
          {cast.map((member, i) => {
            const inner = (
              <>
                <Avatar name={member.name} url={member.profileUrl} />
                <b className="cast-name">{member.name}</b>
                {member.character && <span className="cast-character">{member.character}</span>}
                {(member.isVoice || isAnime) && <span className="voice-badge">🎙 Voice</span>}
              </>
            );
            return member.id ? (
              <button
                key={`${member.id}-${i}`}
                className="cast-card"
                onClick={() => onSelect(member)}
                aria-label={`${member.name}${member.character ? ` as ${member.character}` : ""} — view biography`}
              >
                {inner}
              </button>
            ) : (
              <div key={`${member.name}-${i}`} className="cast-card static">
                {inner}
              </div>
            );
          })}
        </div>
      )}
      {cast.length > 0 && !cast.some((c) => c.id) && (
        <p className="cast-note">Biographies are available when the TMDB catalog is connected.</p>
      )}
    </section>
  );
}

function fmtDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export function PersonView({
  member,
  onBack,
  onOpenCredit,
}: {
  member: CastMember;
  onBack: () => void;
  onOpenCredit: (credit: FilmographyCredit) => void;
}) {
  const [person, setPerson] = useState<PersonDetail | null>(null);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPerson(null);
    setError("");
    setExpanded(false);
    if (!member.id) {
      setError("Biography unavailable for this cast member.");
      return;
    }
    fetch(`/api/person?id=${member.id}`, { headers: { "content-type": "application/json" } })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data.person) setPerson(data.person as PersonDetail);
        else setError(data.error ?? "Could not load this biography right now.");
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this biography right now.");
      });
    return () => {
      cancelled = true;
    };
  }, [member.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onBack();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onBack]);

  const bio = person?.biography ?? "";
  const longBio = bio.length > 650;
  const shownBio = expanded || !longBio ? bio : `${bio.slice(0, 650).trimEnd()}…`;
  const born = fmtDate(person?.birthday);
  const died = fmtDate(person?.deathday);

  return (
    <div className="modal-back person-back" onClick={onBack} role="dialog" aria-modal="true" aria-label={member.name}>
      <div className="modal person-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onBack} aria-label="Close biography">
          ✕
        </button>
        <div className="person-body">
          <button className="btn btn-ghost btn-sm person-back-btn" onClick={onBack} autoFocus>
            ← Back to title
          </button>
          <div className="person-head">
            <Avatar name={member.name} url={person?.profileUrl ?? member.profileUrl} size="lg" />
            <div>
              <h2>{person?.name ?? member.name}</h2>
              <p className="person-sub">
                {[
                  person?.knownForDepartment ?? member.knownForDepartment,
                  member.character ? `as ${member.character}` : undefined,
                  member.isVoice ? "Voice role" : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {(born || person?.placeOfBirth) && (
                <p className="person-fact">
                  Born{born ? ` ${born}` : ""}
                  {person?.placeOfBirth ? ` · ${person.placeOfBirth}` : ""}
                </p>
              )}
              {died && <p className="person-fact">Died {died}</p>}
              {!!person?.alsoKnownAs.length && (
                <p className="person-aka">Also known as: {person.alsoKnownAs.join(" · ")}</p>
              )}
            </div>
          </div>

          {!person && !error && (
            <div aria-label="Loading biography">
              <div className="ep-skeleton" />
              <div className="ep-skeleton" />
              <div className="ep-skeleton" />
            </div>
          )}
          {error && (
            <div className="empty">
              <b>Biography unavailable</b>
              {error}
            </div>
          )}
          {person && (
            <>
              <h3 className="person-h3">Biography</h3>
              {bio ? (
                <>
                  <p className="person-bio">{shownBio}</p>
                  {longBio && (
                    <button className="chip" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
                      {expanded ? "Show less" : "Read full biography"}
                    </button>
                  )}
                </>
              ) : (
                <p className="person-bio muted">No biography is available for {person.name} yet.</p>
              )}

              {person.filmography.length > 0 && (
                <>
                  <h3 className="person-h3">Known For</h3>
                  <div className="filmography-grid">
                    {person.filmography.map((credit) => (
                      <button
                        key={credit.titleId}
                        className="filmo-card"
                        onClick={() => onOpenCredit(credit)}
                        aria-label={`${credit.name}${credit.year ? ` (${credit.year})` : ""}`}
                      >
                        <span className="filmo-art">
                          {credit.posterUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={credit.posterUrl} alt="" loading="lazy" decoding="async" />
                          ) : (
                            <span
                              className="filmo-fallback"
                              style={{
                                background: `linear-gradient(160deg, hsl(${hueOf(credit.name)} 70% 34%), hsl(${(hueOf(credit.name) + 70) % 360} 76% 16%))`,
                              }}
                            >
                              {credit.name}
                            </span>
                          )}
                          {credit.isVoice && <span className="voice-badge filmo-voice">🎙 Voice</span>}
                        </span>
                        <b>{credit.name}</b>
                        <span className="filmo-meta">
                          {[credit.year, credit.kind === "tv" ? "Series" : "Movie", credit.score ? `★ ${credit.score.toFixed(1)}` : undefined]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {credit.character && <span className="filmo-character">as {credit.character}</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="cast-note">Biography &amp; credits via TMDB.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
