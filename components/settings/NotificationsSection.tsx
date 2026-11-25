"use client";

import { useState, useSyncExternalStore } from "react";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { disablePush, enablePush, pushState } from "@/lib/client/push";
import { toast } from "@/lib/client/toast";
import { FEED_SOURCES, NOTIFY_TYPES, type ProactivePrefs } from "@/lib/shared/feed";
import { Card, Row, SectionHead, Toggle } from "./ui";

let listeners: (() => void)[] = [];
const refreshPermission = () => listeners.forEach((l) => l());

type Patch = Partial<Omit<ProactivePrefs, "sources" | "types">> & {
  sources?: Partial<ProactivePrefs["sources"]>;
  types?: Partial<ProactivePrefs["types"]>;
};

/** Settings › Notifications & proactivity (spec 12). */
export default function NotificationsSection() {
  const me = useMe();
  const permission = useSyncExternalStore(
    (l) => {
      listeners.push(l);
      return () => {
        listeners = listeners.filter((x) => x !== l);
      };
    },
    pushState,
    () => "default" as const,
  );
  const [explainer, setExplainer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cap, setCap] = useState<string | null>(null);
  if (!me) return <SectionHead title="Notifications & proactivity" />;
  const p = me.proactive;
  const off = !p.enabled;

  const save = async (patch: Patch) => {
    const r = await updateMe({ proactive: patch });
    if (!r.ok) toast(r.error, "error");
  };

  const turnOnPush = async () => {
    setBusy(true);
    const r = await enablePush();
    refreshPermission();
    setBusy(false);
    setExplainer(false);
    if (!r.ok) return toast(r.error, "error");
    await save({ push: true });
    toast("Push notifications are on");
  };
  const turnOffPush = async () => {
    setBusy(true);
    await disablePush();
    setBusy(false);
    await save({ push: false });
  };
  const test = async () => {
    const r = await api("/api/push/test", { method: "POST" });
    toast(r.ok ? "Test sent. It should appear in a moment." : r.error, r.ok ? "success" : "error");
  };

  const saveCap = () => {
    if (cap === null) return;
    const n = Number(cap);
    setCap(null);
    if (!Number.isFinite(n) || n < 0 || n > 100) return toast("Enter an amount between $0 and $100.", "error");
    void save({ prepareCapUsd: Math.round(n * 100) / 100 });
  };

  return (
    <>
      <SectionHead title="Notifications & proactivity">
        Lantern prepares your day before you ask: it builds the Learning Feed at 5:00 your time, gets materials ready
        and reminds you of deadlines.
      </SectionHead>

      <Card>
        <Row
          label="Proactive features"
          hint="Off: no feed building, no materials prepared in advance and no reminders. The feed becomes a simple to-do list."
        >
          <Toggle label="Proactive features" checked={p.enabled} onChange={(v) => void save({ enabled: v })} />
        </Row>
      </Card>

      <h3 className="set-subhead">What goes on your feed</h3>
      <Card>
        {FEED_SOURCES.map((s) => (
          <Row key={s.id} label={s.label} hint={s.hint}>
            <Toggle
              label={s.label}
              checked={p.sources[s.id]}
              disabled={off}
              onChange={(v) => void save({ sources: { [s.id]: v } })}
            />
          </Row>
        ))}
      </Card>

      <h3 className="set-subhead">Prepare materials in advance</h3>
      <Card>
        <Row
          label="Prepare materials in advance"
          hint="Each morning, the review session or quiz for your top 2 tasks is generated so it opens instantly. This uses your API credits."
        >
          <Toggle label="Prepare materials in advance" checked={p.prepare} disabled={off} onChange={(v) => void save({ prepare: v })} />
        </Row>
        <Row label="Daily spend cap" htmlFor="prep-cap" hint="Preparation stops for the day once it has spent this much. Free-tier keys cost $0.">
          <span className="set-money">
            $
            <input
              id="prep-cap"
              className="ln-input ln-input--sm"
              type="number"
              min={0}
              max={100}
              step={0.05}
              disabled={off || !p.prepare}
              value={cap ?? String(p.prepareCapUsd)}
              onChange={(e) => setCap(e.target.value)}
              onBlur={saveCap}
              onKeyDown={(e) => e.key === "Enter" && saveCap()}
            />
          </span>
        </Row>
      </Card>

      <h3 className="set-subhead">Notifications</h3>
      <Card>
        <Row label="In-app inbox" hint="The bell in the header keeps every reminder, even when push is off.">
          <span className="ln-badge ln-badge--success">Always on</span>
        </Row>
        <Row
          label="Browser push"
          hint={
            permission === "denied"
              ? "Blocked in this browser. Allow notifications for this site in your browser settings."
              : permission === "unsupported"
                ? "This browser doesn't support push. Installing Lantern as an app can help."
                : "Reminders even when Lantern isn't open."
          }
        >
          {p.push && permission === "granted" ? (
            <span className="ln-row" style={{ gap: 6 }}>
              <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void test()}>
                Send test
              </button>
              <Toggle label="Browser push" checked disabled={busy || off} onChange={() => void turnOffPush()} />
            </span>
          ) : (
            <button
              type="button"
              className="ln-btn ln-btn--secondary ln-btn--sm"
              disabled={off || busy || permission === "denied" || permission === "unsupported"}
              onClick={() => setExplainer(true)}
            >
              Turn on
            </button>
          )}
        </Row>
        {explainer && (
          <div className="set-explainer" role="dialog" aria-label="About push notifications">
            <b>Before your browser asks…</b>
            <p className="ln-muted" style={{ margin: 0 }}>
              Lantern sends a few notifications a day at most: your morning plan, deadline reminders 3 days and 1 day
              ahead, and when a prepared session is ready. Nothing during quiet hours. Your browser will now ask for
              permission; choose <b>Allow</b>.
            </p>
            <div className="ln-row" style={{ gap: 8 }}>
              <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy} onClick={() => void turnOnPush()}>
                {busy ? "Waiting for the browser…" : "Continue"}
              </button>
              <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setExplainer(false)}>
                Not now
              </button>
            </div>
          </div>
        )}
        <Row label="Email" hint={`Also send reminders to ${me.email}.`}>
          <Toggle label="Email reminders" checked={p.email} disabled={off} onChange={(v) => void save({ email: v })} />
        </Row>
        <Row label="Quiet hours" hint="Push and email wait until quiet hours end. The inbox still collects everything.">
          <span className="ln-row" style={{ gap: 6 }}>
            <input
              aria-label="Quiet hours start"
              className="ln-input ln-input--sm"
              type="time"
              value={p.quietStart}
              disabled={off}
              onChange={(e) => e.target.value && void save({ quietStart: e.target.value })}
            />
            <span className="ln-muted">to</span>
            <input
              aria-label="Quiet hours end"
              className="ln-input ln-input--sm"
              type="time"
              value={p.quietEnd}
              disabled={off}
              onChange={(e) => e.target.value && void save({ quietEnd: e.target.value })}
            />
          </span>
        </Row>
        {NOTIFY_TYPES.map((t) => (
          <Row key={t.id} label={t.label} hint={t.hint}>
            <Toggle label={t.label} checked={p.types[t.id]} disabled={off} onChange={(v) => void save({ types: { [t.id]: v } })} />
          </Row>
        ))}
      </Card>
      {me.timeZone && (
        <p className="ln-muted" style={{ fontSize: 13 }}>
          Times use your time zone, {me.timeZone.replace(/_/g, " ")} (taken from this browser).
        </p>
      )}
    </>
  );
}
