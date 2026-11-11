"use client";

import { useCallback, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { openShell } from "@/components/shell/events";
import { useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { LANGUAGES } from "@/lib/shared/languages";
import { messageText, type ChatMessage } from "@/lib/shared/chat";
import type { ConversationActivity } from "@/lib/client/conversation";

function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  return { open, setOpen, close, root };
}

/** Conversation header (spec 05): title, language toggle, voice toggle, Share/Export, Have an issue? */
export default function ChatHeader({
  activity,
  messages,
  onChange,
  voiceOn,
  onVoice,
  voiceState,
}: {
  activity: ConversationActivity;
  messages: ChatMessage[];
  onChange: (a: ConversationActivity) => void;
  voiceOn: boolean;
  onVoice: (on: boolean) => void;
  voiceState: string;
}) {
  const { open: shareOpen, setOpen: setShareOpen, close: closeShare, root: shareRoot } = usePopover();
  const [linkBusy, setLinkBusy] = useState(false);

  async function setLanguage(code: string) {
    const replyLanguage = code === "" ? null : code;
    const r = await api(`/api/activities/${activity.id}`, { method: "PATCH", body: { replyLanguage } });
    if (r.ok) onChange({ ...activity, replyLanguage });
    else toast(r.error, "error");
  }

  function exportMarkdown() {
    const lines = [`# ${activity.title}`, "", `_${new Date(activity.createdAt).toLocaleString()}_`, ""];
    for (const m of messages) {
      const text = messageText(m);
      if (!text) continue;
      lines.push(m.role === "user" ? `**You:** ${text}` : `**Lumi:** ${text}`, "");
    }
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: `${activity.title.replace(/[^\w\- ]+/g, "").slice(0, 60) || "conversation"}.md`,
    });
    a.click();
    URL.revokeObjectURL(url);
    closeShare();
  }

  async function createLink() {
    setLinkBusy(true);
    const r = await api<{ token: string; url: string }>(`/api/conversations/${activity.id}/share`, {
      body: {},
    });
    setLinkBusy(false);
    if (!r.ok) return toast(r.error, "error");
    onChange({ ...activity, shared: true, shareToken: r.data.token });
    await navigator.clipboard.writeText(r.data.url).catch(() => {});
    toast("Public link created and copied. Files and memory are never shared.");
  }

  async function revokeLink() {
    const r = await api(`/api/conversations/${activity.id}/share`, { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    onChange({ ...activity, shared: false, shareToken: null });
    toast("Public link revoked");
  }

  const shareUrl = activity.shareToken ? `${window.location.origin}/share/${activity.shareToken}` : null;

  return (
    <div className="chat-head">
      <h1 className="chat-head__title" title={activity.title}>
        {activity.title}
      </h1>
      <div className="chat-head__actions">
        <label className="sr-only" htmlFor="convo-lang">
          Reply language
        </label>
        <select
          id="convo-lang"
          className="ln-chip ln-chip--muted chat-head__lang"
          value={activity.replyLanguage ?? ""}
          onChange={(e) => setLanguage(e.target.value)}
          title="Reply language for this conversation"
        >
          <option value="">Language: default</option>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`ln-iconbtn ln-iconbtn--sm ${voiceOn ? "chat-head__voice--on" : ""}`}
          aria-pressed={voiceOn}
          aria-label={voiceOn ? "Turn voice mode off" : "Turn voice mode on"}
          title={voiceOn ? `Voice mode: ${voiceState}` : "Voice mode: answers read aloud, mic stays open"}
          onClick={() => onVoice(!voiceOn)}
        >
          🎧
        </button>
        <div ref={shareRoot} className="cmp-pop-root">
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            aria-haspopup="menu"
            aria-expanded={shareOpen}
            onClick={() => setShareOpen((o) => !o)}
          >
            <Icon name="share" size={14} /> Share
          </button>
          {shareOpen && (
            <div className="ln-menu cmp-pop chat-head__share" role="menu">
              <button type="button" className="ln-menu__item" role="menuitem" onClick={exportMarkdown}>
                Export as Markdown
              </button>
              <button
                type="button"
                className="ln-menu__item"
                role="menuitem"
                onClick={() => {
                  closeShare();
                  window.print();
                }}
              >
                Export as PDF
              </button>
              <div className="chat-head__link">
                {shareUrl ? (
                  <>
                    <span className="ln-muted">
                      Anyone with the link can read this conversation (files hidden).
                    </span>
                    <div className="ln-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="ln-btn ln-btn--secondary ln-btn--sm"
                        onClick={async () => {
                          await navigator.clipboard.writeText(shareUrl).catch(() => {});
                          toast("Link copied");
                        }}
                      >
                        Copy link
                      </button>
                      <button
                        type="button"
                        className="ln-btn ln-btn--ghost ln-btn--sm set-remove"
                        onClick={revokeLink}
                      >
                        Revoke
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ln-btn ln-btn--primary ln-btn--sm"
                    onClick={createLink}
                    disabled={linkBusy}
                  >
                    Create public link
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          className="link-button ln-muted chat-head__issue"
          onClick={() => openShell("feedback", { conversationId: activity.id, type: "bug" })}
        >
          Have an issue?
        </button>
      </div>
    </div>
  );
}
