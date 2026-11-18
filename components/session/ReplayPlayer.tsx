"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LanternMark } from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";
import { applyCommand, emptyBoard, quizCommand, type BoardState } from "@/lib/client/teach/board";
import type { BoardCommand, KeypointStatus, ReplayData } from "@/lib/shared/teach";
import KeypointTracker from "./KeypointTracker";
import WhiteboardStage from "./WhiteboardStage";
import { I } from "./icons";

type Frame = {
  board: BoardState;
  keypoints: Record<string, KeypointStatus>;
  current: number;
  caption: string | null;
  speaker: "tutor" | "learner" | null;
  check: { question: string; options: string[]; answer: number | null; chosen: string | null } | null;
};

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Seconds an event takes at 1×: speech by word count, board actions briefly. */
function duration(type: string, payload: Record<string, unknown>): number {
  if (type === "say") return Math.max(1.4, String(payload.text ?? "").split(/\s+/).length / 2.6);
  if (type === "user") return 2;
  if (type === "quick_check") return 4;
  return 0.45;
}

/**
 * Read-only lesson replay (spec 09 `/replay/[token]`): the board rebuilds from the session's
 * events with captions, play/pause, a scrubber with keypoint markers and speed control. The voice
 * isn't stored, so "Voice" reads the captions with the browser's own speech.
 */
