"use client";

import { api } from "@/lib/client/api";
import { VOICE_PERSONAS, type VoicePersona } from "@/lib/shared/settings";

export type WordTiming = { w: string; start: number; end: number };
export type Clip =
  | { kind: "audio"; url: string; duration: number; words: WordTiming[]; engine: string }
  | { kind: "speech"; text: string; words: WordTiming[]; engine: "speechSynthesis" };

export type VoiceEngine = "kokoro" | "speechSynthesis" | "provider";

export class AutoplayBlocked extends Error {
  constructor() {
    super("The browser wants a tap before audio can play.");
  }
}

// ---------- Kokoro worker (shared across the app, survives navigation) ----------

type KokoroState = { status: "idle" | "loading" | "ready" | "failed"; progress: number; error?: string };
let kokoroWorker: Worker | null = null;
let kokoroState: KokoroState = { status: "idle", progress: 0 };
const kokoroListeners = new Set<(s: KokoroState) => void>();
const kokoroPending = new Map<
  number,
  { resolve: (v: { wav: ArrayBuffer; duration: number }) => void; reject: (e: Error) => void }
>();
let kokoroId = 0;
let kokoroReady: Promise<void> | null = null;

function setKokoro(s: Partial<KokoroState>) {
  kokoroState = { ...kokoroState, ...s };
  kokoroListeners.forEach((l) => l(kokoroState));
}

export function onKokoroState(fn: (s: KokoroState) => void) {
  kokoroListeners.add(fn);
  fn(kokoroState);
  return () => void kokoroListeners.delete(fn);
}

let kokoroRuntime: { device: "webgpu" | "wasm"; dtype: "fp32" | "q8" } | undefined;

/** Spec 15 ladder: picks Kokoro's device and precision before the first load (later calls are ignored). */
export function configureKokoro(runtime: { device: "webgpu" | "wasm"; dtype: "fp32" | "q8" }) {
  if (!kokoroReady) kokoroRuntime = runtime;
}

/** Starts downloading/loading Kokoro (no-op when already loading or ready). */
export function loadKokoro(): Promise<void> {
  if (kokoroReady) return kokoroReady;
  if (typeof Worker === "undefined") {
    setKokoro({ status: "failed", error: "Web Workers aren't available." });
    return Promise.reject(new Error("no workers"));
  }
  kokoroWorker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
  kokoroWorker.onmessage = (e: MessageEvent) => {
    const m = e.data as {
      id?: number;
      type: string;
      wav?: ArrayBuffer;
      duration?: number;
      error?: string;
      progress?: number;
    };
    if (m.type === "progress")
      return setKokoro({ progress: Math.max(kokoroState.progress, m.progress ?? 0) });
    const p = m.id != null ? kokoroPending.get(m.id) : undefined;
    if (!p) return;
    kokoroPending.delete(m.id!);
    if (m.type === "error") p.reject(new Error(m.error));
    else p.resolve({ wav: m.wav ?? new ArrayBuffer(0), duration: m.duration ?? 0 });
  };
  setKokoro({ status: "loading" });
  kokoroReady = callKokoro({ type: "load", runtime: kokoroRuntime })
    .then(() => setKokoro({ status: "ready", progress: 100 }))
    .catch((err: Error) => {
      setKokoro({ status: "failed", error: err.message });
      kokoroReady = null;
      kokoroWorker?.terminate();
      kokoroWorker = null;
      throw err;
    });
  return kokoroReady;
}

function callKokoro(
  msg: { type: "load"; runtime?: typeof kokoroRuntime } | { type: "speak"; text: string; voice: string },
) {
  return new Promise<{ wav: ArrayBuffer; duration: number }>((resolve, reject) => {
    const id = ++kokoroId;
    kokoroPending.set(id, { resolve, reject });
    kokoroWorker!.postMessage({ id, ...msg });
  });
}

// ---------- Word timings ----------

/** Estimated word timings when the engine gives none: proportional to length, with pauses at punctuation. */
export function estimateWords(text: string, duration: number): WordTiming[] {
  const words = text.split(/\s+/).filter(Boolean);
  const weight = (w: string) => w.length + 2 + (/[.!?]$/.test(w) ? 6 : /[,;:]$/.test(w) ? 3 : 0);
  const total = words.reduce((a, w) => a + weight(w), 0) || 1;
  const lead = Math.min(0.08, duration * 0.02);
  const span = Math.max(0, duration * 0.97 - lead);
  let t = lead;
  return words.map((w) => {
    const d = (weight(w) / total) * span;
    const out = { w, start: t, end: t + d };
    t += d;
    return out;
  });
}

