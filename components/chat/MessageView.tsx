"use client";

import { useState } from "react";
import ProviderErrorCard from "@/components/ProviderErrorCard";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { useMe } from "@/lib/client/me";
import { speak, stopSpeaking } from "@/lib/client/speech";
import { toast } from "@/lib/client/toast";
import { FILE_KINDS, formatBytes, TOOL_LABEL, type FileKind, type ToolId } from "@/lib/shared/composer";
import { messageText, type ChatMessage, type SourcesPart, type StepPart } from "@/lib/shared/chat";
import type { AnswerPayload } from "@/lib/client/conversation";
import AskUserCard from "./AskUserCard";
import Markdown from "./Markdown";
import SessionCard from "./SessionCard";
import MaterialCard from "./MaterialCard";
import VideoCard from "./VideoCard";
import SaveAsMenu from "./SaveAsMenu";
import SourcesStrip from "./SourcesStrip";
import StepTimeline from "./StepTimeline";

export function UserMessage({ m, readOnly = false }: { m: ChatMessage; readOnly?: boolean }) {
  const text = messageText(m);
  const files = m.parts.flatMap((p) => (p.type === "files" ? p.files : []));
  return (
    <div className="msg msg--user">
      {(m.meta?.tool || files.length > 0) && (
        <div className="msg__attach">
          {m.meta?.tool && (
            <span className="ln-chip ln-chip--accent">
              {TOOL_LABEL[m.meta.tool as ToolId] ?? m.meta.tool}
            </span>
          )}
          {files.map((f) => (
            <span key={f.id} className="ln-file msg__file">
              <span
                className={`ln-file__tile ln-file__tile--${FILE_KINDS[f.kind as FileKind]?.tile ?? "doc"}`}
                aria-hidden="true"
              >
                {(FILE_KINDS[f.kind as FileKind]?.label ?? "FILE").slice(0, 4)}
              </span>
              <span className="ln-file__body">
                <span className="ln-file__name">{f.name}</span>
                {!readOnly && (
                  <span className="ln-file__meta">
                    {FILE_KINDS[f.kind as FileKind]?.label} · {formatBytes(f.sizeBytes)}
                  </span>
                )}
              </span>
            </span>
          ))}
        </div>
      )}
      {text && <div className="bubble-user msg__bubble">{text}</div>}
    </div>
  );
}

export function AssistantMessage({
  m,
  isLast,
  readOnly = false,
  onAnswer,
  onRegenerate,
  busy,
  fileLinks,
}: {
  m: ChatMessage;
  isLast: boolean;
  fileLinks?: Record<string, string>;
  readOnly?: boolean;
  onAnswer?: (a: AnswerPayload) => void;
  onRegenerate?: () => void;
  busy?: boolean;
}) {
  const steps = m.parts.filter((p): p is StepPart => p.type === "step");
  const sources = m.parts.find((p): p is SourcesPart => p.type === "sources")?.sources ?? [];
  const idPrefix = `m${m.id.slice(-6)}-`;
  const streaming = m.status === "streaming";
  const [caption, setCaption] = useState<{ i: number; list: string[] } | null>(null);

  return (
    <div className="msg msg--assistant" aria-busy={streaming || undefined}>
      <StepTimeline
        steps={steps}
        onRetry={!readOnly && isLast && !busy ? onRegenerate : undefined}
        hideDetail={readOnly}
      />
      {m.parts.map((p, i) => {
        switch (p.type) {
          case "text":
            return (
              <Markdown
                key={i}
                text={p.text}
                sources={sources}
                idPrefix={idPrefix}
                fileLinks={readOnly ? undefined : fileLinks}
              />
            );
          case "ask_user":
            return (
              <AskUserCard
                key={p.id}
                ask={p}
                disabled={busy || !isLast}
                onSubmit={
                  !readOnly && onAnswer ? (a) => onAnswer({ messageId: m.id, askId: p.id, ...a }) : undefined
                }
              />
            );
          case "session_card":
            return <SessionCard key={p.activityId} card={p} readOnly={readOnly} />;
          case "material_card":
            return <MaterialCard key={p.materialId} card={p} readOnly={readOnly} />;
          case "video_card":
            return <VideoCard key={p.videoId} card={p} readOnly={readOnly} />;
          case "error":
            return p.kind === "interrupted" ? (
              <div key={i} className="ln-banner ln-banner--danger">
                <span style={{ flex: 1 }}>{p.message}</span>
                {!readOnly && isLast && onRegenerate && (
                  <button
                    type="button"
                    className="ln-btn ln-btn--secondary ln-btn--sm"
                    onClick={onRegenerate}
                  >
                    Regenerate
                  </button>
                )}
              </div>
            ) : (
              <ProviderErrorCard
                key={i}
                kind={p.kind}
                message={p.message}
                onRetry={!readOnly && isLast ? onRegenerate : undefined}
              />
            );
          default:
            return null;
        }
      })}
      {streaming && !m.parts.some((p) => p.type === "text") && !steps.length && (
        <div className="ln-steps">
          <div className="ln-step">
            <span className="ln-spin" /> Agent is thinking
          </div>
        </div>
      )}
      <SourcesStrip sources={sources} idPrefix={idPrefix} />
      {caption && (
        <p className="ln-captions msg__caption" aria-live="polite">
          <b>{caption.list[caption.i]}</b>
        </p>
      )}
      {!readOnly && !streaming && m.status !== "waiting" && (
        <MessageActions
          m={m}
          isLast={isLast}
          onRegenerate={onRegenerate}
          busy={busy}
          onCaption={setCaption}
        />
      )}
    </div>
  );
}

