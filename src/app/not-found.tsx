import Link from "next/link";
export default function NotFound() {
  return (
    <main className="legal" style={{ textAlign: "center" }}>
      <span className="logo" style={{ fontSize: 44 }}>
        Aint<span>Flix</span>
      </span>
      <h1 style={{ marginTop: 26 }}>Lost in the catalog?</h1>
      <p className="intro">This page doesn&apos;t exist — but thousands of stories do.</p>
      <Link href="/" className="btn btn-accent">
        Back to home
      </Link>
    </main>
  );
}
