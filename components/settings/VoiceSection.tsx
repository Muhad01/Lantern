"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { updateMe, useMe } from "@/lib/client/me";
import { refreshModels, useModels } from "@/lib/client/models";
import { toast } from "@/lib/client/toast";
import { providerInfo } from "@/lib/shared/providers";
import { VOICE_PERSONAS, type VoicePersona } from "@/lib/shared/settings";
import { configureKokoro, loadKokoro, Narrator, onKokoroState } from "@/lib/client/voice/tts";
import { preloadWhisper } from "@/lib/client/voice/listen";
import { kokoroRuntime, voiceTier, whisperRuntime } from "@/lib/client/voice/hardware";
import { Card, Row, SectionHead, Toggle } from "./ui";

const SAMPLE = "Think of the gulf of evaluation as the question you ask right after clicking: did that work?";

/** Settings › Voice (spec 03 §4, personas from spec 15 §3). */
export default function VoiceSection() {
  const me = useMe();
  const { loaded, slots, options } = useModels();
  const [speaking, setSpeaking] = useState(false);
  const [download, setDownload] = useState<{ state: "idle" | "busy" | "done" | "error"; pct: number }>({ state: "idle", pct: 0 });
  if (!me || !loaded) return <div className="ln-skel" style={{ height: 380 }} aria-busy="true" />;
  const voice = me.voice;

  const save = async (patch: Record<string, unknown>) => {
    const r = await updateMe(patch);
    if (!r.ok) toast(r.error, "error");
  };

  /** Pre-fetches Kokoro and Whisper for this device (spec 15 ladder), with one progress figure. */
  async function downloadModels() {
    const tier = await voiceTier();
    const k = kokoroRuntime(tier);
    const w = whisperRuntime(tier, me!.language) ?? { model: me!.language === "en" ? "whisper-tiny.en" : "whisper-tiny", device: "wasm" as const };
    setDownload({ state: "busy", pct: 0 });
    let kp = 0;
    let wp = 0;
    const show = () => setDownload({ state: "busy", pct: Math.round((kp + wp) / 2) });
    const stop = onKokoroState((s) => {
      kp = s.status === "ready" ? 100 : s.progress;
      show();
    });
    try {
      if (k) configureKokoro(k);
      await Promise.all([
        loadKokoro(),
        preloadWhisper(w.model, w.device, (p) => {
          wp = Math.max(wp, p);
          show();
        }),
      ]);
      setDownload({ state: "done", pct: 100 });
    } catch {
      setDownload({ state: "error", pct: 0 });
      toast("Couldn't download the voice models. Check your connection and try again.", "error");
    } finally {
      stop();
    }
  }

  async function setEngine(slot: "tts" | "stt", value: string) {
    const [provider, ...rest] = value.split("|");
    const r = await updateMe({ modelSlot: { slot, choice: { provider, model: rest.join("|") } } });
    if (!r.ok) return toast(r.error, "error");
    await refreshModels();
    toast("Saved");
  }

  /** Plays the sample through the chosen engine (Kokoro / browser / provider), like a lesson would. */
  async function preview() {
    const tts = slots.tts;
    const engine =
      tts?.provider === "browser"
        ? tts.model === "speechSynthesis"
          ? "speechSynthesis"
          : "kokoro"
        : tts
          ? "provider"
          : "kokoro";
    const n = new Narrator(engine);
    n.persona = voice.persona;
    n.speed = voice.speed;
    setSpeaking(true);
    if (engine === "kokoro" && n.effectiveEngine !== "kokoro")
      toast("The on-device voice is downloading; this preview uses the browser voice.", "info");
    try {
      await n.play(await n.prepare(SAMPLE)).done;
    } catch {
      toast("Couldn't play the preview. Check your sound settings.", "error");
    } finally {
      setSpeaking(false);
      // Every TTS call is metered, even free on-device ones (spec 03).
      n.flushUsage();
      window.dispatchEvent(new Event("lantern:usage"));
    }
  }

  const engineSelect = (slot: "tts" | "stt", label: string) => {
    const current = slots[slot];
    const value = current ? `${current.provider}|${current.model}` : "";
    return (
      <div className="set-engines" role="radiogroup" aria-label={label}>
        {(options[slot] ?? []).map((o) => {
          const v = `${o.provider}|${o.model}`;
          const free = o.provider === "local" || o.provider === "browser";
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={value === v}
              className="ln-option set-engine"
              onClick={() => setEngine(slot, v)}
            >
              <span>
                <b>{o.label}</b>
                {!free && <span className="ln-muted"> · {providerInfo(o.provider)?.name ?? o.provider}</span>}
              </span>
              <span className={`ln-badge ${free ? "ln-badge--success" : "ln-badge--neutral"}`}>
                {free ? o.badge : "Uses your key"}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <SectionHead title="Voice">How Lumi sounds and listens. Voice is English-only for now.</SectionHead>

      <Card>
        <Row label="Voice" hint="Six personas, mapped to free on-device Kokoro voices." stack>
          <div className="ln-voices" role="radiogroup" aria-label="Voice persona">
            {VOICE_PERSONAS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={voice.persona === p.id}
                className="ln-voice set-voice"
                onClick={() => save({ voice: { persona: p.id as VoicePersona } })}
              >
                <span className="ln-voice__name">{p.label}</span>
                <span className="ln-voice__desc ln-mono">{p.voice}</span>
              </button>
            ))}
          </div>
        </Row>
        <Row label="Speed" htmlFor="voice-speed" hint={`${voice.speed.toFixed(2)}×`}>
          <input
            id="voice-speed"
            type="range"
            className="set-range"
            min={0.5}
            max={3}
            step={0.05}
            defaultValue={voice.speed}
            onPointerUp={(e) => save({ voice: { speed: Number((e.target as HTMLInputElement).value) } })}
            onKeyUp={(e) => save({ voice: { speed: Number((e.target as HTMLInputElement).value) } })}
          />
        </Row>
        <Row
          label="Preview"
          hint="Plays with your browser's built-in voice until on-device Kokoro voices arrive with the teaching engine."
        >
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            onClick={preview}
            disabled={speaking}
          >
            <Icon name="sparkle" size={14} /> {speaking ? "Playing…" : "Play sample"}
          </button>
        </Row>
      </Card>

      <Card>
        <Row label="Text-to-speech engine" stack>
          {engineSelect("tts", "Text-to-speech engine")}
        </Row>
        <Row label="Speech-to-text engine" stack>
          {engineSelect("stt", "Speech-to-text engine")}
        </Row>
        <Row label="Auto-listen" hint="Start listening as soon as Lumi asks you something.">
          <Toggle
            label="Auto-listen"
            checked={voice.autoListen}
            onChange={(v) => save({ voice: { autoListen: v } })}
          />
        </Row>
        <Row
          label="On-device voice models"
          hint="Kokoro and Whisper (about 150 MB) download in the background the first time you start a voice session."
        >
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            disabled={download.state === "busy" || download.state === "done"}
            onClick={() => void downloadModels()}
          >
            {download.state === "busy"
              ? `Downloading… ${download.pct}%`
              : download.state === "done"
                ? "Downloaded ✓"
                : download.state === "error"
                  ? "Retry download"
                  : "Download voice models"}
          </button>
        </Row>
      </Card>

      {/* Spec 14: only offered while the video worker is running on this server. */}
      {me.videoWorker && (
        <Card>
          <Row
            label="Enable video generation (requires the video worker)"
            hint="Lumi can make short animated explainer videos, narrated in your voice persona. Each one takes a few minutes and uses your main model."
          >
            <Toggle label="Enable video generation" checked={me.videoEnabled} onChange={(v) => save({ videoEnabled: v })} />
          </Row>
        </Card>
      )}
    </>
  );
}
