"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";
import { Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";
import { signOut as signOutUser } from "@/lib/client/signout";
import { useMe } from "@/lib/client/me";

const COOLDOWN = 60;

/** /verify: "Verify your email" with a resend button and 60 s cooldown (spec 01). */
export default function VerifyScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const me = useMe();
  // The sign-up request just sent the first email, so start in cooldown.
  const [wait, setWait] = useState(COOLDOWN);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(
    params.get("error") === "invalid"
      ? { kind: "error", text: "That link has expired or was already used. Send yourself a new one." }
      : null,
  );

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    const r = await api<{ retryAfter?: number; alreadyVerified?: boolean }>("/api/auth/verify/resend", {
      body: {},
    });
    if (r.ok && r.data.alreadyVerified) {
      router.replace("/home");
      router.refresh();
      return;
    }
    if (r.ok) {
      setMessage({ kind: "ok", text: "Sent. Check your inbox (and the spam folder, just in case)." });
      setWait(r.data.retryAfter ?? COOLDOWN);
    } else {
      setMessage({ kind: "error", text: r.error });
      if (r.retryAfter) setWait(r.retryAfter);
    }
  }

  async function signOut() {
    await signOutUser();
    router.replace("/signin");
    router.refresh();
  }

  return (
    <AuthShell>
      <Lumi width={56} float wave />
      <h1 className="h-sec">Verify your email</h1>
      <p className="ln-muted">
        We sent a confirmation link to <b style={{ color: "var(--ink)" }}>{me?.email ?? "your inbox"}</b>.
        Open it to start learning.
      </p>
      {message && (
        <div
          className={`ln-banner ${message.kind === "error" ? "ln-banner--danger" : ""}`}
          role={message.kind === "error" ? "alert" : "status"}
          style={message.kind === "ok" ? { background: "var(--success-soft)" } : undefined}
        >
          {message.text}
        </div>
      )}
      <button
        type="button"
        className="ln-btn ln-btn--primary ln-btn--block"
        onClick={resend}
        disabled={wait > 0}
      >
        {wait > 0 ? `Resend email in ${wait}s` : "Resend email"}
      </button>
      <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={signOut}>
        Use a different account
      </button>
    </AuthShell>
  );
}
