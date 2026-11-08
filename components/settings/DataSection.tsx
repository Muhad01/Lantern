"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { setMe, useMe } from "@/lib/client/me";
import { signOut } from "@/lib/client/signout";
import { toast } from "@/lib/client/toast";
import type { Me } from "@/lib/shared/me";
import { Card, Row, SectionHead } from "./ui";

type ExportRow = {
  id: string;
  status: "running" | "ready" | "failed";
  sizeBytes: number | null;
  createdAt: string;
  expiresAt: string;
};

const size = (b: number | null) =>
  b == null ? "" : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;

/** Settings › Data (spec 03 v1.1): export, clear memory, delete account. */
export default function DataSection() {
  const me = useMe();
  const router = useRouter();
  const [exportsList, setExports] = useState<ExportRow[] | null>(null);
  const [memories, setMemories] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const loadExports = useCallback(async () => {
    const r = await api<{ exports: ExportRow[] }>("/api/data/export");
    if (r.ok) setExports(r.data.exports);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadExports);
    void api<{ count: number }>("/api/memory").then((r) => r.ok && setMemories(r.data.count));
  }, [loadExports]);

  // Poll while an export is being built.
  const running = exportsList?.some((e) => e.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(loadExports, 3000);
    return () => clearInterval(t);
  }, [running, loadExports]);

  async function startExport() {
    const r = await api("/api/data/export", { body: {} });
    if (r.ok) toast("Preparing your export. We'll put a note in your inbox when it's ready.", "info");
    else toast(r.error, "error");
    await loadExports();
  }

  async function clearMemory() {
    const r = await api<{ deleted: number }>("/api/memory", { method: "DELETE" });
    if (r.ok) {
      setMemories(0);
      toast(r.data.deleted ? `Cleared ${r.data.deleted} memories` : "Nothing to clear");
    } else toast(r.error, "error");
  }

  async function scheduleDeletion() {
    const r = await api<Me>("/api/account/delete", { body: { confirm: confirmText } });
    if (!r.ok) return toast(r.error, "error");
    setMe(r.data);
    setDeleting(false);
    setConfirmText("");
    toast("Your account will be deleted in 7 days. Signing out.", "info");
    await signOut();
    router.replace("/signin");
    router.refresh();
  }

  async function cancelDeletion() {
    const r = await api<Me>("/api/account/delete", { method: "DELETE" });
    if (r.ok) {
      setMe(r.data);
      toast("Deletion cancelled. Your account stays.");
    } else toast(r.error, "error");
  }

  if (!me) return <div className="ln-skel" style={{ height: 320 }} aria-busy="true" />;

  return (
    <>
      <SectionHead title="Data">Your data belongs to you. Take it with you, or remove it.</SectionHead>

      {me.deletionScheduledAt && (
        <div className="ln-banner ln-banner--danger" role="alert">
          <span style={{ flex: 1 }}>
            Your account is scheduled for deletion on{" "}
            <b>{new Date(me.deletionScheduledAt).toLocaleDateString(undefined, { dateStyle: "long" })}</b>.
          </span>
          <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={cancelDeletion}>
            Keep my account
          </button>
        </div>
      )}

      <Card>
        <Row
          label="Export all data"
          hint="A ZIP with your profile and settings, conversations as Markdown, notifications and usage. Ready in a moment; links last 7 days."
        >
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            onClick={startExport}
            disabled={running}
          >
            {running && <span className="ln-spin" aria-hidden="true" />}
            {running ? "Preparing…" : "Export"}
          </button>
        </Row>
        {exportsList && exportsList.length > 0 && (
          <ul className="set-exports">
            {exportsList.map((e) => (
              <li key={e.id}>
                <span>{new Date(e.createdAt).toLocaleString()}</span>
                {e.status === "ready" ? (
                  <a className="ln-link" href={`/api/data/export/${e.id}`} download>
                    Download ZIP {size(e.sizeBytes)}
                  </a>
                ) : e.status === "running" ? (
                  <span className="ln-muted">Preparing…</span>
                ) : (
                  <span style={{ color: "var(--danger)" }}>Failed. Try again.</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <Row
          label="Clear memory"
          hint={
            memories === 0
              ? "Lumi hasn't saved anything about you yet."
              : "Forget what Lumi has learned about how you study (your files and conversations stay)."
          }
        >
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            onClick={clearMemory}
            disabled={!memories}
          >
            Clear{memories ? ` ${memories}` : ""}
          </button>
        </Row>
      </Card>

      {!me.authDisabled && !me.deletionScheduledAt && (
        <Card className="set-danger">
          <Row
            label="Delete account"
            hint="Removes your account and everything in it after a 7-day grace period."
          >
            <button
              type="button"
              className="ln-btn ln-btn--danger ln-btn--sm"
              onClick={() => setDeleting(true)}
            >
              Delete account
            </button>
          </Row>
        </Card>
      )}

      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?">
        <div className="auth-form">
          <p style={{ margin: 0 }}>This will remove, after 7 days:</p>
          <ul className="set-list">
            <li>Your account, profile and settings</li>
            <li>All conversations and sessions</li>
            <li>Saved API keys (encrypted) and usage history</li>
            <li>Notifications, exports and Lumi&apos;s memory of you</li>
          </ul>
          <p className="ln-muted" style={{ margin: 0 }}>
            Sign in any time in the next 7 days and choose &quot;Keep my account&quot; to cancel.
          </p>
          <label className="auth-field">
            Type <b>delete</b> to confirm
            <input
              className="ln-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
            />
          </label>
          <div className="set-modal-actions">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => setDeleting(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="ln-btn ln-btn--danger"
              disabled={confirmText.trim().toLowerCase() !== "delete"}
              onClick={scheduleDeletion}
            >
              Delete my account
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
