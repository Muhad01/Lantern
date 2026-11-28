// Spec 14: AI explainer videos. Types and pure helpers shared by the server and the UI.
import type { VoicePersona } from "./settings";

export const VIDEO_LENGTHS = [1, 3, 5] as const;
export type VideoLength = (typeof VIDEO_LENGTHS)[number];

/** Scenes per video length: roughly 15–25 seconds of narration each. */
export const SCENES_FOR: Record<VideoLength, number> = { 1: 4, 3: 8, 5: 12 };

export type VideoStage = "script" | "voice" | "animating" | "rendering" | "ready" | "failed";
export const VIDEO_STAGES: { id: Exclude<VideoStage, "failed" | "ready">; label: string }[] = [
  { id: "script", label: "Script" },
  { id: "voice", label: "Voice" },
  { id: "animating", label: "Animating" },
  { id: "rendering", label: "Rendering" },
];

/** ok = rendered by Manim; fallback = Manim failed after retries, a plain title card stands in. */
export type SceneStatus = "pending" | "ok" | "fallback";

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface VideoSceneView {
  n: number;
  narration: string;
  status: SceneStatus;
  error: string | null;
}

export interface VideoView {
  id: string;
  title: string;
  stage: VideoStage;
  /** Scenes animated so far, during "animating". */
  progress: { done: number; total: number };
  scenes: VideoSceneView[];
  persona: VoicePersona;
  durationSec: number | null;
  error: string | null;
  shareUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Splits a scene's narration into caption cues across its duration, by sentence and in
 * proportion to length (pure). Long sentences are split at commas to stay readable.
 */
export function cuesFor(narration: string, offset: number, duration: number): Cue[] {
  const parts = narration
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .flatMap((s) => (s.length > 90 ? s.split(/(?<=,)\s+/) : [s]))
    .filter(Boolean);
  const total = parts.reduce((n, p) => n + p.length, 0) || 1;
  let t = offset;
  return parts.map((text) => {
    const start = t;
    t += (text.length / total) * duration;
    return { start: round(start), end: round(t), text };
  });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function stamp(s: number, sep: "." | ","): string {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}${sep}${pad(ms % 1000, 3)}`;
}

export const toVtt = (cues: Cue[]) =>
  `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text}`).join("\n\n")}\n`;

export const toSrt = (cues: Cue[]) =>
  `${cues.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}`).join("\n\n")}\n`;
