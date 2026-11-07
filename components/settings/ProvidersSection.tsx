"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/overlay";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { refreshMe } from "@/lib/client/me";
import { refreshModels } from "@/lib/client/models";
import { toast } from "@/lib/client/toast";
import { DEFAULT_OLLAMA_URL, PROVIDERS, type ProviderId, type ProviderInfo } from "@/lib/shared/providers";
import type { ApiKeySummary } from "@/lib/shared/me";
import { SectionHead } from "./ui";

type KeysState = { keys: ApiKeySummary[]; serverProviders: ProviderId[] };
type TestResult =
  | { state: "idle" }
  | { state: "testing" }
  | { state: "ok"; models: string[]; latencyMs?: number }
  | { state: "error"; message: string };

const FREE_TIER = new Set(["mistral", "gemini", "groq", "openrouter"]);
const GROUPS: { title: string; kind: ProviderInfo["kind"] }[] = [
  { title: "Language models", kind: "llm" },
  { title: "Voice", kind: "tts" },
  { title: "Web research", kind: "search" },
];

async function afterChange() {
  await Promise.all([refreshModels(), refreshMe()]);
}

/** Settings › AI Providers & API Keys (spec 03). */
export default function ProvidersSection() {
  const [data, setData] = useState<KeysState | null>(null);
  const [editing, setEditing] = useState<ProviderInfo | null>(null);

  const load = useCallback(async () => {
    const r = await api<KeysState>("/api/keys");
    if (r.ok) setData(r.data);
    else toast(r.error, "error");
  }, []);

  useEffect(() => {
    // Data fetch on mount; the state update happens after the network round trip.
    void Promise.resolve().then(load);
  }, [load]);

  if (!data) return <div className="ln-skel" style={{ height: 420 }} aria-busy="true" />;

  const byId = new Map(data.keys.map((k) => [k.provider, k]));
  const mistralReady =
    byId.get("mistral")?.status === "connected" || data.serverProviders.includes("mistral");

  return (
    <>
      <SectionHead title="AI Providers & Keys">
        Lantern runs on your own API keys. Keys are encrypted on the server and never shown again after
        saving.
      </SectionHead>

      <div className={`ln-banner ${mistralReady ? "set-banner--ok" : "ln-banner--warn"}`} role="status">
        <Icon name={mistralReady ? "check" : "sparkle"} size={16} />
        {mistralReady ? (
          <span>
            <b>Free setup active:</b> Mistral free mode + on-device voice. Add other providers anytime.
          </span>
        ) : (
          <span>
            <b>Start free:</b> a Mistral key in free mode runs everything at $0. No card needed.
          </span>
        )}
      </div>

      {GROUPS.map((g) => (
        <div key={g.kind} className="set-group">
          <h3 className="set-subhead">{g.title}</h3>
          <div className="ln-card set-providers">
            {PROVIDERS.filter((p) => p.kind === g.kind).map((p) => (
              <ProviderRow
                key={p.id}
                provider={p}
                saved={byId.get(p.id)}
                server={data.serverProviders.includes(p.id)}
                onEdit={() => setEditing(p)}
                onChanged={load}
              />
            ))}
          </div>
        </div>
      ))}

      {editing && (
        <KeyModal
          provider={editing}
          saved={byId.get(editing.id as ProviderId)}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
            await afterChange();
          }}
        />
      )}
    </>
  );
}

