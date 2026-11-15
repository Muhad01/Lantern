"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useModels } from "./models";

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

const SpeechRecognitionCtor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export type DictationState = "idle" | "listening" | "transcribing";

/**
 * Composer dictation through the STT slot (spec 04 / 03). Web Speech streams a live transcript;
 * a provider model (Groq/OpenAI Whisper, Mistral Voxtral) records, then transcribes on the server.
 * On-device Whisper arrives with the voice engine (spec 07); until then it falls back to Web Speech.
 */
export function useDictation(
  onText: (finalText: string, interim: string) => void,
  onError: (msg: string) => void,
) {
  const { slots } = useModels();
  const [state, setState] = useState<DictationState>("idle");
  const rec = useRef<Recognition | null>(null);
  const media = useRef<{ recorder: MediaRecorder; stream: MediaStream; started: number } | null>(null);
  const finalText = useRef("");
  const startedAt = useRef(0);

  const stt = slots.stt;
  const useProvider = Boolean(stt && stt.provider !== "browser" && stt.provider !== "local");

  const logBrowserUsage = () => {
    const seconds = (performance.now() - startedAt.current) / 1000;
    void api("/api/usage/client", { body: { kind: "stt", engine: "webspeech", audioSeconds: seconds } });
  };

  const stop = useCallback(() => {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    if (media.current) {
      media.current.recorder.stop();
    }
  }, []);

  const start = useCallback(async () => {
    finalText.current = "";
    startedAt.current = performance.now();

    if (useProvider) {
      if (!navigator.mediaDevices?.getUserMedia) return onError("This browser can't record audio.");
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return onError("Microphone permission was denied. Allow it in your browser to dictate.");
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const seconds = (performance.now() - (media.current?.started ?? performance.now())) / 1000;
        media.current = null;
        setState("transcribing");
        const type = recorder.mimeType || "audio/webm";
        const form = new FormData();
        form.append(
          "audio",
          new Blob(chunks, { type }),
          `dictation.${type.includes("mp4") ? "m4a" : "webm"}`,
        );
        form.append("seconds", String(seconds));
        try {
          const res = await fetch("/api/stt", { method: "POST", body: form });
          const data = await res.json();
          if (res.ok) onText(data.text, "");
          else onError(data.error ?? "Couldn't transcribe that.");
        } catch {
          onError("Couldn't reach Lantern to transcribe.");
        }
        setState("idle");
      };
      media.current = { recorder, stream, started: performance.now() };
      recorder.start();
      setState("listening");
      return;
    }

    const Ctor = SpeechRecognitionCtor();
    if (!Ctor) {
      return onError(
        "This browser can't dictate on its own yet. Pick a provider for listening in Settings › Voice, or use Chrome or Edge.",
      );
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText.current += res[0].transcript;
        else interim += res[0].transcript;
      }
      onText(finalText.current, interim);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed")
        onError("Microphone permission was denied. Allow it in your browser to dictate.");
      else if (e.error !== "aborted" && e.error !== "no-speech") onError("Dictation stopped unexpectedly.");
    };
    r.onend = () => {
      rec.current = null;
      setState("idle");
      onText(finalText.current, "");
      logBrowserUsage();
    };
    rec.current = r;
    r.start();
    setState("listening");
  }, [useProvider, onText, onError]);

  // Stop the microphone if the composer unmounts mid-dictation.
  useEffect(
    () => () => {
      rec.current?.abort();
      if (media.current?.recorder.state === "recording") media.current.recorder.stop();
    },
    [],
  );

  return { state, start, stop, engine: useProvider ? stt!.model : "Web Speech" };
}
