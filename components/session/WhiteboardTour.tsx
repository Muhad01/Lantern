"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

type Step = { target: string; title: string; body: string };

// Spec 09 first-time whiteboard tour.
const STEPS: Step[] = [
  { target: '[data-tour="close"]', title: "Leave any time", body: "Close the lesson here. Your place is saved." },
  { target: '[data-tour="title"]', title: "Lesson title", body: "The bars move while your tutor is speaking." },
  { target: '[data-tour="zoom"]', title: "Zoom", body: "Make the board bigger or smaller." },
  {
    target: '[data-tour="pages"]',
    title: "Pages",
    body: "When the tutor starts a fresh board, flip back to earlier pages here.",
  },
  {
    target: '[data-tour="share"]',
    title: "Share and export",
    body: "Export your notes as JPG or PDF, download the transcript, and share a replay once the lesson ends.",
  },
  {
    target: '[data-tour="settings"]',
    title: "Settings",
    body: "Pick a voice, its speed, the board font and the dot grid.",
  },
  { target: '[data-tour="panel"]', title: "Chat history", body: "Show or hide everything that was said and drawn." },
  { target: '[data-tour="mic"]', title: "Just start talking", body: "The tutor stops and listens." },
  {
    target: '[data-tour="outline"]',
    title: "Lesson outline",
    body: "See every keypoint and jump to one.",
  },
  { target: '[data-tour="mute"]', title: "Mute", body: "Silence the voice and follow the captions instead." },
];

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 6;
const GAP = 12;
const POP_W = 300;

/**
 * The first-time whiteboard tour (spec 09): a welcome modal, spotlight steps over the controls,
 * then "You're all set". Finishing or skipping calls `onFinish` (which starts the lesson).
 */
export default function WhiteboardTour({
  open,
  onFinish,
  finishLabel = "Start the lesson",
}: {
  open: boolean;
  onFinish: () => void;
  finishLabel?: string;
}) {
  const [phase, setPhase] = useState<"welcome" | "steps" | "done">("welcome");
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const step = phase === "steps" ? steps[index] : undefined;

  const measure = useCallback(() => {
    const el = step ? document.querySelector(step.target) : null;
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  useLayoutEffect(() => {
    if (!open || !step) return;
    const id = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, step, measure]);

  useEffect(() => {
    if (open) popRef.current?.focus();
  }, [open, phase, index]);

  const finish = useCallback(() => {
    setPhase("welcome");
    setIndex(0);
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, finish]);

  if (!open) return null;

  const begin = () => {
    // Only controls that are on screen right now (e.g. pages appear with a second board).
    setSteps(STEPS.filter((s) => document.querySelector(s.target)));
    setIndex(0);
    setPhase("steps");
  };

  if (phase !== "steps" || !step) {
    const welcome = phase === "welcome";
    return (
      <div className="tour" role="presentation">
        <div className="tour__shield" style={{ background: "var(--scrim)" }} />
        <div
          ref={popRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="wbt-title"
          className="tour__pop tour__pop--modal wbt-modal"
        >
          <BoardIllustration done={!welcome} />
          <h2 id="wbt-title" className="tour__title">
            {welcome ? "Welcome to the whiteboard" : "You're all set"}
          </h2>
          <p className="tour__body" style={{ margin: 0 }}>
            {welcome
              ? "New here? Take a 30-second tour of the controls."
              : "Your tutor will talk, write and draw. Interrupt any time by talking or typing."}
          </p>
          <div className="tour__actions wbt-actions">
            {welcome ? (
              <>
                <button type="button" className="ln-btn ln-btn--ghost" onClick={finish}>
                  Skip, I&apos;ve got it
                </button>
                <button type="button" className="ln-btn ln-btn--primary" autoFocus onClick={begin}>
                  Show me around
                </button>
              </>
            ) : (
              <button type="button" className="ln-btn ln-btn--primary wbt-start" autoFocus onClick={finish}>
                {finishLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const last = index === steps.length - 1;
  const popStyle: CSSProperties = rect ? placePopover(rect) : {};
  return (
    <div className="tour" role="presentation">
      <div className="tour__shield" style={rect ? undefined : { background: "var(--scrim)" }} />
      {rect && (
        <div className="tour__spot" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }} />
      )}
      <button type="button" className="ln-chip tour__skip" onClick={finish}>
        Skip tour
      </button>
      <div
        ref={popRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wbt-step"
        className={`tour__pop${rect ? "" : " tour__pop--modal"}`}
        style={popStyle}
      >
        <span className="ln-label">
          {index + 1} of {steps.length}
        </span>
        <h2 id="wbt-step" className="tour__title">
          {step.title}
        </h2>
        <div className="tour__body">{step.body}</div>
        <div className="tour__actions">
          <button
            type="button"
            className="ln-btn ln-btn--ghost ln-btn--sm"
            onClick={() => setIndex((i) => i - 1)}
            disabled={index === 0}
          >
            Back
          </button>
          <button
            type="button"
            className="ln-btn ln-btn--primary ln-btn--sm"
            onClick={() => (last ? setPhase("done") : setIndex((i) => i + 1))}
          >
            {last ? "Finish" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

function placePopover(r: Rect): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.max(16, Math.min(x, vw - POP_W - 16));
  const below = r.top + r.height + GAP;
  if (below + 190 < vh) return { top: below, left: clampX(r.left + r.width / 2 - POP_W / 2), width: POP_W };
  return { bottom: vh - r.top + GAP, left: clampX(r.left + r.width / 2 - POP_W / 2), width: POP_W };
}

/** A small handwritten board for the welcome and final steps. */
function BoardIllustration({ done }: { done: boolean }) {
  return (
    <svg className="wbt-art" viewBox="0 0 320 150" role="img" aria-label="A whiteboard with handwriting">
      <rect x="6" y="6" width="308" height="138" rx="14" fill="var(--board)" stroke="var(--border)" strokeWidth="2" />
      {Array.from({ length: 7 }).map((_, r) =>
        Array.from({ length: 15 }).map((__, c) => (
          <circle key={`${r}-${c}`} cx={22 + c * 20} cy={20 + r * 19} r="1.1" fill="var(--border-strong)" opacity=".35" />
        )),
      )}
      <rect x="26" y="26" width="120" height="16" rx="4" fill="var(--hl-yellow)" />
      <text x="30" y="40" fontFamily="var(--font-hand)" fontSize="20" fontWeight="700" fill="var(--pen-green)">
        Today&apos;s lesson
      </text>
      <path d="M30 62h150M30 82h118M30 102h134" stroke="var(--pen-ink)" strokeWidth="2.4" strokeLinecap="round" opacity=".75" />
      <path
        d="M196 92c-4-22 72-28 80-8s-60 30-76 16"
        fill="none"
        stroke="var(--pen-red)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M206 58h52m-8-6 8 6-8 6" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
      {done ? (
        <path d="M262 112l10 10 20-24" fill="none" stroke="var(--success)" strokeWidth="4" strokeLinecap="round" />
      ) : (
        <circle cx="276" cy="116" r="10" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2" />
      )}
    </svg>
  );
}
