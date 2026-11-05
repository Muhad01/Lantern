"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { LanternMark, Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { LANGUAGES, type Language } from "@/lib/shared/languages";
import { DEFAULT_OLLAMA_URL, PROVIDERS, type ProviderId } from "@/lib/shared/providers";
import type { Me } from "@/lib/shared/me";

type Step = Me["onboardingStep"];
const STEPS: Step[] = ["language", "intro", "connect"];

/** /onboarding (spec 01 §3): language → intro → connect your AI → Home + tour. */
export default function OnboardingScreen() {
  const me = useMe();
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);

  // Resume at the first incomplete step (spec 01 edge case).
  const current: Step | null = step ?? me?.onboardingStep ?? null;
  // Step C is hidden when the server already has keys in .env.
  const skipConnect = (me?.serverProviders.length ?? 0) > 0;
  const total = skipConnect ? 2 : 3;
  const index = current ? STEPS.indexOf(current) + 1 : 1;

  async function go(next: Step) {
    setStep(next);
    await updateMe({ onboardingStep: next });
  }

  async function finish() {
    const r = await updateMe({ completeOnboarding: true });
    if (r.ok) {
      router.replace("/home");
      router.refresh();
    }
  }

  return (
    <div className="ln-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <div
        className="ln-dots"
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "24px 32px 48px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}
        >
          <span style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <LanternMark />
            <b>Lantern</b>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="ln-muted" style={{ fontSize: "13px" }}>
              Step {Math.min(index, total)} of {total}
            </span>
            <ThemeToggle />
          </span>
        </div>
        <div className="bar" style={{ width: "100%", maxWidth: "720px", margin: "12px 0 32px" }}>
          <i
            style={{
              width: `${(Math.min(index, total) / total) * 100}%`,
              transition: "width var(--dur-slow) ease-out",
            }}
          />
        </div>

        {!me || !current ? (
          <div
            style={{ width: "100%", maxWidth: 720, display: "flex", flexDirection: "column", gap: 12 }}
            aria-busy="true"
          >
            <div className="ln-skel" style={{ height: 36, width: "60%" }} />
            <div className="ln-skel" style={{ height: 240 }} />
          </div>
        ) : current === "language" ? (
          <LanguageStep initial={me.language} onDone={() => go("intro")} />
        ) : current === "intro" ? (
          <IntroStep
            name={me.fullName}
            onBack={() => go("language")}
            onDone={() => (skipConnect ? finish() : go("connect"))}
          />
        ) : (
          <ConnectStep onBack={() => go("intro")} onDone={finish} />
        )}
      </div>
    </div>
  );
}

// ---------- Step A: language ----------

function LanguageStep({ initial, onDone }: { initial: Language; onDone: () => void }) {
  const [lang, setLang] = useState<Language>(initial);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const r = await updateMe({ language: lang });
    if (r.ok) onDone();
    else setBusy(false);
  }

  return (
    <div className="onb-lang">
      <div className="onb-hello" aria-hidden="true">
        {LANGUAGES.slice(0, 7).map((l, i) => (
          <span key={l.code} className="onb-bubble" style={{ ["--i" as string]: i }}>
            {l.hello}
          </span>
        ))}
        <Lumi width={120} float wave />
      </div>
      <div className="onb-lang__form">
        <h1 className="h-title">Which language should I speak with you?</h1>
        <p className="ln-muted" style={{ margin: 0 }}>
          English is set up already. You can change this later in Settings.
        </p>
        <div role="radiogroup" aria-label="Language" className="onb-lang__grid">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={lang === l.code}
              className="ln-option"
              onClick={() => setLang(l.code)}
            >
              <span>
                {l.label}
                {"note" in l && (
                  <span className="ln-muted" style={{ fontWeight: 400 }}>
                    {" "}
                    ({l.note})
                  </span>
                )}
              </span>
              {lang === l.code && (
                <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              )}
            </button>
          ))}
        </div>
        {lang !== "en" && (
          <div className="ln-banner ln-banner--warn" role="note">
            The tutor&apos;s voice stays in English; recognition and OCR for this language need an extra
            download.
          </div>
        )}
        <button
          type="button"
          className="ln-btn ln-btn--primary"
          style={{ alignSelf: "flex-end", minWidth: 140 }}
          onClick={confirm}
          disabled={busy}
        >
          Confirm
        </button>
      </div>
    </div>
  );
}

// ---------- Step B: intro story (typewriter) ----------

