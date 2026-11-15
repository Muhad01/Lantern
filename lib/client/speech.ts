"use client";

import { api } from "./api";

/** Splits text into sentences for spoken playback and captions. */
export function sentences(text: string): string[] {
  const plain = text
    .replace(/```[\s\S]*?```/g, " (code) ")
    .replace(/\$\$[\s\S]*?\$\$/g, " (equation) ")
    .replace(/\$[^$\n]+\$/g, " (formula) ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\[(\d+|[^\]]+ · p\.\d+)\]/g, "")
    .replace(/[#*_>`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return (
    plain
      .match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? []
  );
}

let current: { cancel: () => void } | null = null;

/**
 * Reads text aloud sentence by sentence (spec 05 "Listen"), reporting the current sentence so
 * the UI can caption it. Uses the browser's voice until the on-device Kokoro engine (spec 07).
 */
export function speak(
  text: string,
  opts: { rate?: number; onSentence?: (i: number, all: string[]) => void; onEnd?: () => void } = {},
) {
  current?.cancel();
  if (!("speechSynthesis" in window)) {
    opts.onEnd?.();
    return { cancel: () => {} };
  }
  const list = sentences(text);
  let i = 0;
  let cancelled = false;
  const started = performance.now();
  const finish = () => {
    if (current === handle) current = null;
    void api("/api/usage/client", {
      body: { kind: "tts", engine: "speechSynthesis", audioSeconds: (performance.now() - started) / 1000 },
    });
    opts.onEnd?.();
  };
  const next = () => {
    if (cancelled) return;
    if (i >= list.length) return finish();
    opts.onSentence?.(i, list);
    const u = new SpeechSynthesisUtterance(list[i]);
    u.lang = "en-US";
    u.rate = opts.rate ?? 1;
    u.onend = () => {
      i++;
      next();
    };
    u.onerror = () => {
      if (!cancelled) {
        cancelled = true;
        finish();
      }
    };
    window.speechSynthesis.speak(u);
  };
  const handle = {
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      window.speechSynthesis.cancel();
      finish();
    },
  };
  current = handle;
  window.speechSynthesis.cancel();
  next();
  return handle;
}

export function stopSpeaking() {
  current?.cancel();
}
