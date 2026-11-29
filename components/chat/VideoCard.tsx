"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import type { VideoCardPart } from "@/lib/shared/chat";
import { VOICE_PERSONAS, type VoicePersona } from "@/lib/shared/settings";
import { VIDEO_STAGES, type VideoView } from "@/lib/shared/video";

const ORDER = VIDEO_STAGES.map((s) => s.id);

/** Script ✓ → Voice ✓ → Animating 2/5 → Rendering (spec 14). */
function Stages({ v }: { v: VideoView }) {
  const at = v.stage === "failed" ? -1 : ORDER.indexOf(v.stage as (typeof ORDER)[number]);
  return (
    <ol className="vid-stages" aria-label="Progress">
      {VIDEO_STAGES.map((s, i) => {
        const state = at > i ? "done" : at === i ? "now" : "todo";
        const label = s.id === "animating" && v.progress.total ? `${s.label} ${v.progress.done}/${v.progress.total}` : s.label;
        return (
          <li key={s.id} className={`vid-stage is-${state}`} aria-current={state === "now" ? "step" : undefined}>
            {state === "done" ? "✓ " : state === "now" ? <span className="ln-dot ln-dot--accent vid-pulse" aria-hidden="true" /> : null}
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** An explainer video in the chat: progress while it's made, then the player and its controls. */
export default function VideoCard({ card, readOnly = false }: { card: VideoCardPart; readOnly?: boolean }) {
  const [v, setV] = useState<VideoView | null>(null);
  const [gone, setGone] = useState(false);
  const [scene, setScene] = useState(1);
  const [captions, setCaptions] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback(async () => {
    const r = await api<{ video: VideoView }>(`/api/videos/${card.videoId}`);
    if (r.ok) setV(r.data.video);
    else if (r.status === 404) setGone(true);
  }, [card.videoId]);

  const busy = v != null && v.stage !== "ready" && v.stage !== "failed";
  useEffect(() => {
    if (readOnly) return;
    void Promise.resolve().then(load);
  }, [load, readOnly]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [busy, load]);

  useEffect(() => {
    const track = videoRef.current?.textTracks[0];
    if (track) track.mode = captions ? "showing" : "hidden";
  }, [captions, v?.stage]);

  if (readOnly || gone) {
    return (
      <div className="ln-session__card vid-card">
        <b className="sess-card__title">🎬 {card.title}</b>
        <span className="ln-muted">{gone ? "This video was deleted." : "Explainer video"}</span>
      </div>
    );
  }

  const act = async (url: string, init: Parameters<typeof api>[1], ok?: string) => {
    const r = await api<{ video: VideoView }>(url, init);
    if (!r.ok) return toast(r.error, "error");
    if (r.data.video) setV(r.data.video);
    if (ok) toast(ok);
  };
  const share = async () => {
    const r = await api<{ url: string }>(`/api/videos/${card.videoId}/share`, { method: "POST" });
    if (!r.ok) return toast(r.error, "error");
    await navigator.clipboard?.writeText(r.data.url).catch(() => {});
    toast("Link copied. Anyone with it can watch the video.");
    void load();
  };
  const revoke = async () => {
    const r = await api(`/api/videos/${card.videoId}/share`, { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    toast("Link revoked. It no longer works for anyone.");
    void load();
  };

  const fallbacks = v?.scenes.filter((s) => s.status === "fallback") ?? [];
  const src = v ? `/api/videos/${card.videoId}/file?v=${encodeURIComponent(v.updatedAt)}` : "";

  return (
    <div className="ln-session__card vid-card">
      <div className="vid-card__head">
        <b className="sess-card__title">🎬 {v?.title ?? card.title}</b>
        {v?.durationSec != null && v.stage === "ready" && (
          <span className="ln-badge ln-badge--neutral">
            {Math.floor(v.durationSec / 60)}:{String(Math.round(v.durationSec % 60)).padStart(2, "0")}
          </span>
        )}
      </div>

      {!v ? (
        <div className="ln-skel" style={{ height: 16, width: "60%" }} />
      ) : v.stage === "failed" ? (
        <div className="vid-failed" role="alert">
          <span>{v.error ?? "The video couldn't be made."}</span>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => void act(`/api/videos/${v.id}/retry`, { method: "POST" })}>
            Retry
          </button>
        </div>
      ) : v.stage !== "ready" ? (
        <>
          <Stages v={v} />
          <span className="ln-muted vid-note">This takes a few minutes. You can keep chatting; it&apos;ll appear here when it&apos;s ready.</span>
        </>
      ) : (
        <>
          <video ref={videoRef} className="vid-player" controls preload="metadata" src={src} crossOrigin="use-credentials">
            <track kind="captions" src={`/api/videos/${v.id}/captions?v=${encodeURIComponent(v.updatedAt)}`} srcLang="en" label="Captions" default />
          </video>
          {fallbacks.length > 0 && (
            <span className="ln-muted vid-note">
              Scene{fallbacks.length > 1 ? "s" : ""} {fallbacks.map((s) => s.n).join(", ")} couldn&apos;t be animated and show a title card instead. Try regenerating{" "}
              {fallbacks.length > 1 ? "them" : "it"}.
            </span>
          )}
          <div className="vid-controls">
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" aria-pressed={captions} onClick={() => setCaptions((c) => !c)}>
              Captions {captions ? "on" : "off"}
            </button>
            <a className="ln-btn ln-btn--ghost ln-btn--sm" href={`/api/videos/${v.id}/file?download=1`} download>
              Download MP4
            </a>
            <span className="vid-inline">
              <select className="ln-input ln-input--sm" aria-label="Scene to regenerate" value={scene} onChange={(e) => setScene(Number(e.target.value))}>
                {v.scenes.map((s) => (
                  <option key={s.n} value={s.n}>
                    Scene {s.n}
                    {s.status === "fallback" ? " (title card)" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ln-btn ln-btn--ghost ln-btn--sm"
                onClick={() => void act(`/api/videos/${v.id}/scenes/${scene}`, { method: "POST" }, `Regenerating scene ${scene}…`)}
              >
                Regenerate
              </button>
            </span>
            <label className="vid-inline">
              <span className="ln-muted">Voice</span>
              <select
                className="ln-input ln-input--sm"
                value={v.persona}
                onChange={(e) => void act(`/api/videos/${v.id}`, { method: "PATCH", body: { persona: e.target.value as VoicePersona } }, "Re-recording the narration…")}
              >
                {VOICE_PERSONAS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {v.shareUrl ? (
              <>
                <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void navigator.clipboard?.writeText(v.shareUrl!).then(() => toast("Link copied"))}>
                  Copy link
                </button>
                <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void revoke()}>
                  Revoke link
                </button>
              </>
            ) : (
              <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => void share()}>
                Share
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
