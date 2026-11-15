"use client";

import { api } from "@/lib/client/api";

export type ListenEngine = "whisper" | "webspeech" | "provider";
export type ListenState = "off" | "ready" | "hearing" | "transcribing";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canWebSpeech = () => Boolean(recognitionCtor());

// ---------- On-device Whisper (shared worker) ----------

let whisperWorker: Worker | null = null;
let whisperId = 0;
const whisperPending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
let whisperProgress: ((p: number) => void) | null = null;

function whisper(
  msg:
    | { type: "load"; model: string; device?: "webgpu" | "wasm" }
    | { type: "transcribe"; model: string; device?: "webgpu" | "wasm"; audio: Float32Array },
) {
  if (!whisperWorker) {
    whisperWorker = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
    whisperWorker.onmessage = (e: MessageEvent) => {
      const m = e.data as { id?: number; type: string; text?: string; error?: string; progress?: number };
      if (m.type === "progress") return whisperProgress?.(m.progress ?? 0);
      const p = m.id != null ? whisperPending.get(m.id) : undefined;
      if (!p) return;
      whisperPending.delete(m.id!);
      if (m.type === "error") p.reject(new Error(m.error));
      else p.resolve(m.text ?? "");
    };
  }
  return new Promise<string>((resolve, reject) => {
    const id = ++whisperId;
    whisperPending.set(id, { resolve, reject });
    const transfer = msg.type === "transcribe" ? [msg.audio.buffer as ArrayBuffer] : [];
    whisperWorker!.postMessage({ id, ...msg }, transfer);
  });
}

/** Downloads and loads a Whisper model ahead of time (Settings › Voice "Download voice models"). */
export function preloadWhisper(model: string, device: "webgpu" | "wasm", onProgress: (p: number) => void) {
  whisperProgress = onProgress;
  return whisper({ type: "load", model, device });
}

// ---------- Listener ----------

type Opts = {
  engine: ListenEngine;
  /** Whisper model id for on-device listening, e.g. "whisper-base.en". */
  model: string;
  /** Spec 15 ladder: where on-device Whisper runs (default WebAssembly). */
  device?: "webgpu" | "wasm";
  /** Speech recognition language for Web Speech, e.g. "ur-PK" (default "en-US"). */
  lang?: string;
  activityId?: string | null;
  onSpeechStart: () => void;
  onText: (text: string) => void;
  onState: (s: ListenState) => void;
  onError: (msg: string) => void;
  onLoadProgress?: (p: number) => void;
};

const FRAME = 2048;
const PREROLL_FRAMES = 8;
const START_FRAMES = 4; // ~170 ms above threshold
const END_MS = 800;
const MIN_MS = 350;
const MAX_MS = 30_000;

/**
 * Microphone input for sessions (spec 07): push-to-talk, or always listening with voice-activity
 * detection. Speech start fires immediately (so narration can fade out), then the utterance is
 * transcribed by on-device Whisper, the browser's Web Speech, or the user's STT provider.
 */
export class Listener {
  private opts: Opts;
  private mode: "ptt" | "vad" | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private recording: Float32Array[] | null = null;
  private preroll: Float32Array[] = [];
  private floor = 0.004;
  private above = 0;
  private silentSince = 0;
  private startedAt = 0;
  private rec: Recognition | null = null;
  /** Silero VAD (spec 15) while always-listening; null = the energy detector below. */
  private silero: { start(): void; destroy(): Promise<void> } | null = null;
  private recFinal = "";
  private recHeard = false;
  private destroyed = false;
  state: ListenState = "off";

  constructor(opts: Opts) {
    this.opts = opts;
    if (opts.engine === "whisper") {
      whisperProgress = (p) => opts.onLoadProgress?.(p);
      void whisper({ type: "load", model: opts.model, device: opts.device }).catch(() => {});
    }
  }

  /** Swap callbacks without reopening the microphone. */
  setCallbacks(cb: Partial<Pick<Opts, "onText" | "onSpeechStart">>) {
    Object.assign(this.opts, cb);
  }

  private set(s: ListenState) {
    this.state = s;
    this.opts.onState(s);
  }

  /** Always-listening mode with VAD. */
  async enableVad() {
    this.mode = "vad";
    if (this.opts.engine === "webspeech") return this.startRecognition(true);
    if (await this.startSilero()) return this.set("ready");
    if (await this.openMic()) this.set("ready");
  }

