"use client";
import { useEffect } from "react";

/**
 * Stale-deployment recovery. After a new deploy, a tab holding old HTML can
 * request JS chunks that no longer exist (ChunkLoadError) and crash to a
 * black screen. Detect that and reload ONCE to fetch fresh HTML/chunks.
 * Guard: at most one auto-reload per 60s per tab, so a genuinely broken
 * build falls through to the error boundary instead of looping.
 */
const KEY = "af-chunk-reload-at";

function isChunkError(msg: string): boolean {
  return (
    /ChunkLoadError/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  );
}

export default function ChunkGuard() {
  useEffect(() => {
    const maybeReload = (msg: string) => {
      if (!isChunkError(msg)) return;
      try {
        const last = Number(sessionStorage.getItem(KEY) ?? 0);
        if (Date.now() - last < 60_000) return; // already tried: error UI shows
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* storage blocked: still reload once via location */
      }
      window.location.reload();
    };
    const onError = (e: ErrorEvent) => maybeReload(e.message ?? "");
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { name?: string; message?: string } | string | undefined;
      maybeReload(typeof r === "string" ? r : `${r?.name ?? ""} ${r?.message ?? ""}`);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
