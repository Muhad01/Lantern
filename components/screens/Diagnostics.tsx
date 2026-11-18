"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { LanternMark } from "@/components/Brand";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { APP_VERSION } from "@/lib/shared/links";
import { PROVIDERS } from "@/lib/shared/providers";
import type { Health } from "@/lib/shared/me";

type Level = "ok" | "warn" | "fail" | "running";
type Row = { id: string; label: string; level: Level; detail: string; fix?: string };

type ProviderResult = {
  provider: string;
  source: "user" | "server";
  ok: boolean;
  latencyMs: number;
  models?: number;
  rateLimitRemaining?: number | null;
  message?: string;
  rateLimited?: boolean;
};

const ICON: Record<Level, { glyph: string; label: string }> = {
  ok: { glyph: "✓", label: "OK" },
  warn: { glyph: "⚠", label: "Warning" },
  fail: { glyph: "✗", label: "Problem" },
  running: { glyph: "…", label: "Checking" },
};

const providerName = (id: string) => PROVIDERS.find((p) => p.id === id)?.name ?? id;

// ---------- Individual checks (browser side) ----------

async function checkWebGpu(): Promise<Row> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } }).gpu;
  if (!gpu) {
    return {
      id: "webgpu",
      label: "WebGPU",
      level: "warn",
      detail: "Not supported in this browser.",
      fix: "Use a recent Chrome or Edge for faster on-device voice. Lantern still works without it, just slower.",
    };
  }
  const adapter = await gpu.requestAdapter().catch(() => null);
  return adapter
    ? { id: "webgpu", label: "WebGPU", level: "ok", detail: "Available: on-device models can use your GPU." }
    : {
        id: "webgpu",
        label: "WebGPU",
        level: "warn",
        detail: "Supported, but no GPU adapter was found.",
        fix: "Update your graphics drivers or enable hardware acceleration in browser settings.",
      };
}

async function checkMicrophone(): Promise<Row> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      id: "mic",
      label: "Microphone",
      level: "fail",
      detail: "This browser can't use a microphone.",
      fix: "Use a recent Chrome, Edge, Firefox or Safari over HTTPS.",
    };
  }
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    if (status.state === "granted")
      return { id: "mic", label: "Microphone", level: "ok", detail: "Permission granted." };
    if (status.state === "denied") {
      return {
        id: "mic",
        label: "Microphone",
        level: "fail",
        detail: "Permission blocked.",
        fix: "Click the lock icon in the address bar and allow the microphone for this site.",
      };
    }
    return {
      id: "mic",
      label: "Microphone",
      level: "warn",
      detail: "Not asked yet.",
      fix: "Lantern will ask the first time you talk to it.",
    };
  } catch {
    return {
      id: "mic",
      label: "Microphone",
      level: "warn",
      detail: "This browser doesn't report microphone permission.",
      fix: "Lantern will ask the first time you talk to it.",
    };
  }
}

async function checkVoiceModels(): Promise<Row> {
  if (!("caches" in window)) {
    return {
      id: "voice",
      label: "Voice models (Kokoro, Whisper)",
      level: "warn",
      detail: "This browser can't cache voice models.",
      fix: "Voice will download each session. Use a recent Chrome or Edge.",
    };
  }
  const names = await caches.keys().catch(() => [] as string[]);
  const kokoro = names.some((n) => /kokoro/i.test(n));
  const whisper = names.some((n) => /whisper/i.test(n));
  if (kokoro && whisper)
    return {
      id: "voice",
      label: "Voice models (Kokoro, Whisper)",
      level: "ok",
      detail: "Both downloaded and cached.",
    };
  const missing = [!kokoro && "Kokoro (voice)", !whisper && "Whisper (listening)"]
    .filter(Boolean)
    .join(" and ");
  return {
    id: "voice",
    label: "Voice models (Kokoro, Whisper)",
    level: "warn",
    detail: `${missing} not downloaded yet.`,
    fix: "They download automatically the first time you start a voice session.",
  };
}

