/** get() may return a quoted/weak ETag while ifMatch expects the bare value. */
export function normalizeEtag(etag: string | null | undefined): string | null {
  if (!etag) return null;
  const bare = etag.trim().replace(/^W\//i, "").replace(/^"(.*)"$/, "$1").trim();
  return bare || null;
}