// ---------- Narrator ----------

export type PlayHandle = {
  /** Resolves when the clip finished, was stopped, or failed. */
  done: Promise<void>;
  stop(fadeMs?: number): void;
  pause(): void;
  resume(): void;
  /** Fade out and hold (learner started talking); resume() brings the volume back. */
  duck(fadeMs?: number): void;
  setVolume(v: number): void;
  setRate(r: number): void;
};

/**
 * Speaks sentences through the chosen engine (spec 07 Voice): Kokoro in the browser (default),
 * the browser's speechSynthesis (fallback, and while Kokoro downloads), or the user's provider
 * voice through /api/tts. Audio is generated at 1× and sped up client-side.
 */
export class Narrator {
  engine: VoiceEngine;
  persona: VoicePersona = "warm";
  speed = 1;
  volume = 1;
  muted = false;
  activityId: string | null = null;
  private seconds: Record<string, number> = {};

  constructor(engine: VoiceEngine) {
    this.engine = engine;
    if (engine === "kokoro") void loadKokoro().catch(() => {});
  }

  private get personaInfo() {
    return VOICE_PERSONAS.find((p) => p.id === this.persona) ?? VOICE_PERSONAS[0];
  }

  /** Which engine the next sentence will actually use. */
  get effectiveEngine(): VoiceEngine {
    if (this.engine === "kokoro" && kokoroState.status !== "ready") return "speechSynthesis";
    return this.engine;
  }

