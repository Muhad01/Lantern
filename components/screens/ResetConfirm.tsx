"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import { api } from "@/lib/client/api";

/** Rough strength hint (spec 01: "strength hint"). Length matters most. */
function strength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (pw.length < 8) return { score: 0, label: "Too short: use at least 8 characters" };
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (pw.length >= 14 || (pw.length >= 10 && variety >= 3)) return { score: 3, label: "Strong" };
  if (pw.length >= 10 || variety >= 3) return { score: 2, label: "Good" };
  return { score: 1, label: "Okay: longer is stronger" };
}

/** /reset/confirm?token=…: choose a new password, then sign in. */
export default function ResetConfirmScreen() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [valid, setValid] = useState<boolean | null>(token ? null : false);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = strength(pw);

  useEffect(() => {
    if (!token) return;
    void api<{ valid: boolean }>(`/api/auth/reset/confirm?token=${encodeURIComponent(token)}`).then((r) =>
      setValid(r.ok ? r.data.valid : false),
    );
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pw !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await api<{ redirect: string }>("/api/auth/reset/confirm", { body: { token, password: pw } });
    if (r.ok) router.replace(r.data.redirect);
    else {
      setError(r.error);
      setBusy(false);
    }
  }

  if (valid === false) {
    return (
      <AuthShell>
        <h1 className="h-sec">This link has expired</h1>
        <p className="ln-muted">Reset links work for 1 hour and only once. Ask for a fresh one.</p>
        <Link className="ln-btn ln-btn--primary ln-btn--block" href="/reset">
          Send a new link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1 className="h-sec">Choose a new password</h1>
      <form onSubmit={onSubmit} className="auth-form">
        {error && (
          <div className="ln-banner ln-banner--danger" role="alert">
            {error}
          </div>
        )}
        <label className="auth-field">
          New password
          <input
            className="ln-input"
            type="password"
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            minLength={8}
            required
            aria-describedby="pw-strength"
          />
        </label>
        <div id="pw-strength" className="pw-strength" aria-live="polite">
          <div className="pw-meter" data-score={pw ? s.score : 0}>
            <i />
            <i />
            <i />
          </div>
          <span className="ln-muted">{pw ? s.label : "Use at least 8 characters"}</span>
        </div>
        <label className="auth-field">
          Confirm password
          <input
            className="ln-input"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </label>
        <button
          className="ln-btn ln-btn--primary ln-btn--block"
          type="submit"
          disabled={busy || valid === null}
        >
          Save new password
        </button>
      </form>
    </AuthShell>
  );
}