function ProviderRow({
  provider: p,
  saved,
  server,
  onEdit,
  onChanged,
}: {
  provider: ProviderInfo;
  saved?: ApiKeySummary;
  server: boolean;
  onEdit: () => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<"test" | "remove" | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function test() {
    setBusy("test");
    const r = await api<{ ok: boolean; models?: string[]; message?: string }>("/api/keys/test", {
      body: { provider: p.id },
    });
    setBusy(null);
    if (!r.ok) toast(r.error, "error");
    else if (r.data.ok) toast(`${p.name}: connected · ${r.data.models?.length ?? 0} models`);
    else toast(`${p.name}: ${r.data.message}`, "error");
    await onChanged();
    await afterChange();
  }

  async function remove() {
    setBusy("remove");
    const r = await api(`/api/keys/${p.id}`, { method: "DELETE" });
    setBusy(null);
    setConfirmRemove(false);
    if (r.ok) toast(`${p.name} key removed`);
    else toast(r.error, "error");
    await onChanged();
    await afterChange();
  }

  async function setPlan(plan: "free" | "paid") {
    const r = await api(`/api/keys/${p.id}`, { method: "PATCH", body: { plan } });
    if (!r.ok) toast(r.error, "error");
    await onChanged();
  }

  const status = saved
    ? saved.status === "connected"
      ? { cls: "ln-badge--success", text: "Connected ✓" }
      : { cls: "ln-badge--danger", text: "Invalid ✗" }
    : server
      ? { cls: "ln-badge--neutral", text: "Configured by server" }
      : { cls: "ln-badge--neutral", text: "Not connected" };
  const masked = saved ? (saved.last4 ? `••••${saved.last4}` : (saved.baseUrl ?? "")) : "";

  return (
    <div className="ln-provider set-provider">
      <span className="ln-provider__logo" aria-hidden="true">
        {p.logo}
      </span>
      <div className="set-provider__body">
        <div className="set-provider__title">
          <b>{p.name}</b>
          {p.badges.map((b) => (
            <span
              key={b}
              className={`ln-badge ${b === "Recommended" ? "ln-badge--success" : "ln-badge--accent"}`}
            >
              {b}
            </span>
          ))}
        </div>
        <span className="ln-muted set-provider__desc">
          {p.blurb} <span className="set-provider__used">Used for: {p.usedFor}.</span>
        </span>
        {p.note && <span className="set-provider__note">{p.note}</span>}
        <div className="set-provider__status">
          <span className={`ln-badge ${status.cls}`}>{status.text}</span>
          {masked && <span className="ln-mono set-provider__masked">{masked}</span>}
          {saved?.modelId && <span className="ln-mono set-provider__masked">{saved.modelId}</span>}
          {saved && FREE_TIER.has(p.id) && (
            <label className="set-plan">
              <span className="ln-muted">Plan</span>
              <select
                className="ln-input"
                value={saved.plan ?? "paid"}
                onChange={(e) => setPlan(e.target.value as "free" | "paid")}
              >
                <option value="free">Free tier ($0 in usage)</option>
                <option value="paid">Paid</option>
              </select>
            </label>
          )}
        </div>
      </div>
      <div className="set-provider__actions">
        {confirmRemove ? (
          <>
            <button
              type="button"
              className="ln-btn ln-btn--danger ln-btn--sm"
              onClick={remove}
              disabled={busy !== null}
            >
              Remove key
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm"
              onClick={() => setConfirmRemove(false)}
            >
              Cancel
            </button>
          </>
        ) : saved ? (
          <>
            <button
              type="button"
              className="ln-btn ln-btn--secondary ln-btn--sm"
              onClick={test}
              disabled={busy !== null}
            >
              {busy === "test" && <span className="ln-spin" aria-hidden="true" />}
              Test
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={onEdit}>
              Replace
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm set-remove"
              onClick={() => setConfirmRemove(true)}
            >
              Remove
            </button>
          </>
        ) : (
          <>
            {server && (
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                onClick={test}
                disabled={busy !== null}
              >
                {busy === "test" && <span className="ln-spin" aria-hidden="true" />}
                Test
              </button>
            )}
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={onEdit}>
              {p.needsKey ? "Add key" : "Connect"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function KeyModal({
  provider: p,
  saved,
  onClose,
  onSaved,
}: {
  provider: ProviderInfo;
  saved?: ApiKeySummary;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? (p.id === "ollama" ? DEFAULT_OLLAMA_URL : ""));
  const [modelId, setModelId] = useState(saved?.modelId ?? "");
  const [plan, setPlan] = useState<"free" | "paid">(
    saved?.plan ?? (FREE_TIER.has(p.id) && p.id !== "openrouter" ? "free" : "paid"),
  );
  const [test, setTest] = useState<TestResult>({ state: "idle" });
  const [saving, setSaving] = useState(false);

  const body = () => ({
    provider: p.id,
    key: key.trim() || undefined,
    baseUrl: p.needsBaseUrl ? baseUrl.trim() : undefined,
    modelId: p.needsModelId ? modelId.trim() : undefined,
    plan: FREE_TIER.has(p.id) ? plan : undefined,
  });
  const ready =
    (!p.needsKey || key.trim()) && (!p.needsBaseUrl || baseUrl.trim()) && (!p.needsModelId || modelId.trim());

  async function runTest() {
    setTest({ state: "testing" });
    const r = await api<{ ok: boolean; models?: string[]; latencyMs?: number; message?: string }>(
      "/api/keys/test",
      {
        body: body(),
      },
    );
    if (!r.ok) setTest({ state: "error", message: r.error });
    else if (r.data.ok) setTest({ state: "ok", models: r.data.models ?? [], latencyMs: r.data.latencyMs });
    else setTest({ state: "error", message: r.data.message ?? "That didn't work." });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const r = await api<{ ok: boolean; message?: string }>("/api/keys", { body: body() });
    setSaving(false);
    if (!r.ok) setTest({ state: "error", message: r.error });
    else if (!r.data.ok) setTest({ state: "error", message: r.data.message ?? "That key didn't work." });
    else {
      setKey(""); // the key never lingers in the browser
      toast(`${p.name} connected`);
      await onSaved();
    }
  }

  return (
    <Modal open onClose={onClose} title={`${saved ? "Replace" : "Connect"} ${p.name}`}>
      <form onSubmit={save} className="auth-form">
        {p.note && <div className="ln-banner ln-banner--warn">{p.note}</div>}
        {p.needsBaseUrl && (
          <label className="auth-field">
            Server address
            <input
              className="ln-input ln-mono"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={p.id === "ollama" ? DEFAULT_OLLAMA_URL : (p.baseUrlHint ?? "http://localhost:1234/v1")}
              spellCheck={false}
              required
            />
          </label>
        )}
        {(p.needsKey || p.id === "openai_compat") && (
          <label className="auth-field">
            {p.needsKey ? "API key" : "API key (optional)"}
            <span className="set-keyfield">
              <input
                className="ln-input ln-mono"
                type={show ? "text" : "password"}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setTest({ state: "idle" });
                }}
                placeholder={saved?.last4 ? `Current key ends in ${saved.last4}` : "Paste your key"}
                autoComplete="off"
                spellCheck={false}
                required={p.needsKey}
              />
              <button
                type="button"
                className="ln-btn ln-btn--secondary"
                aria-label={show ? "Hide key" : "Show key"}
                aria-pressed={show}
                onClick={() => setShow((s) => !s)}
              >
                {show ? "Hide" : "Show"}
              </button>
            </span>
          </label>
        )}
        {p.needsModelId && (
          <label className="auth-field">
            Model id
            <input
              className="ln-input ln-mono"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              placeholder="e.g. llama-3.1-8b-instruct"
              spellCheck={false}
              required
            />
          </label>
        )}
        {FREE_TIER.has(p.id) && (
          <label className="auth-field">
            Plan
            <select
              className="ln-input"
              value={plan}
              onChange={(e) => setPlan(e.target.value as "free" | "paid")}
            >
              <option value="free">Free tier: counts as $0 in the usage meter</option>
              <option value="paid">Paid: estimate costs from the price table</option>
            </select>
          </label>
        )}
        <a
          href={p.keyUrl}
          target="_blank"
          rel="noreferrer"
          className="ln-link"
          style={{ alignSelf: "flex-start" }}
        >
          {p.needsKey ? "Where do I get this key? ↗" : "Setup guide ↗"}
        </a>

        <div aria-live="polite">
          {test.state === "ok" && (
            <div className="onb-result onb-result--ok set-test-ok">
              <span>
                <Icon name="check" size={16} /> Connected
                {test.latencyMs ? ` in ${test.latencyMs} ms` : ""} · {test.models.length} models
              </span>
              {test.models.length > 0 && (
                <span className="set-modellist">
                  {test.models.slice(0, 12).map((m) => (
                    <code key={m} className="ln-skillpill">
                      {m}
                    </code>
                  ))}
                  {test.models.length > 12 && (
                    <span className="ln-muted">+{test.models.length - 12} more</span>
                  )}
                </span>
              )}
            </div>
          )}
          {test.state === "error" && (
            <div className="onb-result onb-result--error" role="alert">
              {test.message}
            </div>
          )}
        </div>

        <div className="set-modal-actions">
          <button
            type="button"
            className="ln-btn ln-btn--secondary"
            onClick={runTest}
            disabled={!ready || test.state === "testing"}
          >
            {test.state === "testing" && <span className="ln-spin" aria-hidden="true" />}
            Test connection
          </button>
          <button type="submit" className="ln-btn ln-btn--primary" disabled={!ready || saving}>
            {saving && <span className="ln-spin" aria-hidden="true" />}
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
