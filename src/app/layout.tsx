import type { Metadata, Viewport } from "next";
import "./globals.css";
import ChunkGuard from "@/components/ChunkGuard";

export const metadata: Metadata = {
  title: { default: "AintFlix — Movies, Series & Anime", template: "%s · AintFlix" },
  description:
    "AintFlix is a premium streaming experience: smart recommendations, Top 10, an anime hub with sub/dub and custom lists, kids & adult age modes, watch history and deep customization.",
  applicationName: "AintFlix",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "AintFlix — Movies, Series & Anime",
    description: "Every story. One place. Smart picks, anime simulcasts, kids-safe mode and more.",
    type: "website",
    siteName: "AintFlix",
  },
  twitter: { card: "summary_large_image", title: "AintFlix", description: "Every story. One place." },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0b10",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" style={{ background: "#000" }}>
      <body style={{ background: "#0b0b10" }}><ChunkGuard />{children}</body>
    </html>
  );
}
