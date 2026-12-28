"use client";
import ErrorScreen from "@/components/ErrorScreen";

/** Last-resort boundary: replaces the root layout itself if that crashes. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0b0b10" }}>
        <ErrorScreen reset={reset} />
      </body>
    </html>
  );
}
