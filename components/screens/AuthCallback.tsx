"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AuthShell from "@/components/AuthShell";
import { Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";

/** /auth/callback: finishes Google sign-in (spec 01 §2). Never shows raw errors. */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice; a code can only be used once
    started.current = true;
    const code = params.get("code");
    const state = params.get("state");
    const googleError = params.get("error");
    if (googleError || !code || !state) {
      // Effect-driven state is fine here: it's the result of reading the URL once on mount.
      queueMicrotask(() =>
        setError(
          googleError === "access_denied"
            ? "You cancelled the Google sign-in."
            : "Google didn't send us back a sign-in.",
        ),
      );
      return;
    }
    void api<{ redirect: string }>("/api/auth/google/callback", { body: { code, state } }).then((r) => {
      if (r.ok) {
        router.replace(r.data.redirect);
        router.refresh();
      } else {
        setError(r.error);
      }
    });
  }, [params, router]);

  if (error) {
    return (
      <AuthShell>
        <div
          className="ln-toast__icon"
          style={{ background: "var(--danger-soft)", color: "var(--danger)", width: 44, height: 44 }}
        >
          <svg className="ln-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 8v5M12 16.5v.5" />
            <circle cx="12" cy="12" r="9" />
          </svg>
        </div>
        <h1 className="h-sec">We couldn&apos;t sign you in</h1>
        <p className="ln-muted" role="alert">
          {error}
        </p>
        <div className="ln-row" style={{ justifyContent: "center" }}>
          <a className="ln-btn ln-btn--primary" href="/api/auth/google">
            Try again
          </a>
          <a className="ln-btn ln-btn--secondary" href="/signin">
            Use email instead
          </a>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Lumi width={56} float />
      <div className="auth-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <h1 className="h-sec" role="status">
        Authenticating
      </h1>
      <p className="ln-muted">Processing your Google authentication…</p>
    </AuthShell>
  );
}
