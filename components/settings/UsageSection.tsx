"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import { providerInfo } from "@/lib/shared/providers";
import { Card, compact, money, Row, SectionHead } from "./ui";

type Period = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  cost: number;
  unpriced: number;
};
type Usage = {
  today: Period;
  week: Period;
  month: Period;
  byTask: { task: string; calls: number; cost: number; tokens: number }[];
  byModel: {
    provider: string;
    model: string;
    calls: number;
    cost: number;
    tokens: number;
    unpriced: boolean;
  }[];
  recent: {
    at: string;
    provider: string;
    model: string;
    task: string;
    tokens: number;
    audioSeconds: number;
    cost: number | null;
  }[];
  budget: number | null;
  pricesAsOf: string;
};

const TASK_LABEL: Record<string, string> = {
  "routing-test": "Routing tests",
  teaching: "Teaching",
  rag: "File search (RAG)",
  title: "Titles",
  tts: "Voice (TTS)",
  stt: "Listening (STT)",
};
const pname = (p: string) =>
  p === "browser" ? "In browser" : p === "local" ? "On server" : (providerInfo(p)?.name ?? p);

/** Settings › Usage: the token and cost meter that replaces credits (spec 03). */
export default function UsageSection() {
  const me = useMe();
  const [data, setData] = useState<Usage | null>(null);

  const load = useCallback(async () => {
    const r = await api<Usage>(`/api/usage?tz=${new Date().getTimezoneOffset()}`);
    if (r.ok) setData(r.data);
    else toast(r.error, "error");
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    const onUsage = () => void load();
    window.addEventListener("lantern:usage", onUsage);
    return () => window.removeEventListener("lantern:usage", onUsage);
  }, [load]);

  async function saveBudget(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = String(new FormData(e.currentTarget).get("budget") || "").trim();
    const value = raw === "" ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0))
      return toast("Enter an amount like 0.50", "error");
    const r = await updateMe({ dailyBudgetUsd: value });
    toast(
      r.ok
        ? value === null
          ? "Budget warning off"
          : `You'll be warned above $${value.toFixed(2)} a day`
        : r.error,
      r.ok ? "success" : "error",
    );
    try {
      localStorage.removeItem("lantern-budget-warned");
    } catch {}
    await load();
  }

  if (!data || !me) return <div className="ln-skel" style={{ height: 420 }} aria-busy="true" />;
  const max = Math.max(...data.byTask.map((t) => t.cost), 0.000001);
  const maxCalls = Math.max(...data.byTask.map((t) => t.calls), 1);
  const anyCost = data.month.cost > 0;

  return (
    <>
      <SectionHead title="Usage">
        Every AI call, in tokens and estimated cost. Lantern itself is free; costs are what your providers
        would charge.
      </SectionHead>

      <div className="set-stats">
        {(
          [
            ["Today", data.today],
            ["Last 7 days", data.week],
            ["Last 30 days", data.month],
          ] as const
        ).map(([label, p]) => (
          <div key={label} className="ln-card set-stat">
            <span className="ln-label">{label}</span>
            <b className="set-stat__value">{money(p.cost)}</b>
            <span className="ln-muted">
              {p.calls} calls · {compact(p.inputTokens + p.outputTokens)} tokens
              {p.audioSeconds ? ` · ${Math.round(p.audioSeconds)} s audio` : ""}
            </span>
            {p.unpriced > 0 && (
              <span className="set-stat__note">{p.unpriced} calls on models without a listed price</span>
            )}
          </div>
        ))}
      </div>

      <Card>
        <h3 className="set-subhead">By task</h3>
        {!data.byTask.length ? (
          <p className="ln-muted" style={{ margin: 0 }}>
            No AI calls in the last 30 days.
          </p>
        ) : (
          <ul className="set-bars">
            {data.byTask.map((t) => (
              <li key={t.task}>
                <span className="set-bars__label">{TASK_LABEL[t.task] ?? t.task}</span>
                <span className="bar set-bars__bar" aria-hidden="true">
                  <i
                    style={{ width: `${Math.max(2, (anyCost ? t.cost / max : t.calls / maxCalls) * 100)}%` }}
                  />
                </span>
                <span className="set-bars__value">
                  {money(t.cost)} · {t.calls} calls
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="set-subhead">By model</h3>
        {!data.byModel.length ? (
          <p className="ln-muted" style={{ margin: 0 }}>
            Nothing yet.
          </p>
        ) : (
          <div className="set-tablewrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Provider</th>
                  <th>Calls</th>
                  <th>Tokens</th>
                  <th>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {data.byModel.map((m) => (
                  <tr key={`${m.provider}|${m.model}`}>
                    <td className="ln-mono">{m.model}</td>
                    <td>{pname(m.provider)}</td>
                    <td>{m.calls}</td>
                    <td>{compact(m.tokens)}</td>
                    <td>{m.unpriced && m.cost === 0 ? "Not priced" : money(m.cost, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="ln-muted" style={{ margin: 0, fontSize: 12 }}>
          Prices from Lantern&apos;s price table ({data.pricesAsOf}); free-tier keys count as $0. Check your
          provider&apos;s dashboard for exact billing.
        </p>
      </Card>

      <Card>
        <Row
          label="Soft daily budget"
          hint="Warns you with a message when today's estimated spend goes over. It never blocks you."
        >
          <form onSubmit={saveBudget} className="set-inline-form">
            <span className="set-money">
              $
              <input
                name="budget"
                className="ln-input"
                inputMode="decimal"
                placeholder="Off"
                defaultValue={me.dailyBudgetUsd ?? ""}
                aria-label="Daily budget in US dollars"
                style={{ width: 110 }}
              />
            </span>
            <button type="submit" className="ln-btn ln-btn--secondary ln-btn--sm">
              Save
            </button>
          </form>
        </Row>
      </Card>

      {data.recent.length > 0 && (
        <Card>
          <h3 className="set-subhead">Recent calls</h3>
          <div className="set-tablewrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Task</th>
                  <th>Model</th>
                  <th>Tokens / audio</th>
                  <th>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((r, i) => (
                  <tr key={i}>
                    <td>{new Date(r.at).toLocaleString()}</td>
                    <td>{TASK_LABEL[r.task] ?? r.task}</td>
                    <td className="ln-mono">{r.model}</td>
                    <td>{r.audioSeconds ? `${r.audioSeconds.toFixed(1)} s` : compact(r.tokens)}</td>
                    <td>{r.cost == null ? "Not priced" : money(r.cost, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