  /**
   * Silero VAD (spec 15, @ricky0123/vad-web): a small neural model that tells speech from noise
   * far better than a volume threshold. Its files are served from /vad. Falls back to the energy
   * detector when it can't load (old browser, blocked WebAssembly).
   */
  private async startSilero(): Promise<boolean> {
    if (this.silero) return true;
    try {
      const { MicVAD } = await import("@ricky0123/vad-web");
      const vad = await MicVAD.new({
        model: "v5",
        baseAssetPath: "/vad/",
        onnxWASMBasePath: "/vad/",
        getStream: () =>
          navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          }),
        onSpeechStart: () => {
          if (this.mode !== "vad") return;
          this.set("hearing");
          this.opts.onSpeechStart();
        },
        onVADMisfire: () => {
          if (this.mode === "vad") this.set("ready");
        },
        // 16 kHz mono, exactly what Whisper wants.
        onSpeechEnd: (audio: Float32Array) => {
          if (this.mode !== "vad") return;
          void this.transcribe(audio.slice(0, 16000 * (MAX_MS / 1000)), (audio.length / 16000) * 1000);
        },
      });
      if (this.mode !== "vad" || this.destroyed) {
        await vad.destroy();
        return false;
      }
      vad.start();
      this.silero = vad;
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        this.opts.onError("Microphone permission was denied. Allow it in your browser to talk to your tutor.");
        return true;
      }
      console.warn("[voice] Silero VAD unavailable, using the volume detector", err);
      return false;
    }
  }

  /** Push-to-talk: start capturing now. */
  async pressTalk() {
    this.mode = "ptt";
    this.opts.onSpeechStart();
    if (this.opts.engine === "webspeech") return this.startRecognition(false);
    if (!(await this.openMic())) return;
    this.recording = [];
    this.startedAt = performance.now();
    this.set("hearing");
  }

  /** Push-to-talk: stop and transcribe. */
  releaseTalk() {
    if (this.opts.engine === "webspeech") {
      this.rec?.stop();
      return;
    }
    if (this.recording) void this.finishUtterance();
  }

  /** Turns the microphone off entirely. */
  off() {
    this.mode = null;
    this.rec?.abort();
    this.rec = null;
    void this.silero?.destroy().catch(() => {});
    this.silero = null;
    this.recording = null;
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.set("off");
  }

  destroy() {
    this.destroyed = true;
    this.off();
  }

  // ---------- Web Speech ----------

  private startRecognition(continuous: boolean) {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      this.opts.onError(
        "This browser can't listen on its own. Pick a listening engine in Settings › Voice, or use Chrome or Edge.",
      );
      return this.set("off");
    }
    this.rec?.abort();
    const r = new Ctor();
    r.lang = this.opts.lang ?? "en-US";
    r.continuous = continuous;
    r.interimResults = true;
    this.recFinal = "";
    this.recHeard = false;
    const began = performance.now();
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          const t = res[0].transcript.trim();
          if (continuous && t) {
            this.opts.onText(t);
            this.recHeard = false;
            this.set("ready");
          } else this.recFinal += ` ${t}`;
        } else interim += res[0].transcript;
      }
      if (interim.trim() && !this.recHeard) {
        this.recHeard = true;
        if (continuous) this.opts.onSpeechStart();
        this.set("hearing");
      }
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed") {
        this.opts.onError(
          "Microphone permission was denied. Allow it in your browser to talk to your tutor.",
        );
        this.mode = null;
      }
    };
    r.onend = () => {
      void api("/api/usage/client", {
        body: {
          kind: "stt",
          engine: "webspeech",
          audioSeconds: Math.min(3600, (performance.now() - began) / 1000),
          activityId: this.opts.activityId ?? undefined,
        },
      });
      if (!continuous) {
        const t = this.recFinal.trim();
        if (t) this.opts.onText(t);
        this.rec = null;
        this.set(this.mode === "vad" ? "ready" : "off");
        return;
      }
      // Continuous recognition stops by itself after a while; keep it alive in VAD mode.
      if (this.mode === "vad" && !this.destroyed && this.rec === r) {
        try {
          r.start();
        } catch {
          this.set("off");
        }
      }
    };
    this.rec = r;
    try {
      r.start();
      this.set(continuous ? "ready" : "hearing");
    } catch {
      this.set("off");
    }
  }

  // ---------- Raw capture (Whisper / provider) ----------

  private async openMic(): Promise<boolean> {
    if (this.ctx) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.opts.onError("This browser can't record audio.");
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      this.opts.onError("Microphone permission was denied. Allow it in your browser to talk to your tutor.");
      return false;
    }
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(FRAME, 1, 1);
    this.node.onaudioprocess = (e) => this.onFrame(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(this.node);
    this.node.connect(this.ctx.destination);
    return true;
  }

  private onFrame(frame: Float32Array) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    const now = performance.now();

    if (this.recording) {
      this.recording.push(frame);
      const elapsed = now - this.startedAt;
      if (this.mode === "vad") {
        const threshold = Math.max(0.012, this.floor * 3.5) * 0.7;
        if (rms < threshold) {
          if (!this.silentSince) this.silentSince = now;
          if (now - this.silentSince > END_MS) void this.finishUtterance();
        } else this.silentSince = 0;
      }
      if (elapsed > MAX_MS) void this.finishUtterance();
      return;
    }
    if (this.mode !== "vad") return;
    // Track the background noise level while nobody is talking.
    this.preroll.push(frame);
    if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
    const threshold = Math.max(0.012, this.floor * 3.5);
    if (rms > threshold) {
      this.above++;
      if (this.above >= START_FRAMES) {
        this.above = 0;
        this.recording = [...this.preroll];
        this.preroll = [];
        this.startedAt = now - START_FRAMES * (FRAME / (this.ctx?.sampleRate ?? 48000)) * 1000;
        this.silentSince = 0;
        this.set("hearing");
        this.opts.onSpeechStart();
      }
    } else {
      this.above = 0;
      this.floor = this.floor * 0.95 + rms * 0.05;
    }
  }

  private async finishUtterance() {
    const frames = this.recording;
    this.recording = null;
    if (!frames) return;
    const rate = this.ctx?.sampleRate ?? 48000;
    const ms = (frames.length * FRAME * 1000) / rate;
    await this.transcribe(resample(concat(frames), rate, 16000), ms);
  }

  private async transcribe(audio: Float32Array, ms: number) {
    if (ms < MIN_MS) return this.set(this.mode === "vad" ? "ready" : "off");
    this.set("transcribing");
    try {
      const text =
        this.opts.engine === "whisper"
          ? await whisper({ type: "transcribe", model: this.opts.model, device: this.opts.device, audio })
          : await this.viaProvider(audio, ms / 1000);
      if (this.opts.engine === "whisper") {
        void api("/api/usage/client", {
          body: {
            kind: "stt",
            engine: this.opts.model,
            audioSeconds: ms / 1000,
            activityId: this.opts.activityId ?? undefined,
          },
        });
      }
      const clean = text.replace(/\[(?:BLANK_AUDIO|MUSIC|NOISE)\]|\((?:[^)]*)\)/gi, "").trim();
      if (clean && !this.destroyed) this.opts.onText(clean);
    } catch (err) {
      this.opts.onError(err instanceof Error ? err.message : "Couldn't make out what you said.");
    }
    if (this.mode === "ptt") {
      this.mode = null;
      this.off();
    } else if (!this.destroyed) this.set(this.mode === "vad" ? "ready" : "off");
  }

  private async viaProvider(audio: Float32Array, seconds: number): Promise<string> {
    const form = new FormData();
    form.append("audio", new Blob([encodeWav(audio, 16000)], { type: "audio/wav" }), "speech.wav");
    form.append("seconds", String(seconds));
    const res = await fetch("/api/stt", { method: "POST", body: form });
    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!res.ok) throw new Error(data.error ?? "Couldn't transcribe that.");
    return data.text ?? "";
  }
}

function concat(frames: Float32Array[]) {
  const out = new Float32Array(frames.reduce((a, f) => a + f.length, 0));
  let o = 0;
  for (const f of frames) {
    out.set(f, o);
    o += f.length;
  }
  return out;
}

function resample(input: Float32Array, from: number, to: number) {
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, input.length - 1);
    out[i] = input[i0] + (input[i1] - input[i0]) * (x - i0);
  }
  return out;
}

function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}