  /** Synthesises a sentence ahead of time (prefetch keeps gaps between sentences short). */
  async prepare(text: string): Promise<Clip> {
    const engine = this.effectiveEngine;
    if (engine === "kokoro") {
      try {
        const { wav, duration } = await callKokoro({ type: "speak", text, voice: this.personaInfo.voice });
        const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
        return { kind: "audio", url, duration, words: estimateWords(text, duration), engine: "kokoro" };
      } catch {
        // fall through to the browser voice for this sentence
      }
    }
    if (engine === "provider") {
      const r = await api<{ audio: string; mediaType: string; words: WordTiming[] | null }>("/api/tts", {
        body: { text, persona: this.persona, activityId: this.activityId ?? undefined },
      });
      if (r.ok) {
        const bytes = Uint8Array.from(atob(r.data.audio), (ch) => ch.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: r.data.mediaType }));
        const duration = await audioDuration(url);
        return {
          kind: "audio",
          url,
          duration,
          words: r.data.words ?? estimateWords(text, duration),
          engine: "provider",
        };
      }
    }
    // speechSynthesis can't pre-render; timings come from boundary events (estimate as backup).
    return { kind: "speech", text, words: estimateWords(text, text.length / 14), engine: "speechSynthesis" };
  }

  /**
   * Plays a clip. `onStart` fires when audio actually starts (board commands hang off it),
   * `onWord` as each word is reached (captions).
   */
  play(clip: Clip, cb: { onStart?: () => void; onWord?: (i: number) => void } = {}): PlayHandle {
    const rate = Math.min(3, Math.max(0.5, this.speed * this.personaInfo.speed));
    const vol = this.muted ? 0 : this.volume;
    return clip.kind === "audio" ? this.playAudio(clip, rate, vol, cb) : this.playSpeech(clip, rate, vol, cb);
  }

  private playAudio(
    clip: Extract<Clip, { kind: "audio" }>,
    rate: number,
    vol: number,
    cb: { onStart?: () => void; onWord?: (i: number) => void },
  ): PlayHandle {
    const el = new Audio(clip.url);
    el.playbackRate = rate;
    (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    el.volume = vol;
    let raf = 0;
    let word = -1;
    let started = false;
    let finished = false;
    let resolveDone!: () => void;
    let rejectDone!: (e: Error) => void;
    const done = new Promise<void>((res, rej) => {
      resolveDone = res;
      rejectDone = rej;
    });
    const tick = () => {
      const t = el.currentTime;
      let i = word;
      while (i + 1 < clip.words.length && clip.words[i + 1].start <= t) i++;
      if (i !== word) {
        word = i;
        cb.onWord?.(i);
      }
      raf = requestAnimationFrame(tick);
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      this.seconds[clip.engine] = (this.seconds[clip.engine] ?? 0) + (el.currentTime || 0);
      URL.revokeObjectURL(clip.url);
      if (clip.words.length) cb.onWord?.(clip.words.length - 1);
      resolveDone();
    };
    el.onplaying = () => {
      if (!started) {
        started = true;
        cb.onStart?.();
        raf = requestAnimationFrame(tick);
      }
    };
    el.onended = finish;
    el.onerror = finish;
    el.play().catch((err: DOMException) => {
      if (err?.name === "NotAllowedError") {
        finished = true;
        rejectDone(new AutoplayBlocked());
      } else finish();
    });
    return {
      done,
      stop: (fadeMs = 150) => {
        if (finished) return;
        const from = el.volume;
        const steps = Math.max(1, Math.round(fadeMs / 15));
        let n = 0;
        const iv = setInterval(() => {
          n++;
          el.volume = Math.max(0, from * (1 - n / steps));
          if (n >= steps) {
            clearInterval(iv);
            el.pause();
            finish();
          }
        }, 15);
      },
      pause: () => el.pause(),
      resume: () => {
        el.volume = vol;
        void el.play().catch(() => {});
      },
      duck: (fadeMs = 150) => {
        if (finished) return;
        const from = el.volume;
        const steps = Math.max(1, Math.round(fadeMs / 15));
        let n = 0;
        const iv = setInterval(() => {
          n++;
          el.volume = Math.max(0, from * (1 - n / steps));
          if (n >= steps) {
            clearInterval(iv);
            el.pause();
          }
        }, 15);
      },
      setVolume: (v) => (el.volume = v),
      setRate: (r) => (el.playbackRate = r),
    };
  }

  private playSpeech(
    clip: Extract<Clip, { kind: "speech" }>,
    rate: number,
    vol: number,
    cb: { onStart?: () => void; onWord?: (i: number) => void },
  ): PlayHandle {
    let finished = false;
    let resolveDone!: () => void;
    const done = new Promise<void>((res) => (resolveDone = res));
    if (!("speechSynthesis" in window)) {
      cb.onStart?.();
      resolveDone();
      return { done, stop() {}, pause() {}, resume() {}, duck() {}, setVolume() {}, setRate() {} };
    }
    const started = performance.now();
    // Character offset → word index, for boundary events.
    const offsets: number[] = [];
    let pos = 0;
    for (const w of clip.text.split(/\s+/).filter(Boolean)) {
      const at = clip.text.indexOf(w, pos);
      offsets.push(at);
      pos = at + w.length;
    }
    const u = new SpeechSynthesisUtterance(clip.text);
    u.lang = "en-US";
    u.rate = Math.min(2, rate);
    u.volume = vol;
    const voice = pickVoice();
    if (voice) u.voice = voice;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.seconds.speechSynthesis =
        (this.seconds.speechSynthesis ?? 0) + (performance.now() - started) / 1000;
      cb.onWord?.(offsets.length - 1);
      resolveDone();
    };
    u.onstart = () => {
      cb.onStart?.();
      cb.onWord?.(0);
    };
    u.onboundary = (e) => {
      if (e.name !== "word") return;
      let i = 0;
      while (i + 1 < offsets.length && offsets[i + 1] <= e.charIndex) i++;
      cb.onWord?.(i);
    };
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
    // Some browsers never fire onstart for queued utterances; don't stall the lesson.
    const guard = setTimeout(
      () => {
        if (!window.speechSynthesis.speaking && !finished) finish();
      },
      8000 + clip.text.length * 120,
    );
    void done.then(() => clearTimeout(guard));
    return {
      done,
      stop: () => {
        window.speechSynthesis.cancel();
        finish();
      },
      pause: () => window.speechSynthesis.pause(),
      resume: () => window.speechSynthesis.resume(),
      duck: () => window.speechSynthesis.pause(),
      setVolume: () => {},
      setRate: () => {},
    };
  }

  /** Reports on-device/provider listening time to the usage meter (spec 03: every call counts). */
  flushUsage() {
    const entries = Object.entries(this.seconds).filter(([, s]) => s > 0.2);
    this.seconds = {};
    for (const [engine, s] of entries) {
      if (engine === "provider") continue; // metered on the server
      void api("/api/usage/client", {
        body: {
          kind: "tts",
          engine,
          audioSeconds: Math.min(3600, s),
          activityId: this.activityId ?? undefined,
        },
      });
    }
  }
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "en-US" && /natural|neural|online/i.test(v.name)) ??
    voices.find((v) => v.lang === "en-US" && v.localService) ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null
  );
}

function audioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 3);
    a.onerror = () => resolve(3);
    a.src = url;
  });
}
