"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import { api } from "@/lib/client/api";

/** /reset: request a reset link. Always ends on "Check your inbox", even for unknown emails (spec 01). */
export default function ResetScreen() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") || "");
    setBusy(true);
    setError(null);
    const r = await api("/api/auth/reset", { body: { email } });
    setBusy(false);
    if (r.ok) setSentTo(email);
    else setError(r.error);
  }

  if (sentTo) {
    return (
      <AuthShell>
        <div className="ln-tile" aria-hidden="true">
          <svg className="ln-icon" viewBox="0 0 24 24" width="22" height="22">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
          </svg>
        </div>
        <h1 className="h-sec">Check your inbox</h1>
        <p className="ln-muted">
          If there&apos;s a Lantern account for <b style={{ color: "var(--ink)" }}>{sentTo}</b>, a reset link
          is on its way. It works for 1 hour.
        </p>
        <Link className="ln-btn ln-btn--secondary ln-btn--block" href="/signin">
          Back to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="h-sec">Reset your password</h1>
      <p className="ln-muted">Enter the email you signed up with and we&apos;ll send you a link.</p>
      <form onSubmit={onSubmit} className="auth-form">
        {error && (
          <div className="ln-banner ln-banner--danger" role="alert">
            {error}
          </div>
        )}
        <label className="auth-field">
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
        <button className="ln-btn ln-btn--primary ln-btn--block" type="submit" disabled={busy}>
          Send reset link
        </button>
      </form>
      <Link href="/signin" className="ln-link">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