function MessageActions({
  m,
  isLast,
  onRegenerate,
  busy,
  onCaption,
}: {
  m: ChatMessage;
  isLast: boolean;
  onRegenerate?: () => void;
  busy?: boolean;
  onCaption: (c: { i: number; list: string[] } | null) => void;
}) {
  const me = useMe();
  const [rating, setRating] = useState<1 | -1 | 0>(m.feedback?.rating ?? 0);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const text = messageText(m);

  async function rate(r: 1 | -1) {
    const next = rating === r ? 0 : r;
    setRating(next);
    setAskReason(next === -1);
    const res = await api(`/api/messages/${m.id}/feedback`, { body: { rating: next, reason: null } });
    if (!res.ok) toast(res.error, "error");
  }

  async function sendReason() {
    const res = await api(`/api/messages/${m.id}/feedback`, {
      body: { rating: -1, reason: reason.trim() || null },
    });
    setAskReason(false);
    toast(res.ok ? "Thanks, that helps Lumi improve." : res.error, res.ok ? "success" : "error");
  }

  function listen() {
    if (speaking) {
      stopSpeaking();
      return;
    }
    setSpeaking(true);
    speak(text, {
      rate: me?.voice.speed ?? 1,
      onSentence: (i, list) => onCaption({ i, list }),
      onEnd: () => {
        setSpeaking(false);
        onCaption(null);
      },
    });
  }

  return (
    <>
      <div className="msg__actions" role="toolbar" aria-label="Message actions">
        <button
          type="button"
          aria-label="Copy"
          title="Copy"
          disabled={!text}
          onClick={async () => {
            await navigator.clipboard.writeText(text).catch(() => {});
            toast("Copied");
          }}
        >
          <Icon name="copy" size={15} />
        </button>
        <button
          type="button"
          aria-label={speaking ? "Stop listening" : "Listen"}
          title="Listen"
          aria-pressed={speaking}
          disabled={!text}
          onClick={listen}
        >
          {speaking ? (
            <span className="ln-audiobars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <span aria-hidden="true">▶</span>
          )}
        </button>
        <button
          type="button"
          aria-label="Good answer"
          title="Good answer"
          aria-pressed={rating === 1}
          onClick={() => rate(1)}
        >
          👍
        </button>
        <button
          type="button"
          aria-label="Bad answer"
          title="Bad answer"
          aria-pressed={rating === -1}
          onClick={() => rate(-1)}
        >
          👎
        </button>
        {text && <SaveAsMenu messageId={m.id} />}
        {isLast && onRegenerate && (
          <button
            type="button"
            aria-label="Regenerate"
            title="Regenerate"
            disabled={busy}
            onClick={onRegenerate}
          >
            <Icon name="history" size={15} />
          </button>
        )}
        {m.model && <span className="msg__model">{m.model.model}</span>}
      </div>
      {askReason && (
        <form
          className="msg__reason"
          onSubmit={(e) => {
            e.preventDefault();
            void sendReason();
          }}
        >
          <input
            className="ln-input"
            placeholder="What went wrong? (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
            aria-label="What went wrong"
          />
          <button type="submit" className="ln-btn ln-btn--secondary ln-btn--sm">
            Send
          </button>
          <button
            type="button"
            className="ln-btn ln-btn--ghost ln-btn--sm"
            onClick={() => setAskReason(false)}
          >
            Skip
          </button>
        </form>
      )}
    </>
  );
}
