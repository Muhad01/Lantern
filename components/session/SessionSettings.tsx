"use client";

import Link from "next/link";
import { Modal } from "@/components/ui/overlay";
import { VOICE_PERSONAS, type VoicePersona } from "@/lib/shared/settings";
import type { CheckFrequency, MicMode, SessionSettings } from "@/lib/shared/teach";
import { I } from "./icons";

/**
 * Session settings (⚙, spec 08): voice persona with previews, speed, volume, annotation style,
 * auto-advance, quick-check frequency, captions, background dots and microphone mode.
 */
export default function SessionSettingsModal({
  open,
  onClose,
  kind,
  settings,
  persona,
  speed,
  speaking,
  previewing,
  onPersona,
  onPreview,
  onSpeed,
  onSpeedCommit,
  onChange,
  onMic,
  onReplayTour,
}: {
  open: boolean;
  onClose: () => void;
  kind: "pdf" | "whiteboard";
  settings: SessionSettings;
  persona: VoicePersona;
  speed: number;
  speaking: boolean;
  previewing: boolean;
  onPersona: (p: VoicePersona) => void;
  onPreview: (p: VoicePersona) => void;
  onSpeed: (v: number) => void;
  onSpeedCommit: (v: number) => void;
  onChange: (patch: Partial<SessionSettings>) => void;
  onMic: (m: MicMode) => void;
  /** Whiteboard: restart the first-time tour (spec 09). */
  onReplayTour?: () => void;
}) {
  const seg = <T extends string>(label: string, value: T, options: [T, string][], set: (v: T) => void) => (
    <div className="tb-field">
      <span>{label}</span>
      <div className="tb-seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
  const toggle = (label: string, value: boolean, set: (v: boolean) => void, hint?: string) => (
    <label className="tb-toggle">
      <span>
        {label}
        {hint && <span className="ln-muted tb-small tb-toggle__hint">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => set(e.target.checked)} />
    </label>
  );

  return (
    <Modal open={open} onClose={onClose} title="Session settings" width={560}>
      <div className="tb-settings">
        <div className="ln-label">Voice</div>
        <div className="tb-personas">
          {VOICE_PERSONAS.map((p) => (
            <div key={p.id} className="tb-persona">
              <button
                type="button"
                className="ln-option"
                aria-pressed={persona === p.id}
                onClick={() => onPersona(p.id)}
              >
                {p.label}
              </button>
              <button
                type="button"
                className="ln-iconbtn ln-iconbtn--sm"
                aria-label={`Preview ${p.label}`}
                disabled={speaking || previewing}
                onClick={() => onPreview(p.id)}
              >
                {I.play}
              </button>
            </div>
          ))}
        </div>
        {speaking && <p className="ln-muted tb-small">Voice samples are paused while your tutor speaks.</p>}
        <label className="tb-field">
          <span>Speed · {speed.toFixed(2)}×</span>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.25}
            value={speed}
            onChange={(e) => onSpeed(Number(e.target.value))}
            onPointerUp={(e) => onSpeedCommit(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => onSpeedCommit(Number((e.target as HTMLInputElement).value))}
          />
        </label>
        <label className="tb-field">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.volume}
            onChange={(e) => onChange({ volume: Number(e.target.value) })}
          />
        </label>

        <div className="ln-label">Lesson</div>
        {seg(
          kind === "pdf" ? "Annotation style" : "Board font",
          settings.annotationFont,
          [
            ["hand", "Handwriting"],
            ["standard", kind === "pdf" ? "Standard font" : "Standard (Inter)"],
          ],
          (v) => onChange({ annotationFont: v }),
        )}
        {seg<CheckFrequency>(
          "Quick checks",
          settings.checkFrequency,
          [
            ["off", "Off"],
            ["sometimes", "Sometimes"],
            ["every", kind === "pdf" ? "Every page" : "Often"],
          ],
          (v) => onChange({ checkFrequency: v }),
        )}
        {kind === "pdf" &&
          toggle(
            "Auto-advance pages",
            settings.autoAdvance,
            (v) => onChange({ autoAdvance: v }),
            "Move on by itself instead of asking first",
          )}
        {toggle("Show captions", settings.captions, (v) => onChange({ captions: v }))}
        {toggle("Background dots", settings.dots, (v) => onChange({ dots: v }))}

        <div className="ln-label">Microphone</div>
        {seg<MicMode>(
          "Mode",
          settings.micMode,
          [
            ["ptt", "Push to talk"],
            ["vad", "Always listening"],
          ],
          onMic,
        )}
        <Link className="ln-muted tb-small" href="/settings/voice">
          Voice and listening engines are in Settings › Voice
        </Link>
        {onReplayTour && (
          <>
            <div className="ln-label">Help</div>
            <button
              type="button"
              className="ln-btn ln-btn--secondary ln-btn--sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                onClose();
                onReplayTour();
              }}
            >
              Replay the tour
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
