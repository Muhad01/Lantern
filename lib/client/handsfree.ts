"use client";

import { useEffect, useRef, useState } from "react";
import { speak, stopSpeaking } from "./speech";
import { messageText, type ChatMessage } from "@/lib/shared/chat";

type Rec = {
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
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

const PAUSE_MS = 1400;

/**
 * Hands-free voice mode in chat (spec 05 🎧): each finished answer is read aloud, then the mic
 * opens for a spoken follow-up, which is sent after a short pause. Uses the browser's speech
 * engines until the on-device voice engine (spec 07).
 */
export function useHandsFree(
  enabled: boolean,
  messages: ChatMessage[],
  send: (text: string) => void,
  rate: number,
) {
  const [state, setState] = useState<"idle" | "speaking" | "listening">("idle");
  const [heard, setHeard] = useState("");
  const lastSpoken = useRef<string | null>(null);
  const rec = useRef<Rec | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  useEffect(() => {
    if (!enabled) {
      stopSpeaking();
      rec.current?.abort();
      rec.current = null;
      return;
    }
    // When turned on, don't read out answers that were already there.
    if (lastSpoken.current === null) {
      lastSpoken.current = [...messages].reverse().find((m) => m.role === "assistant")?.id ?? "";
    }
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.status !== "done" || last.id === lastSpoken.current)
      return;
    lastSpoken.current = last.id;
    const text = messageText(last);
    if (!text) return;

    const listen = () => {
      const Ctor =
        (window as unknown as { SpeechRecognition?: new () => Rec }).SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
      if (!Ctor) return setState("idle");
      const r = new Ctor();
      r.lang = "en-US";
      r.continuous = true;
      r.interimResults = true;
      let finalText = "";
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
          else interim += e.results[i][0].transcript;
        }
        setHeard(`${finalText} ${interim}`.trim());
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => r.stop(), PAUSE_MS);
      };
      r.onend = () => {
        rec.current = null;
        setState("idle");
        const said = finalText.trim();
        setHeard("");
        if (said) sendRef.current(said);
      };
      r.onerror = () => setState("idle");
      rec.current = r;
      setState("listening");
      r.start();
    };

    speak(text, { rate, onSentence: (i) => i === 0 && setState("speaking"), onEnd: listen });
  }, [enabled, messages, rate]);

  useEffect(
    () => () => {
      stopSpeaking();
      rec.current?.abort();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { state, heard, supported };
}
