"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Health } from "@/lib/shared/me";

const LABEL = {
  checking: "Checking services…",
  ok: "All services online",
  degraded: "Some services degraded",
  down: "Service unavailable",
} as const;

/** Service status pill (spec 01), driven by GET /api/health. Re-checks every minute. */
export default function StatusPill({ style }: { style?: CSSProperties }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        const data = (await res.json()) as Health;
        if (alive) {
          setHealth(data);
          setFailed(false);
        }
      } catch {
        if (alive) setFailed(true);
      }
    };
    void check();
    const t = setInterval(check, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const status = failed ? "down" : (health?.status ?? "checking");
  const dot = { ok: "ln-dot--ok", degraded: "ln-dot--accent", down: "ln-dot--bad", checking: "" }[status];
  const detail = health
    ? Object.entries(health.checks)
        .map(([k, v]) => `${k}: ${v.ok ? "ok" : "down"} (${v.detail})`)
        .join("\n")
    : undefined;

  return (
    // Links to the system check for details (spec 02).
    <a
      className="ln-chip"
      href="/toolbox/diagnostics"
      title={detail ? `${detail}\n\nOpen the system check` : "Open the system check"}
      style={{ textDecoration: "none", ...style }}
    >
      <span
        className={`ln-dot ${dot}`}
        style={status === "checking" ? { background: "var(--border-strong)" } : undefined}
      />
      <span role="status">{LABEL[status]}</span>
    </a>
  );
}
