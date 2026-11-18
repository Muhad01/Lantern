"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Modal, useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { createActivity } from "@/lib/client/activities";
import { toast } from "@/lib/client/toast";
import { APP_VERSION, newIssueUrl } from "@/lib/shared/links";

const download = (href: string) => {
  const a = document.createElement("a");
  a.href = href;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
};

/** ⤓ Download: original file, annotated PDF, transcript (spec 08 Export). */
export function DownloadMenu({ sessionId, fileId }: { sessionId: string; fileId: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), root);
  const pick = (href: string, note: string) => {
    setOpen(false);
    toast(note, "info", 2500);
    download(href);
  };
  return (
    <div className="tb-pop" ref={root}>
      <button type="button" aria-label="Download" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M12 3v12M6 11l6 6 6-6M4 21h16" />
        </svg>
      </button>
      {open && (
        <div className="ln-menu tb-dl" role="menu">
          {fileId && (
            <button
              type="button"
              role="menuitem"
              className="ln-menu__item"
              onClick={() => pick(`/api/files/${fileId}/raw`, "Downloading the original file…")}
            >
              Original file
            </button>
          )}
          {fileId && (
            <button
              type="button"
              role="menuitem"
              className="ln-menu__item"
              onClick={() =>
                pick(`/api/sessions/${sessionId}/export?format=pdf`, "Preparing your annotated PDF…")
              }
            >
              Annotated PDF
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="ln-menu__item"
            onClick={() => pick(`/api/sessions/${sessionId}/export?format=md`, "Downloading the transcript…")}
          >
            Transcript (Markdown)
          </button>
          {fileId && (
            <button
              type="button"
              role="menuitem"
              className="ln-menu__item"
              onClick={async () => {
                setOpen(false);
                const r = await createActivity({
                  prompt: "Make flashcards from this file, covering what my walkthrough explained.",
                  tool: "flashcards",
                  fileIds: [fileId],
                });
                if (!r.ok) return toast(r.error, "error");
                router.push(`/c/${r.data.activity.id}`);
              }}
            >
              Turn into flashcards
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** ⚑ Report a problem with this session (wrong highlight, voice, content…). */
export function ReportButton({ sessionId, page }: { sessionId: string; page: number | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const context = `Session ${sessionId}${page ? ` · page ${page}` : ""} · v${APP_VERSION}`;

  const send = async () => {
    if (text.trim().length < 3) return toast("Tell us a little more.", "error");
    setBusy(true);
    const r = await api("/api/feedback", {
      body: { type: "bug", text: text.trim(), page: `${location.pathname} (${context})` },
    });
    setBusy(false);
    if (r.ok) {
      toast("Thanks! The report was sent.");
      setOpen(false);
      setText("");
      return;
    }
    // No feedback webhook on this server: fall back to a prefilled GitHub issue.
    const url = newIssueUrl(
      `Session problem: ${text.trim().slice(0, 60)}`,
      `${text.trim()}\n\n${context}`,
      "bug",
    );
    if (url) {
      window.open(url, "_blank", "noopener");
      setOpen(false);
    } else toast(r.error, "error");
  };

  return (
    <>
      <button type="button" aria-label="Report a problem" onClick={() => setOpen(true)}>
        <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M4 22V4M4 4h13l-2 4 2 4H4" />
        </svg>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Report a problem">
        <div className="tb-settings">
          <p className="ln-muted" style={{ margin: 0 }}>
            A highlight on the wrong words, a voice glitch, something the tutor got wrong? Tell us what
            happened.
          </p>
          <textarea
            className="ln-input"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What went wrong?"
            style={{ height: "auto", padding: 10 }}
          />
          <span className="ln-muted tb-small">Sent with: {context}</span>
          <div className="ln-modal__actions">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="ln-btn ln-btn--primary" disabled={busy} onClick={send}>
              {busy ? "Sending…" : "Send report"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export type NotesRange = "page" | "all";
export type NotesFormat = "jpg" | "pdf";

/**
 * ⇪ Share on the whiteboard (spec 09): a public replay link once the lesson has ended (copy or
 * revoke), whiteboard notes as JPG/PDF (this page or all pages), and the transcript (MD/TXT).
 */
export function ShareMenu({
  sessionId,
  ended,
  token,
  onToken,
  onExportNotes,
}: {
  sessionId: string;
  ended: boolean;
  token: string | null;
  onToken: (t: string | null) => void;
  onExportNotes: (range: NotesRange, format: NotesFormat) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<NotesRange>("page");
  const [format, setFormat] = useState<NotesFormat>("pdf");
  const [busy, setBusy] = useState<"link" | "notes" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open && busy !== "notes", () => setOpen(false), root);
  const url = token ? `${typeof location === "undefined" ? "" : location.origin}/replay/${token}` : "";

  const createLink = async () => {
    setBusy("link");
    const r = await api<{ token: string; url: string }>(`/api/sessions/${sessionId}/replay`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    onToken(r.data.token);
    const full = `${location.origin}/replay/${r.data.token}`;
    try {
      await navigator.clipboard.writeText(full);
      toast("Replay link copied. Anyone with the link can watch it.");
    } catch {
      toast("Replay link created.");
    }
  };
  const revoke = async () => {
    setBusy("link");
    const r = await api(`/api/sessions/${sessionId}/replay`, { method: "DELETE" });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    onToken(null);
    toast("Replay link turned off. The old link no longer works.");
  };
  const exportNotes = async () => {
    setBusy("notes");
    try {
      await onExportNotes(range, format);
    } finally {
      setBusy(null);
    }
  };
  const radio = <T extends string>(label: string, value: T, options: [T, string][], set: (v: T) => void) => (
    <div className="tb-field">
      <span className="tb-small ln-muted">{label}</span>
      <div className="tb-seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="tb-pop" ref={root} data-tour="share">
      <button
        type="button"
        aria-label="Share and export"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
        </svg>
      </button>
      {open && (
        <div className="ln-menu tb-dl tb-share" role="dialog" aria-label="Share and export">
          <section className="tb-share__sec">
            <b>Share replay link</b>
            {!ended ? (
              <span className="ln-muted tb-small">
                Available once the lesson ends. Anyone with the link can watch a read-only replay.
              </span>
            ) : token ? (
              <>
                <input className="ln-input tb-share__url" readOnly value={url} onFocus={(e) => e.target.select()} />
                <div className="tb-share__row">
                  <button
                    type="button"
                    className="ln-btn ln-btn--secondary ln-btn--sm"
                    onClick={() =>
                      void navigator.clipboard.writeText(url).then(
                        () => toast("Link copied."),
                        () => toast("Couldn't copy. Select the link and copy it.", "error"),
                      )
                    }
                  >
                    Copy link
                  </button>
                  <button
                    type="button"
                    className="ln-btn ln-btn--ghost ln-btn--sm"
                    disabled={busy === "link"}
                    onClick={revoke}
                  >
                    Revoke
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="ln-muted tb-small">A public, read-only replay of the board, voice and captions.</span>
                <button
                  type="button"
                  className="ln-btn ln-btn--secondary ln-btn--sm"
                  disabled={busy === "link"}
                  onClick={createLink}
                >
                  {busy === "link" ? "Creating…" : "Create replay link"}
                </button>
              </>
            )}
          </section>
          <section className="tb-share__sec">
            <b>Export whiteboard notes</b>
            {radio<NotesRange>(
              "Range",
              range,
              [
                ["page", "This page"],
                ["all", "All pages"],
              ],
              setRange,
            )}
            {radio<NotesFormat>(
              "Format",
              format,
              [
                ["jpg", "JPG"],
                ["pdf", "PDF"],
              ],
              setFormat,
            )}
            <button
              type="button"
              className="ln-btn ln-btn--primary ln-btn--sm"
              disabled={busy === "notes"}
              onClick={exportNotes}
            >
              {busy === "notes" ? "Exporting…" : "Export"}
            </button>
          </section>
          <section className="tb-share__sec">
            <b>Export transcript</b>
            <div className="tb-share__row">
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                onClick={() => download(`/api/sessions/${sessionId}/export?format=md`)}
              >
                Markdown
              </button>
              <button
                type="button"
                className="ln-btn ln-btn--secondary ln-btn--sm"
                onClick={() => download(`/api/sessions/${sessionId}/export?format=txt`)}
              >
                Text
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