function useTypewriter(text: string, speed = 32) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setCount(text.length));
      return () => cancelAnimationFrame(id);
    }
    const t = setInterval(() => setCount((c) => (c >= text.length ? c : c + 1)), speed);
    return () => clearInterval(t);
  }, [text, speed]);
  return { shown: text.slice(0, count), done: count >= text.length, finish: () => setCount(text.length) };
}

function IntroStep({ name, onBack, onDone }: { name: string; onBack: () => void; onDone: () => void }) {
  const first = name.split(" ")[0];
  const line1 = `Hi${first && first !== "You" ? ` ${first}` : ""}. Your notes, your pace, a tutor that never gets tired.`;
  const line2 = "Let's take a look.";
  const a = useTypewriter(line1);
  const b = useTypewriter(a.done ? line2 : "", 40);
  const done = a.done && b.done;

  return (
    <div className="onb-intro">
      <button
        type="button"
        className="onb-intro__stage"
        onClick={() => (done ? onDone() : (a.finish(), b.finish()))}
        aria-label={done ? "Continue" : "Show all text"}
      >
        <Lumi width={88} float />
        <p className="onb-intro__text" aria-live="polite">
          {a.shown}
          {a.done && (
            <>
              <br />
              <span className="ln-pen-green">{b.shown}</span>
            </>
          )}
          <span className="onb-caret" aria-hidden="true" />
        </p>
        <span className="ln-muted" style={{ fontSize: 13 }}>
          {done ? "Click to continue" : "Click to skip ahead"}
        </span>
      </button>
      <div style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
        <button type="button" className="ln-btn ln-btn--ghost" onClick={onBack}>
          Back
        </button>
        <button type="button" className="ln-btn ln-btn--primary" style={{ minWidth: 140 }} onClick={onDone}>
          Continue
        </button>
      </div>
    </div>
  );
}

// ---------- Step C: connect your AI ----------

type TestState =
  | { kind: "idle" }
  | { kind: "testing" }
  | { kind: "ok"; models: number }
  | { kind: "error"; message: string };

function ConnectStep({ onBack, onDone }: { onBack: () => void; onDone: () => Promise<void> }) {
  const [selected, setSelected] = useState<ProviderId>("gemini");
  const [connected, setConnected] = useState<Partial<Record<ProviderId, string>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ keys: { provider: ProviderId; last4: string | null; status: string }[] }>("/api/keys").then(
      (r) => {
        if (!r.ok) return;
        const map: Partial<Record<ProviderId, string>> = {};
        for (const k of r.data.keys) if (k.status === "connected") map[k.provider] = k.last4 ?? "local";
        setConnected(map);
      },
    );
  }, []);

  const anyConnected = Object.keys(connected).length > 0;

  async function finish() {
    setBusy(true);
    await onDone();
    setBusy(false);
  }

  return (
    <div style={{ width: "100%", maxWidth: "720px", display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
        <Lumi width={56} float wave />
        <div>
          <h1 className="h-title">Bring your own AI</h1>
          <p className="ln-muted" style={{ margin: "4px 0 0" }}>
            Lantern is free and open source. Connect a provider. Your key stays encrypted on the server.
          </p>
        </div>
      </div>
      <div className="onb-providers">
        {PROVIDERS.filter((p) => p.onboarding).map((p) =>
          p.id === selected ? (
            <ProviderForm
              key={p.id}
              provider={p}
              last4={connected[p.id]}
              onConnected={(last4) => setConnected((c) => ({ ...c, [p.id]: last4 }))}
            />
          ) : (
            <button key={p.id} type="button" className="onb-provider" onClick={() => setSelected(p.id)}>
              <span className="ln-provider__logo">{p.logo}</span>
              <span style={{ flex: "1" }}>
                <b>{p.name}</b>{" "}
                {(p.badges as readonly string[]).includes("Local") && (
                  <span className="ln-badge ln-badge--neutral">Local</span>
                )}
                <span className="ln-muted" style={{ display: "block", fontSize: "13px" }}>
                  {p.blurb}
                </span>
              </span>
              {connected[p.id] && <span className="ln-badge ln-badge--success">Connected</span>}
            </button>
          ),
        )}
      </div>
      {!anyConnected && (
        <p className="ln-muted" style={{ margin: 0, fontSize: 13 }}>
          You can skip this. Lantern will remind you to add a key before your first lesson.
        </p>
      )}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingTop: "8px",
          gap: 8,
        }}
      >
        <button type="button" className="ln-btn ln-btn--ghost" onClick={onBack}>
          Back
        </button>
        <span style={{ display: "flex", gap: 8 }}>
          {!anyConnected && (
            <button type="button" className="ln-btn ln-btn--secondary" onClick={finish} disabled={busy}>
              Skip for now
            </button>
          )}
          <button
            type="button"
            className="ln-btn ln-btn--primary"
            style={{ minWidth: "140px" }}
            onClick={finish}
            disabled={busy || !anyConnected}
          >
            Continue
          </button>
        </span>
      </div>
    </div>
  );
}

