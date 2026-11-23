"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { Card, SectionHead } from "./ui";

type Integration = {
  kind: string;
  baseUrl: string;
  accountName: string | null;
  last4: string;
  status: "connected" | "invalid";
  lastSyncAt: string | null;
};

const OTHERS = [
  {
    id: "gcal",
    name: "Google Calendar",
    logo: "31",
    blurb: "Put study sessions and exam dates on your calendar.",
    spec: "12",
  },
  {
    id: "gdrive",
    name: "Google Drive",
    logo: "Dr",
    blurb: "Pick lecture files straight from Drive.",
    spec: "06 (optional)",
  },
  {
    id: "onedrive",
    name: "OneDrive",
    logo: "1D",
    blurb: "Pick lecture files straight from OneDrive.",
    spec: "06 (optional)",
  },
];

/** Settings › Integrations (spec 03 v1.1, Canvas from spec 06). */
export default function IntegrationsSection() {
  const [list, setList] = useState<Integration[] | null>(null);
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ integrations: Integration[] }>("/api/integrations");
    setList(r.ok ? r.data.integrations : []);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const canvas = list?.find((i) => i.kind === "canvas");

  async function disconnect() {
    if (!confirm("Disconnect Canvas? Files you imported stay in your knowledge base.")) return;
    const r = await api("/api/integrations/canvas", { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    toast("Canvas disconnected");
    await load();
  }

  return (
    <>
      <SectionHead title="Integrations">
        Bring in files and deadlines from the tools you already use. Connection tokens are encrypted like API
        keys.
      </SectionHead>
      <Card className="set-providers">
        <div className="ln-provider set-provider">
          <span className="ln-provider__logo" aria-hidden="true">
            Cv
          </span>
          <div className="set-provider__body">
            <b>Canvas LMS</b>
            <span className="ln-muted set-provider__desc">
              Import course files from your school&apos;s Canvas.
            </span>
            <div className="set-provider__status">
              {!list ? (
                <span className="ln-badge ln-badge--neutral">Checking…</span>
              ) : canvas ? (
                <>
                  <span
                    className={`ln-badge ${canvas.status === "connected" ? "ln-badge--success" : "ln-badge--danger"}`}
                  >
                    {canvas.status === "connected" ? "Connected ✓" : "Token expired ✗"}
                  </span>
                  <span className="set-provider__masked">
                    {canvas.accountName} · {new URL(canvas.baseUrl).host} · ••••{canvas.last4}
                  </span>
                  <span className="ln-muted" style={{ fontSize: 12 }}>
                    Last import: {canvas.lastSyncAt ? new Date(canvas.lastSyncAt).toLocaleString() : "never"}
                  </span>
                </>
              ) : (
                <span className="ln-badge ln-badge--neutral">Not connected</span>
              )}
            </div>
          </div>
          <div className="set-provider__actions">
            {canvas ? (
              <>
                <button
                  type="button"
                  className="ln-btn ln-btn--ghost ln-btn--sm"
                  onClick={() => setConnecting(true)}
                >
                  Reconnect
                </button>
                <button
                  type="button"
                  className="ln-btn ln-btn--ghost ln-btn--sm set-remove"
                  onClick={disconnect}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                className="ln-btn ln-btn--primary ln-btn--sm"
                onClick={() => setConnecting(true)}
              >
                Connect
              </button>
            )}
          </div>
        </div>
        {OTHERS.map((i) => (
          <div key={i.id} className="ln-provider set-provider">
            <span className="ln-provider__logo" aria-hidden="true">
              {i.logo}
            </span>
            <div className="set-provider__body">
              <b>{i.name}</b>
              <span className="ln-muted set-provider__desc">{i.blurb}</span>
              <div className="set-provider__status">
                <span className="ln-badge ln-badge--neutral">Not available yet</span>
              </div>
            </div>
            <div className="set-provider__actions">
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                disabled
                title={`Arrives with spec ${i.spec}`}
              >
                Connect
              </button>
            </div>
          </div>
        ))}
      </Card>
      <p className="ln-muted" style={{ fontSize: 13 }}>
        Once connected, use <b>+ › Add from Canvas</b> in the composer. Assignment due dates flow into the
        Learning Feed when it arrives (spec 12).
      </p>
      {connecting && (
        <CanvasConnect
          initialUrl={canvas?.baseUrl ?? ""}
          onClose={() => setConnecting(false)}
          onDone={async () => {
            setConnecting(false);
            await load();
          }}
        />
      )}
    </>
  );
}

function CanvasConnect({
  initialUrl,
  onClose,
  onDone,
}: {
  initialUrl: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await api<{ accountName: string }>("/api/integrations/canvas", {
      body: { baseUrl: form.get("baseUrl"), token: form.get("token") },
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(`Connected to Canvas as ${r.data.accountName}`);
    onDone();
  }

  return (
    <Modal open onClose={onClose} title="Connect Canvas">
      <form className="auth-form" onSubmit={submit}>
        <label className="auth-field">
          Canvas address
          <input
            className="ln-input"
            name="baseUrl"
            defaultValue={initialUrl}
            placeholder="https://school.instructure.com"
            required
          />
        </label>
        <label className="auth-field">
          Access token
          <input
            className="ln-input ln-mono"
            name="token"
            type="password"
            autoComplete="off"
            placeholder="Paste your token"
            required
          />
        </label>
        <p className="ln-muted" style={{ margin: 0, fontSize: 13 }}>
          In Canvas: <b>Account › Settings › Approved Integrations › + New Access Token</b>. Lantern only
          reads your courses and files.
        </p>
        {error && (
          <div className="ln-banner ln-banner--danger" role="alert">
            {error}
          </div>
        )}
        <div className="set-modal-actions">
          <button type="button" className="ln-btn ln-btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="ln-btn ln-btn--primary" disabled={busy}>
            {busy && <span className="ln-spin" aria-hidden="true" />}
            Connect
          </button>
        </div>
      </form>
    </Modal>
  );
}
