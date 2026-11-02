"use client";

/** Last-resort error page when the root layout itself fails; plain markup, no app CSS. */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#FAFAF7",
          color: "#1C1E26",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 22 }}>Something broke on our side.</h1>
          <p style={{ color: "#5B5F6B" }}>Please try again.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              background: "#C94D0B",
              color: "#fff",
              border: 0,
              borderRadius: 10,
              padding: "10px 18px",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            Retry
          </button>
          <p>
            <a href="/toolbox/diagnostics" style={{ color: "#1C1E26" }}>
              Run system check
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
