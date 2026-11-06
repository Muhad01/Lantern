"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { APP_VERSION, newIssueUrl } from "@/lib/shared/links";
import type { ChangelogEntry } from "@/lib/shared/me";

// ---------- Changelog (rendered from CHANGELOG.md) ----------

/** Minimal markdown for changelog bodies: "- " bullets, paragraphs, `code` and **bold**. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("`") ? (
          <code key={i} className="ln-skillpill">
            {p.slice(1, -1)}
          </code>
        ) : p.startsWith("**") ? (
          <b key={i}>{p.slice(2, -2)}</b>
        ) : (
          p
        ),
      )}
    </>
  );
}

function MarkdownBlock({ body }: { body: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={blocks.length}>
          {bullets.map((b, i) => (
            <li key={i}>
              <Inline text={b} />
            </li>
          ))}
        </ul>,
      );
      bullets = [];
    }
  };
  for (const line of body.split("\n")) {
    if (/^\s*[-*] /.test(line)) bullets.push(line.replace(/^\s*[-*] /, ""));
    else {
      flush();
      if (line.trim())
        blocks.push(
          <p key={blocks.length}>
            <Inline text={line.replace(/^#+\s*/, "")} />
          </p>,
        );
    }
  }
  flush();
  return <>{blocks}</>;
}

export function ChangelogModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const [entries, setEntries] = useState<ChangelogEntry[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void api<{ entries: ChangelogEntry[] }>("/api/changelog").then((r) => {
      if (alive) setEntries(r.ok ? r.data.entries : []);
    });
    // Opening clears the "New" badge.
    if (me && me.changelogSeen !== APP_VERSION) void updateMe({ changelogSeen: APP_VERSION });
    return () => {
      alive = false;
    };
  }, [open, me]);

  return (
    <Modal open={open} onClose={onClose} title="What's new" width={560}>
      {!entries ? (
        <div className="ln-skel" style={{ height: 120 }} aria-busy="true" />
      ) : !entries.length ? (
        <p className="ln-muted">No release notes yet.</p>
      ) : (
        <div className="shell-changelog">
          {entries.map((e) => (
            <section key={e.version}>
              <h3>
                v{e.version}
                {e.version === APP_VERSION && <span className="ln-badge ln-badge--accent">Current</span>}
                {e.date && <span className="ln-muted">{e.date}</span>}
              </h3>
              <MarkdownBlock body={e.body} />
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------- Keyboard shortcuts ----------

const GLOBAL_KEYS: [string[], string][] = [
  [["Ctrl", "K"], "Search your history"],
  [["N"], "New chat"],
  [["/"], "Focus the composer"],
  [["?"], "Show these shortcuts"],
];
const SESSION_KEYS: [string[], string][] = [
  [["Space"], "Pause / resume"],
  [["M"], "Mute / unmute mic"],
  [["←", "→"], "Previous / next page"],
  [["Esc"], "Close panels"],
];

function KeyList({ title, keys }: { title: string; keys: [string[], string][] }) {
  return (
    <div>
      <span className="ln-label">{title}</span>
      <dl className="shell-keys">
        {keys.map(([combo, label]) => (
          <div key={label}>
            <dt>
              {combo.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" width={620}>
      <div className="shell-keys-grid">
        <KeyList title="Everywhere" keys={GLOBAL_KEYS} />
        <KeyList title="In a session" keys={SESSION_KEYS} />
      </div>
      <p className="ln-muted" style={{ margin: "12px 0 0", fontSize: 13 }}>
        On a Mac, use ⌘ instead of Ctrl.
      </p>
    </Modal>
  );
}

// ---------- Feedback ----------

export function FeedbackModal({
  open,
  onClose,
  conversationId,
  initialType,
}: {
  open: boolean;
  onClose: () => void;
  conversationId: string | null;
  initialType?: "bug" | "idea" | "other";
}) {
  const pathname = usePathname();
  const [type, setType] = useState<"bug" | "idea" | "other">(initialType ?? "bug");
  const [includeId, setIncludeId] = useState(true);
  const [status, setStatus] = useState<{ kind: "sent" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("text") || "").trim();
    const convo = includeId && conversationId ? conversationId : null;
    setBusy(true);
    setStatus(null);
    // 1) Webhook on the server, if configured.
    const r = await api("/api/feedback", { body: { type, text, conversationId: convo, page: pathname } });
    setBusy(false);
    if (r.ok) {
      setStatus({ kind: "sent", text: "Thanks! Your feedback was sent." });
      return;
    }
    // 2) Otherwise a prefilled GitHub issue.
    const body = `${text}\n\n---\nPage: ${pathname}\nVersion: ${APP_VERSION}${convo ? `\nConversation: ${convo}` : ""}`;
    const label = type === "bug" ? "bug" : type === "idea" ? "enhancement" : undefined;
    const url = newIssueUrl(`[${type}] ${text.split("\n")[0].slice(0, 70)}`, body, label);
    if (url) {
      window.open(url, "_blank", "noopener");
      setStatus({ kind: "sent", text: "We opened a prefilled GitHub issue in a new tab. Submit it there." });
    } else {
      setStatus({
        kind: "error",
        text: "Feedback isn't set up on this server yet (no webhook or GitHub repo configured).",
      });
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Send feedback">
      {status?.kind === "sent" ? (
        <div className="shell-feedback-done">
          <p>{status.text}</p>
          <button type="button" className="ln-btn ln-btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="auth-form">
          <div className="ln-seg" role="radiogroup" aria-label="Feedback type">
            {(["bug", "idea", "other"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}>
                {t === "bug" ? "Bug" : t === "idea" ? "Idea" : "Other"}
              </button>
            ))}
          </div>
          <label className="auth-field">
            {type === "bug" ? "What went wrong?" : type === "idea" ? "What would help you?" : "Your message"}
            <textarea
              name="text"
              className="ln-input shell-textarea"
              rows={5}
              required
              minLength={3}
              maxLength={5000}
            />
          </label>
          {conversationId && (
            <label className="shell-check">
              <input type="checkbox" checked={includeId} onChange={(e) => setIncludeId(e.target.checked)} />
              Include this conversation&apos;s id
            </label>
          )}
          {status?.kind === "error" && (
            <div className="ln-banner ln-banner--danger" role="alert">
              {status.text}
            </div>
          )}
          <button
            type="submit"
            className="ln-btn ln-btn--primary"
            disabled={busy}
            style={{ alignSelf: "flex-end" }}
          >
            Send
          </button>
        </form>
      )}
    </Modal>
  );
}
