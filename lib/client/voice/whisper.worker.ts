/// <reference lib="webworker" />
/**
 * Whisper speech-to-text in a Web Worker (spec 07: free, on-device default). Runs only on the
 * audio the voice-activity detector or push-to-talk captured, never continuously.
 */
import { pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

type Device = "webgpu" | "wasm";
type In =
  | { id: number; type: "load"; model: string; device?: Device }
  | { id: number; type: "transcribe"; model: string; device?: Device; audio: Float32Array };

let gpuFailed = false;
let current: { model: string; device: Device; pipe: Promise<AutomaticSpeechRecognitionPipeline> } | null = null;

// Spec 15 ladder: fp32 on WebGPU, q8 on WebAssembly; WebGPU failures fall back to WebAssembly.
function load(model: string, device: Device = "wasm") {
  if (!current || current.model !== model || current.device !== device) {
    const repo = model.includes("/") ? model : `Xenova/${model}`;
    const pipe = pipeline("automatic-speech-recognition", repo, {
      dtype: device === "webgpu" ? "fp32" : "q8",
      device,
      progress_callback: (p: { status: string; progress?: number }) => {
        if (p.status === "progress" && typeof p.progress === "number")
          self.postMessage({ type: "progress", progress: p.progress });
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
    current = { model, device, pipe };
    pipe.catch(() => {
      if (current?.pipe === pipe) current = null;
    });
  }
  return current.pipe;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  try {
    const device = gpuFailed ? "wasm" : msg.device;
    const asr = await load(msg.model, device).catch((err) => {
      if (device !== "webgpu") throw err;
      gpuFailed = true;
      return load(msg.model, "wasm");
    });
    if (msg.type === "load") {
      self.postMessage({ id: msg.id, type: "ready" });
      return;
    }
    const out = (await asr(msg.audio)) as { text: string } | { text: string }[];
    const text = Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text;
    self.postMessage({ id: msg.id, type: "text", text: text.trim() });
  } catch (err) {
    self.postMessage({ id: msg.id, type: "error", error: err instanceof Error ? err.message : String(err) });
  }
};
