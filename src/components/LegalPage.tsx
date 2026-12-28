import Link from "next/link";
import { LEGAL_PAGES } from "@/lib/legal";

export default function LegalPage({ slug }: { slug: string }) {
  const page = LEGAL_PAGES[slug];
  if (!page) return null;
  return (
    <div>
      <header className="nav scrolled">
        <Link href="/" className="logo">
          Aint<span>Flix</span>
        </Link>
        <nav className="nav-links" aria-label="Legal">
          <Link href="/about">About</Link>
          <Link href="/help">Help</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
        <div className="nav-right">
          <Link href="/" className="btn btn-accent btn-sm">
            Open AintFlix
          </Link>
        </div>
      </header>
      <main className="legal">
        <h1>{page.title}</h1>
        <p className="updated">Last updated: {page.updated}</p>
        <p className="intro">{page.intro}</p>
        {page.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.body.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </section>
        ))}
      </main>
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
        </nav>
        <p>
          This product uses the TMDB API but is not endorsed or certified by TMDB. Playback uses official trailers and
          open-license preview streams or a licensed source — never pirated content.
        </p>
      </footer>
    </div>
  );
}