function checkWebSpeech(): Row {
  const tts = "speechSynthesis" in window;
  const w = window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const stt = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  if (tts && stt)
    return {
      id: "speech",
      label: "Web Speech",
      level: "ok",
      detail: "Speaking and listening are both supported.",
    };
  if (tts)
    return {
      id: "speech",
      label: "Web Speech",
      level: "warn",
      detail: "Speaking works; built-in listening isn't supported.",
      fix: "Lantern uses its own Whisper model for listening instead.",
    };
  return {
    id: "speech",
    label: "Web Speech",
    level: "warn",
    detail: "Not supported in this browser.",
    fix: "Lantern falls back to its own voice models.",
  };
}

function checkPush(): Row {
  if (!("Notification" in window)) {
    return {
      id: "push",
      label: "Notifications",
      level: "warn",
      detail: "This browser doesn't support notifications.",
      fix: "Install Lantern as an app, or use a recent desktop browser, to get reminders.",
    };
  }
  const p = Notification.permission;
  if (p === "granted") return { id: "push", label: "Notifications", level: "ok", detail: "Allowed." };
  if (p === "denied") {
    return {
      id: "push",
      label: "Notifications",
      level: "warn",
      detail: "Blocked.",
      fix: "Allow notifications for this site in browser settings to get study reminders.",
    };
  }
  return {
    id: "push",
    label: "Notifications",
    level: "warn",
    detail: "Not asked yet.",
    fix: "Lantern will ask when you set your first reminder.",
  };
}

// ---------- Page ----------

