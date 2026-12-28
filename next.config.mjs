/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://image.tmdb.org",
      "media-src 'self' blob: https://archive.org https://*.archive.org https://storage.googleapis.com https://interactive-examples.mdn.mozilla.net https://test-videos.co.uk",
      "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com",
      "connect-src 'self' https://challenges.cloudflare.com",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { remotePatterns: [{ protocol: "https", hostname: "image.tmdb.org" }] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // HTML must revalidate so a new deploy never strands users on stale
      // JS chunk references; hashed static assets stay immutable.
      {
        source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};
export default nextConfig;