export default function ReplayPlayer({
  data,
  token,
  slideSrc,
  resumeHref,
}: {
  data: ReplayData;
  /** Shared replay token; the owner's replay passes `slideSrc` (a base path) instead. */
  token?: string;
  slideSrc?: string;
  /** Owner replay (spec 13): link back into the live session. */
  resumeHref?: string;
}) {
  const slideBase = slideSrc ?? `/api/replay/${token}/slides`;
  const events = data.events;

  // Every frame of the replay, and when each event starts.
  const { frames, starts, total, markers } = useMemo(() => {
    let board = emptyBoard();
    const keypoints: Record<string, KeypointStatus> = {};
    let current = 0;
    let caption: string | null = null;
    let speaker: Frame["speaker"] = null;
    let check: Frame["check"] = null;
    const frames: Frame[] = [{ board, keypoints: { ...keypoints }, current, caption, speaker, check }];
    const starts: number[] = [];
    const markers: { t: number; title: string }[] = [];
    let t = 0;
    for (const e of events) {
      starts.push(t);
      const p = e.payload;
      if (e.type === "say") {
        caption = String(p.text ?? "");
        speaker = "tutor";
      } else if (e.type === "user") {
        caption = String(p.text ?? "");
        speaker = "learner";
        const open = check as Frame["check"];
        if (open && !open.chosen) check = { ...open, chosen: caption };
      } else if (e.type === "quick_check") {
        const options = (p.options as string[]) ?? [];
        check = {
          question: String(p.question ?? ""),
          options,
          answer: typeof p.answerIndex === "number" ? p.answerIndex : null,
          chosen: null,
        };
        board = applyCommand(board, e.seq, quizCommand(check.question, options));
      } else if (e.type === "cmd") {
        const cmd = p as unknown as BoardCommand;
        if (cmd.cmd === "mark_keypoint" && cmd.keypointId) {
          keypoints[cmd.keypointId] = cmd.status ?? "done";
          const i = data.keypoints.findIndex((k) => k.id === cmd.keypointId);
          if (cmd.status !== "pending" && i >= 0) {
            if (cmd.status === "done") markers.push({ t, title: data.keypoints[i].title });
            current = cmd.status === "done" ? Math.min(i + 1, data.keypoints.length - 1) : i;
          }
        } else {
          if (cmd.cmd === "write" && cmd.style === "heading") check = null;
          board = applyCommand(board, e.seq, cmd);
        }
      }
      t += duration(e.type, p);
      frames.push({ board, keypoints: { ...keypoints }, current, caption, speaker, check });
    }
    return { frames, starts, total: t, markers };
  }, [events, data.keypoints]);

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [voice, setVoice] = useState(true);
  const [animFrom, setAnimFrom] = useState(0);
  const [viewBoard, setViewBoard] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frame = frames[idx];
  const done = idx >= events.length;

  const stopTimers = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }, []);

  // Play the event at idx, then step to the next one.
  useEffect(() => {
    if (!playing) return;
    if (idx >= events.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlaying(false);
      return;
    }
    const e = events[idx];
    let moved = false;
    const next = () => {
      if (moved) return;
      moved = true;
      setIdx((i) => i + 1);
    };
    const ms = (duration(e.type, e.payload) * 1000) / speed;
    const canSpeak = voice && e.type === "say" && typeof speechSynthesis !== "undefined";
    if (canSpeak) {
      const u = new SpeechSynthesisUtterance(String(e.payload.text ?? ""));
      u.rate = Math.min(2, speed);
      u.onend = next;
      u.onerror = next;
      speechSynthesis.speak(u);
      // Safety net if the browser never fires onend.
      timer.current = setTimeout(next, ms * 2.5 + 4000);
    } else timer.current = setTimeout(next, ms);
    return stopTimers;
  }, [playing, idx, events, speed, voice, stopTimers]);

  useEffect(() => stopTimers, [stopTimers]);

  const seekTo = (i: number) => {
    stopTimers();
    const j = Math.max(0, Math.min(events.length, i));
    setAnimFrom(events[j - 1]?.seq ?? 0);
    setViewBoard(null);
    setIdx(j);
  };
  const seekTime = (t: number) => {
    let i = 0;
    while (i < starts.length && starts[i] <= t) i++;
    seekTo(i);
  };
  const toggle = () => {
    if (done) {
      seekTo(0);
      setPlaying(true);
      return;
    }
    if (playing) stopTimers();
    setPlaying((p) => !p);
  };

  const shown = viewBoard ?? frame.board.board;
  const page = frame.board.boards[shown] ?? { items: [], links: [] };
  const now = idx < starts.length ? starts[idx] : total;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <div className="ln-root tb-root rp-root">
      <section className="stage tb-stage rp-stage ln-dots" aria-label="Lesson replay">
        <header className="tb-top">
          <div className="tb-top__left">
            <Link className="plain lp-brand" href={resumeHref ? "/history" : "/"} aria-label={resumeHref ? "Back to History" : "Lantern"}>
              <LanternMark size={22} />
            </Link>
            <span className="ln-titlepill tb-title">
              {playing && frame.speaker === "tutor" ? (
                <span className="ln-audiobars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
              <span className="tb-title__text">{data.title}</span>
            </span>
            <span className="ln-badge ln-badge--neutral">{resumeHref ? "Replay" : "Read-only replay"}</span>
            {resumeHref && (
              <Link className="ln-btn ln-btn--ghost ln-btn--sm" href={resumeHref}>
                Open the session
              </Link>
            )}
          </div>
          <div className="tb-top__right">
            <ThemeToggle variant="toolbar" />
            <div className="ln-toolbar">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))}>
                {I.minus}
              </button>
              <span className="tb-zoom">{Math.round(zoom * 100)}%</span>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)))}>
                {I.plus}
              </button>
            </div>
            <div className="ln-toolbar">
              <button
                type="button"
                aria-label="Previous board page"
                disabled={shown === 0}
                onClick={() => setViewBoard(shown - 1)}
              >
                ‹
              </button>
              <span className="tb-pages">
                {shown + 1}/{frame.board.boards.length}
              </span>
              <button
                type="button"
                aria-label="Next board page"
                disabled={shown >= frame.board.boards.length - 1}
                onClick={() => setViewBoard(shown + 1 >= frame.board.boards.length - 1 ? null : shown + 1)}
              >
                ›
              </button>
            </div>
          </div>
        </header>

        <div className="tb-board">
          <WhiteboardStage
            items={page.items}
            links={page.links}
            animateFrom={viewBoard === null ? animFrom : Number.MAX_SAFE_INTEGER}
            zoom={zoom}
            font={data.annotationFont}
            slideSrc={(ref, p) => `${slideBase}/${ref}/${p}`}
          />
          <KeypointTracker keypoints={data.keypoints} status={frame.keypoints} current={frame.current} />
          {idx === 0 && !playing && (
            <button type="button" className="rp-bigplay" onClick={toggle} aria-label="Play the lesson">
              {I.play}
              <span>Play the lesson</span>
            </button>
          )}
        </div>

        <div className="tb-bottom">
          <p className="ln-captions tb-captions" aria-live="polite">
            {frame.caption ? (
              <>
                {frame.speaker === "learner" && <b>Learner: </b>}
                {frame.caption}
              </>
            ) : (
              " "
            )}
          </p>
          {frame.check && (
            <div className="ln-quick tb-quick">
              <b className="tb-quick__q">{frame.check.question}</b>
              <div className="tb-quick__opts">
                {frame.check.options.map((o, i) => (
                  <span
                    key={i}
                    className={`ln-chip tb-chip${frame.check!.chosen && frame.check!.answer === i ? " tb-chip--right" : frame.check!.chosen === o ? " tb-chip--wrong" : ""}`}
                  >
                    {o}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="rp-controls">
            <button
              type="button"
              className="ln-iconbtn"
              aria-label={playing ? "Pause" : done ? "Replay from the start" : "Play"}
              onClick={toggle}
            >
              {playing ? I.pause : I.play}
            </button>
            <span className="rp-time ln-muted">
              {fmt(now / speed)} / {fmt(total / speed)}
            </span>
            <div className="rp-scrub">
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.ceil(total))}
                step={0.5}
                value={Math.min(now, total)}
                aria-label="Seek"
                onChange={(e) => seekTime(Number(e.target.value))}
              />
              {markers.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  className="rp-marker"
                  style={{ left: `${(m.t / Math.max(1, total)) * 100}%` }}
                  title={`Keypoint done: ${m.title}`}
                  aria-label={`Jump to the end of keypoint: ${m.title}`}
                  onClick={() => seekTime(m.t)}
                />
              ))}
            </div>
            <label className="rp-speed">
              <span className="tb-sr">Speed</span>
              <select className="ln-input" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="ln-iconbtn"
              aria-label={voice ? "Turn the voice off" : "Turn the voice on"}
              aria-pressed={voice}
              onClick={() => {
                if (voice) speechSynthesis?.cancel();
                setVoice((v) => !v);
              }}
            >
              {voice ? I.speaker : I.speakerOff}
            </button>
          </div>
          {!resumeHref && (
            <p className="ln-muted tb-small rp-foot">
              Shared from <Link href="/">Lantern</Link>. Files show as snippets only.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