export default function DiagnosticsScreen() {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState<Date | null>(null);
  const [copied, setCopied] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    setCopied(false);
    const placeholder = (id: string, label: string): Row => ({
      id,
      label,
      level: "running",
      detail: "Checking…",
    });
    setRows([
      placeholder("internet", "Internet"),
      placeholder("db", "Database (MongoDB Atlas)"),
      placeholder("storage", "File storage"),
      placeholder("providers", "AI providers"),
    ]);

    const healthStarted = performance.now();
    // /api/health answers 503 when the database is down but still sends the full report.
    const health = await fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json() as Promise<Health>)
      .then((h) => (h?.checks ? h : null))
      .catch(() => null);
    const healthMs = Math.round(performance.now() - healthStarted);
    const online = navigator.onLine;

    const server: Row[] = [
      !online
        ? {
            id: "internet",
            label: "Internet",
            level: "fail",
            detail: "This device is offline.",
            fix: "Check your Wi-Fi or network cable.",
          }
        : !health
          ? {
              id: "internet",
              label: "Internet",
              level: "fail",
              detail: "Can't reach the Lantern server.",
              fix: "Check your connection, or whether the server is running.",
            }
          : health.checks.ai.ok
            ? {
                id: "internet",
                label: "Internet",
                level: "ok",
                detail: `Online. Lantern server answered in ${healthMs} ms.`,
              }
            : {
                id: "internet",
                label: "Internet",
                level: "warn",
                detail: "The Lantern server can't reach the internet.",
                fix: "Check the server's outbound network or firewall.",
              },
      health?.checks.database.ok
        ? { id: "db", label: "Database (MongoDB Atlas)", level: "ok", detail: health.checks.database.detail }
        : {
            id: "db",
            label: "Database (MongoDB Atlas)",
            level: "fail",
            detail: "Unreachable.",
            fix: "Check MONGODB_URI in .env.local and that this server's IP is allowed in Atlas → Network Access.",
          },
      health?.checks.storage.ok
        ? { id: "storage", label: "File storage", level: "ok", detail: health.checks.storage.detail }
        : {
            id: "storage",
            label: "File storage",
            level: "fail",
            detail: "Unreachable.",
            fix: "File storage lives in the same Atlas cluster; fix the database first.",
          },
    ];

    let providerRows: Row[];
    const diag = await api<{ providers: ProviderResult[] }>("/api/diagnostics", { body: {} });
    if (!diag.ok) {
      providerRows = [
        diag.status === 401
          ? {
              id: "providers",
              label: "AI providers",
              level: "warn",
              detail: "Sign in to check your providers.",
              fix: "Your keys are per account.",
            }
          : { id: "providers", label: "AI providers", level: "warn", detail: diag.error },
      ];
    } else if (!diag.data.providers.length) {
      providerRows = [
        {
          id: "providers",
          label: "AI providers",
          level: "fail",
          detail: "No provider connected.",
          fix: "Add a key in Settings › AI Providers & Keys. A free Mistral key works.",
        },
      ];
    } else {
      providerRows = diag.data.providers.map((p) => {
        const label = `${providerName(p.provider)}${p.source === "server" ? " (server key)" : ""}`;
        if (!p.ok) {
          return {
            id: `p-${p.provider}`,
            label,
            level: p.rateLimited ? "warn" : "fail",
            detail: p.message ?? "Not working.",
            fix: p.rateLimited
              ? "Wait a minute, or add a second provider as a fallback."
              : "Re-test or replace the key in Settings › AI Providers & Keys.",
          } satisfies Row;
        }
        const limit =
          p.rateLimitRemaining == null ? "" : ` · ${p.rateLimitRemaining} requests left in this window`;
        return {
          id: `p-${p.provider}`,
          label,
          level: p.rateLimitRemaining === 0 ? "warn" : "ok",
          detail: `${p.latencyMs} ms · ${p.models ?? 0} models${limit}`,
        } satisfies Row;
      });
    }

    const browser = await Promise.all([checkWebGpu(), checkMicrophone(), checkVoiceModels()]);
    setRows([...server, ...providerRows, ...browser, checkWebSpeech(), checkPush()]);
    setRanAt(new Date());
    setRunning(false);
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => void run());
    return () => cancelAnimationFrame(id);
  }, [run]);

  async function copyReport() {
    const lines = [
      `Lantern system check · v${APP_VERSION} · ${ranAt?.toISOString() ?? ""}`,
      `Browser: ${navigator.userAgent}`,
      "",
      ...rows.map((r) => `${ICON[r.level].glyph} ${r.label}: ${r.detail}${r.fix ? ` (fix: ${r.fix})` : ""}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const problems = rows.filter((r) => r.level === "fail").length;
  const warnings = rows.filter((r) => r.level === "warn").length;

  return (
    <div className="ln-root auth-shell ln-dots">
      <header className="auth-shell__top">
        <Link className="plain lp-brand" href="/home">
          <LanternMark size={24} />
          <b>Lantern</b>
        </Link>
        <ThemeToggle />
      </header>
      <main className="diag">
        <div className="diag__head">
          <div>
            <span className="ln-label">Toolbox</span>
            <h1 className="h-title">System check</h1>
            <p className="ln-muted" style={{ margin: "4px 0 0" }} aria-live="polite">
              {running
                ? "Running checks…"
                : problems
                  ? `${problems} problem${problems > 1 ? "s" : ""}, ${warnings} warning${warnings === 1 ? "" : "s"}.`
                  : warnings
                    ? `Everything important works. ${warnings} thing${warnings > 1 ? "s" : ""} to know.`
                    : "Everything works."}
            </p>
          </div>
          <div className="ln-row">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={run} disabled={running}>
              Run again
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--primary"
              onClick={copyReport}
              disabled={running || !rows.length}
            >
              <Icon name={copied ? "check" : "copy"} size={16} />
              {copied ? "Copied" : "Copy report"}
            </button>
          </div>
        </div>
        <ul className="ln-card diag__rows">
          {rows.map((r) => (
            <li key={r.id} className="diag__row" data-level={r.level}>
              <span className="diag__icon" role="img" aria-label={ICON[r.level].label}>
                {r.level === "running" ? <span className="ln-spin" /> : ICON[r.level].glyph}
              </span>
              <span className="diag__text">
                <b>{r.label}</b>
                <span>{r.detail}</span>
                {r.fix && <span className="diag__fix">{r.fix}</span>}
              </span>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
