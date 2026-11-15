/// <reference lib="webworker" />
/**
 * Kokoro TTS in a Web Worker (spec 07 / 15: the free, on-device default voice). The model
 * (~90 MB, q8) downloads once and is cached by the browser; synthesis never blocks the page.
 */
import { KokoroTTS } from "kokoro-js";

type Runtime = { device: "webgpu" | "wasm"; dtype: "fp32" | "q8" };
type In =
  | { id: number; type: "load"; runtime?: Runtime }
  | { id: number; type: "speak"; text: string; voice: string };

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
let loading: Promise<KokoroTTS> | null = null;

// Spec 15 ladder: fp32 on WebGPU, q8 on WebAssembly. Fixed by the first load.
function load(runtime: Runtime = { device: "wasm", dtype: "q8" }) {
  if (!loading) {
    loading = KokoroTTS.from_pretrained(MODEL, {
      dtype: runtime.dtype,
      device: runtime.device,
      progress_callback: (p: { status: string; progress?: number; file?: string }) => {
        if (p.status === "progress" && typeof p.progress === "number")
          self.postMessage({ type: "progress", progress: p.progress, file: p.file });
      },
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  try {
    const tts = await load(msg.type === "load" ? msg.runtime : undefined);
    if (msg.type === "load") {
      self.postMessage({ id: msg.id, type: "ready" });
      return;
    }
    const audio = await tts.generate(msg.text, { voice: msg.voice as "af_heart" });
    const wav = audio.toWav();
    self.postMessage(
      { id: msg.id, type: "audio", wav, duration: audio.audio.length / audio.sampling_rate },
      { transfer: [wav] },
    );
  } catch (err) {
    self.postMessage({ id: msg.id, type: "error", error: err instanceof Error ? err.message : String(err) });
  }
};
