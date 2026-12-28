"use client";

/** Branded crash screen — never a plain black page. Self-contained inline
 *  styles so it renders even if the CSS bundle was the thing that failed. */
export default function ErrorScreen({ reset }: { reset?: () => void }) {
  const clearCacheAndReload = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      try {
        sessionStorage.removeItem("af-splash");
        sessionStorage.removeItem("af-chunk-reload-at");
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore — reload regardless */
    }
    window.location.reload();
  };

  const btn: React.CSSProperties = {
    padding: "12px 26px",
    borderRadius: 999,
    border: "none",
    cursor: "pointer",
    fontSize: 15,
    fontWeight: 700,
  };

  return (
    <div
      style={{
        minHeight: "100dvh",
        background: "radial-gradient(1000px 500px at 50% -10%, rgba(229,9,20,.25), transparent), #0b0b10",
        color: "#f5f5f7",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        padding: 24,
        textAlign: "center",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 1, color: "#e50914", letterSpacing: "-.04em" }}>A</div>
      <h1 style={{ fontSize: 26, margin: 0 }}>Something went wrong</h1>
      <p style={{ color: "#a7a7b3", maxWidth: 440, margin: 0, lineHeight: 1.55 }}>
        AintFlix hit a snag loading — this usually happens right after an update, when your browser
        still holds files from the previous version. A reload fixes it.
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 8 }}>
        <button style={{ ...btn, background: "#e50914", color: "#fff" }} onClick={() => window.location.reload()}>
          Reload AintFlix
        </button>
        <button
          style={{ ...btn, background: "rgba(255,255,255,.1)", color: "#f5f5f7", border: "1px solid rgba(255,255,255,.25)" }}
          onClick={clearCacheAndReload}
        >
          Clear cache &amp; reload
        </button>
        {reset ? (
          <button style={{ ...btn, background: "transparent", color: "#a7a7b3" }} onClick={() => reset()}>
            Try again without reloading
          </button>
        ) : null}
      </div>
    </div>
  );
}
