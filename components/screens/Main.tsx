"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import StatusPill from "@/components/StatusPill";
import { LanternMark, Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";

const QUOTES = [
  {
    before: "Bring your slides, your notes, your own AI key. Lantern ",
    mark: "teaches from what you already have",
    after: ", out loud and on the board.",
  },
  {
    before: "Stuck on page 14? Ask. Lantern explains it with ",
    mark: "your lecturer's own slide",
    after: " up on the board.",
  },
  {
    before: "No credits, no paywall. ",
    mark: "Free and open source",
    after: ", running on the AI you choose.",
  },
];
const ROTATE_MS = 6000;

const ERRORS: Record<string, string> = {
  google_unavailable: "Google sign-in isn't set up on this server yet. Use email and password.",
  unavailable: "Lantern couldn't reach its database. Check the status below and try again.",
};

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"
      fill="#4285F4"
    />
    <path
      d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"
      fill="#34A853"
    />
    <path d="M6.4 14a6 6 0 0 1 0-4V7.4H3.1a10 10 0 0 0 0 9.2z" fill="#FBBC05" />
    <path
      d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"
      fill="#EA4335"
    />
  </svg>
);

export default function MainScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup">(
    params.get("mode") === "signup" ? "signup" : "signin",
  );
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(ERRORS[params.get("error") ?? ""] ?? null);
  const [quote, setQuote] = useState(0);
  const next = params.get("next");
  const signup = mode === "signup";

  useEffect(() => {
    void api<{ googleEnabled: boolean }>("/api/auth/config").then((r) =>
      setGoogleEnabled(r.ok && r.data.googleEnabled),
    );
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setQuote((q) => (q + 1) % QUOTES.length), ROTATE_MS);
    return () => clearInterval(t);
  }, []);

  function switchMode(m: "signin" | "signup") {
    setMode(m);
    setError(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await api<{ redirect: string }>(signup ? "/api/auth/signup" : "/api/auth/signin", {
      body: {
        name: signup ? form.get("name") : undefined,
        email: form.get("email"),
        password: form.get("password"),
        next: signup ? undefined : next,
      },
    });
    if (r.ok) {
      router.replace(r.data.redirect);
      router.refresh();
    } else {
      setError(r.error);
      setBusy(false);
    }
  }

  const googleHref = `/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const q = QUOTES[quote];

  return (
    <div className="ln-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", minHeight: "100vh", background: "var(--bg)" }}>
        <section
          style={{
            flex: "2 1 420px",
            display: "flex",
            flexDirection: "column",
            padding: "32px 48px",
            boxSizing: "border-box",
            gap: "24px",
          }}
          className="signin-left"
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Link className="plain lp-brand" href="/">
              <LanternMark size={26} />
              <b>Lantern</b>
            </Link>
            <ThemeToggle style={{ marginLeft: "auto" }} />
          </div>

          <form
            onSubmit={onSubmit}
            style={{
              margin: "auto",
              width: "100%",
              maxWidth: "360px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <h1 className="h-title" style={{ textAlign: "center" }}>
              {signup ? "Create your account" : "Welcome to Lantern"}
            </h1>
            <p className="ln-muted" style={{ margin: "0 0 8px", textAlign: "center" }}>
              Learn anything from your own notes.
            </p>

            {params.get("reset") === "1" && !error && (
              <div className="ln-banner" role="status" style={{ background: "var(--success-soft)" }}>
                Password updated. Sign in with your new password.
              </div>
            )}
            {error && (
              <div className="ln-banner ln-banner--danger" role="alert">
                {error}
              </div>
            )}

            <a
              className="ln-btn ln-btn--secondary ln-btn--block"
              href={googleEnabled === false ? undefined : googleHref}
              aria-disabled={googleEnabled === false}
              title={googleEnabled === false ? "Google sign-in isn't set up on this server" : undefined}
              style={{
                height: "44px",
                ...(googleEnabled === false ? { opacity: 0.5, pointerEvents: "none" } : {}),
              }}
            >
              <GoogleIcon />
              Continue with Google
            </a>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                color: "var(--ink-2)",
                fontSize: "13px",
              }}
            >
              <span className="hr" style={{ flex: "1" }} />
              or
              <span className="hr" style={{ flex: "1" }} />
            </div>

            {signup && (
              <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "500" }}>
                Name
                <input
                  className="ln-input"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  required
                />
              </label>
            )}
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "500" }}>
              Email
              <input
                className="ln-input"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@university.edu"
                required
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "500" }}>
              <span style={{ display: "flex", justifyContent: "space-between" }}>
                Password
                {!signup && (
                  <Link href="/reset" style={{ fontWeight: "400", fontSize: "13px" }}>
                    Forgot password?
                  </Link>
                )}
              </span>
              <input
                className="ln-input"
                name="password"
                type="password"
                autoComplete={signup ? "new-password" : "current-password"}
                placeholder={signup ? "At least 8 characters" : "••••••••"}
                minLength={signup ? 8 : undefined}
                required
              />
            </label>

            <button
              className="ln-btn ln-btn--primary ln-btn--block"
              type="submit"
              disabled={busy}
              style={{ height: "44px" }}
            >
              {busy ? <span className="ln-spin" aria-hidden="true" /> : null}
              {signup ? "Create account" : "Sign in"}
            </button>

            <p style={{ margin: "4px 0 0", textAlign: "center", color: "var(--ink-2)" }}>
              {signup ? "Already have an account? " : "Need an account? "}
              <button
                type="button"
                className="ln-link link-button"
                onClick={() => switchMode(signup ? "signin" : "signup")}
              >
                {signup ? "Sign in" : "Sign up"}
              </button>
            </p>
          </form>

          <p className="ln-muted" style={{ margin: 0, fontSize: "12px", textAlign: "center" }}>
            By continuing you agree to the <Link href="/terms">Terms</Link> and{" "}
            <Link href="/privacy">Privacy policy</Link>.
          </p>
        </section>

        <section
          className="ln-dots"
          style={{
            flex: "3 1 520px",
            backgroundColor: "var(--accent-soft)",
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "48px",
            boxSizing: "border-box",
          }}
        >
          <figure
            style={{
              margin: "0",
              maxWidth: "460px",
              background: "var(--ink)",
              color: "var(--on-ink)",
              borderRadius: "var(--radius-lg)",
              padding: "32px",
              boxShadow: "var(--shadow-pop)",
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            <blockquote
              key={quote}
              className="quote-fade"
              aria-live="polite"
              style={{
                margin: "0",
                fontSize: "22px",
                lineHeight: "32px",
                fontWeight: "500",
                minHeight: "128px",
              }}
            >
              {q.before}
              <span
                style={{
                  background: "var(--accent)",
                  color: "#1C1E26",
                  padding: "0 6px",
                  borderRadius: "4px",
                }}
              >
                {q.mark}
              </span>
              {q.after}
            </blockquote>
            <figcaption
              style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "13px", opacity: ".8" }}
            >
              <span className="onink-lumi">
                <Lumi width={28} />
              </span>
              Lantern · free and open source
            </figcaption>
            <div style={{ display: "flex", gap: "6px" }}>
              {QUOTES.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className="quote-dot"
                  aria-label={`Show message ${i + 1}`}
                  aria-pressed={i === quote}
                  onClick={() => setQuote(i)}
                />
              ))}
            </div>
          </figure>
          <StatusPill style={{ position: "absolute", right: "24px", bottom: "24px" }} />
        </section>
      </div>
    </div>
  );
}
