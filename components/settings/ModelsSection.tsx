"use client";

import Link from "next/link";
import { useState } from "react";
import ProviderErrorCard from "@/components/ProviderErrorCard";
import { api } from "@/lib/client/api";
import { updateMe } from "@/lib/client/me";
import { refreshModels, useModels } from "@/lib/client/models";
import { toast } from "@/lib/client/toast";
import { providerInfo } from "@/lib/shared/providers";
import { SLOTS, type SlotId } from "@/lib/shared/settings";
import { Card, SectionHead } from "./ui";

type TestResult =
  | {
      ok: true;
      provider: string;
      model: string;
      slot: string;
      reply: string;
      latencyMs: number;
      inputTokens: number;
      outputTokens: number;
    }
  | { ok: false; kind: "auth" | "rate" | "unavailable" | "other" | "missing"; message: string };

const name = (p: string) =>
  p === "local" ? "On server" : p === "browser" ? "In browser" : (providerInfo(p)?.name ?? p);

/** Settings › Models: which model handles which task (spec 03 task routing). */
export default function ModelsSection() {
  const { loaded, slots, options, providers } = useModels();
  const [tests, setTests] = useState<Partial<Record<SlotId, TestResult | "running">>>({});
  const [embeddingsChanged, setEmbeddingsChanged] = useState(false);

  if (!loaded) return <div className="ln-skel" style={{ height: 420 }} aria-busy="true" />;

  async function choose(slot: SlotId, value: string) {
    const [provider, ...rest] = value.split("|");
    const r = await updateMe({
      modelSlot: { slot, choice: value ? { provider, model: rest.join("|") } : null },
    });
    if (!r.ok) return toast(r.error, "error");
    if (slot === "embeddings") setEmbeddingsChanged(true);
    await refreshModels();
    toast(value ? "Model updated" : "Back to the default");
  }

  async function runTest(slot: "main" | "fast" | "vision") {
    setTests((t) => ({ ...t, [slot]: "running" }));
    const r = await api<TestResult>("/api/models/test", { body: { slot } });
    setTests((t) => ({
      ...t,
      [slot]: r.ok ? r.data : { ok: false, kind: "other", message: r.error },
    }));
    window.dispatchEvent(new Event("lantern:usage"));
  }

  const noLlm = !providers.some((p) => p.ok);

  return (
    <>
      <SectionHead title="Models">
        Pick a model for each task. Lists only show models from providers you&apos;ve connected; anything left
        on Default follows Lantern&apos;s free-first setup.
      </SectionHead>

      {noLlm && (
        <ProviderErrorCard
          kind="missing"
          message="Connect an AI provider to start. A free Mistral key is enough."
        />
      )}

      <Card>
        {SLOTS.map((s) => {
          const current = slots[s.id];
          const opts = options[s.id] ?? [];
          const value = current && !current.isDefault ? `${current.provider}|${current.model}` : "";
          const test = tests[s.id];
          const isLlm = s.kind === "llm";
          return (
            <div key={s.id} className="set-slot">
              <div className="set-slot__label">
                <label htmlFor={`slot-${s.id}`}>
                  <b>{s.label}</b>
                </label>
                <span className="ln-muted">{s.usedBy}</span>
                <span className="set-slot__now">
                  {current ? (
                    <>
                      Now: <code className="ln-skillpill">{current.model}</code> · {name(current.provider)}
                      {current.isDefault && <span className="ln-badge ln-badge--neutral">Default</span>}
                    </>
                  ) : (
                    <span className="ln-muted">No model available</span>
                  )}
                </span>
              </div>
              <div className="set-slot__control">
                <select
                  id={`slot-${s.id}`}
                  className="ln-input"
                  value={value}
                  onChange={(e) => choose(s.id, e.target.value)}
                  disabled={isLlm && noLlm}
                >
                  <option value="">Default (free-first)</option>
                  {groupBy(opts).map(([group, items]) => (
                    <optgroup key={group} label={group}>
                      {items.map((o) => (
                        <option key={`${o.provider}|${o.model}`} value={`${o.provider}|${o.model}`}>
                          {o.label}
                          {o.badge && (o.provider === "local" || o.provider === "browser")
                            ? ` · ${o.badge}`
                            : ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {isLlm && (
                  <button
                    type="button"
                    className="ln-btn ln-btn--secondary ln-btn--sm"
                    onClick={() => runTest(s.id as "main" | "fast" | "vision")}
                    disabled={test === "running" || noLlm}
                  >
                    {test === "running" && <span className="ln-spin" aria-hidden="true" />}
                    Test
                  </button>
                )}
              </div>
              {test && test !== "running" && (
                <div className="set-slot__result" aria-live="polite">
                  {test.ok ? (
                    <span className="onb-result onb-result--ok">
                      {name(test.provider)} · {test.model} answered “{test.reply}” in {test.latencyMs} ms (
                      {test.inputTokens + test.outputTokens} tokens, logged in Usage)
                    </span>
                  ) : (
                    <ProviderErrorCard
                      kind={test.kind}
                      message={test.message}
                      onRetry={() => runTest(s.id as "main" | "fast" | "vision")}
                    />
                  )}
                </div>
              )}
              {s.id === "embeddings" && embeddingsChanged && (
                <div className="ln-banner ln-banner--warn set-slot__result">
                  <span style={{ flex: 1 }}>
                    Changing the embedding model means your files have to be re-indexed before search works
                    again.
                  </span>
                  <button
                    type="button"
                    className="ln-btn ln-btn--secondary ln-btn--sm"
                    onClick={async () => {
                      const r = await api<{ queued: number }>("/api/files/reindex", { body: {} });
                      if (!r.ok) return toast(r.error, "error");
                      toast(
                        r.data.queued
                          ? `Re-indexing ${r.data.queued} file${r.data.queued > 1 ? "s" : ""}. Progress shows in the knowledge base.`
                          : "No files to re-index yet.",
                        "info",
                      );
                      setEmbeddingsChanged(false);
                    }}
                  >
                    Re-index now
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </Card>

      <Card>
        <h3 className="set-subhead">How the composer modes use these</h3>
        <ul className="set-list">
          <li>
            <b>Fast</b>: the Fast model handles everything.
          </li>
          <li>
            <b>Normal</b>: each task uses its own slot above.
          </li>
          <li>
            <b>Deep</b>: the Main model, with extra reasoning, web research and more of your files.
          </li>
        </ul>
        <p className="ln-muted" style={{ margin: 0, fontSize: 13 }}>
          Missing a provider? <Link href="/settings/providers">Connect one</Link>.
        </p>
      </Card>
    </>
  );
}

function groupBy<T extends { provider: string }>(opts: T[]): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const o of opts) {
    const k = name(o.provider);
    map.set(k, [...(map.get(k) ?? []), o]);
  }
  return [...map];
}