function ProviderForm({
  provider,
  last4,
  onConnected,
}: {
  provider: (typeof PROVIDERS)[number];
  last4?: string;
  onConnected: (last4: string) => void;
}) {
  const [value, setValue] = useState(provider.needsKey ? "" : DEFAULT_OLLAMA_URL);
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: "idle" });
  const inputId = `key-${provider.id}`;

  async function runTest() {
    setTest({ kind: "testing" });
    const r = await api<{ ok: boolean; models?: number; message?: string }>("/api/keys", {
      body: provider.needsKey
        ? { provider: provider.id, key: value }
        : { provider: provider.id, baseUrl: value },
    });
    if (!r.ok) setTest({ kind: "error", message: r.error });
    else if (!r.data.ok) setTest({ kind: "error", message: r.data.message ?? "That didn't work." });
    else {
      setTest({ kind: "ok", models: r.data.models ?? 0 });
      setValue(provider.needsKey ? "" : value); // the key never stays in the browser
      onConnected(provider.needsKey ? value.slice(-4) : "local");
    }
  }

  return (
    <div className="onb-provider onb-provider--open">
      <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
        <span className="ln-provider__logo">{provider.logo}</span>
        <div style={{ flex: "1" }}>
          <b>{provider.name}</b>{" "}
          {provider.badges.map((b) => (
            <span
              key={b}
              className={`ln-badge ${b === "Recommended" ? "ln-badge--success" : b === "Local" ? "ln-badge--neutral" : "ln-badge--accent"}`}
              style={{ marginRight: 4 }}
            >
              {b}
            </span>
          ))}
          <div className="ln-muted" style={{ fontSize: "13px" }}>
            {provider.blurb}
          </div>
        </div>
      </div>
      <label
        htmlFor={inputId}
        style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "500" }}
      >
        {provider.needsKey ? "API key" : "Ollama address"}
      </label>
      <span style={{ display: "flex", gap: "8px", marginTop: -8 }}>
        <input
          id={inputId}
          className="ln-input ln-mono"
          type={provider.needsKey && !show ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          placeholder={
            provider.needsKey
              ? last4
                ? `Saved key ••••${last4}. Paste a new one to replace it`
                : "Paste your key"
              : DEFAULT_OLLAMA_URL
          }
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (test.kind !== "testing") setTest({ kind: "idle" });
          }}
          style={{ flex: "1" }}
        />
        {provider.needsKey && (
          <button
            type="button"
            className="ln-btn ln-btn--secondary"
            aria-label={show ? "Hide key" : "Show key"}
            aria-pressed={show}
            onClick={() => setShow((s) => !s)}
          >
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              {show ? (
                <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.4 3.5M6.6 6.6C4.5 8 3 10 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1" />
              ) : (
                <>
                  <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        )}
      </span>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <a href={provider.keyUrl} className="ln-link" target="_blank" rel="noreferrer">
          {provider.needsKey ? "Where do I get this key? ↗" : "Get Ollama ↗"}
        </a>
        <button
          type="button"
          className="ln-btn ln-btn--secondary"
          onClick={runTest}
          disabled={test.kind === "testing" || !value.trim()}
        >
          {test.kind === "testing" && <span className="ln-spin" aria-hidden="true" />}
          Test connection
        </button>
      </div>
      <div aria-live="polite">
        {test.kind === "ok" && (
          <div className="onb-result onb-result--ok">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Connected · {test.models} models available
          </div>
        )}
        {test.kind === "idle" && last4 && (
          <div className="onb-result onb-result--ok">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Connected{last4 !== "local" ? ` · key ending ${last4}` : ""}
          </div>
        )}
        {test.kind === "error" && (
          <div className="onb-result onb-result--error" role="alert">
            {test.message}
          </div>
        )}
      </div>
    </div>
  );
}
