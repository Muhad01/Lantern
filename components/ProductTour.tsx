"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { updateMe, useMe } from "@/lib/client/me";

type Step = {
  /** CSS selector of the element to spotlight; omitted for the centered modal step. */
  target?: string;
  title: string;
  body: ReactNode;
};

const PREVIEWS = [
  {
    title: "Explanations",
    body: "Step-by-step answers that check you understood.",
    icon: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" />,
  },
  {
    title: "Study plan",
    body: "A week-by-week plan built around your deadlines.",
    icon: (
      <>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M8 2v4M16 2v4M3 10h18" />
      </>
    ),
  },
  {
    title: "Cheatsheet",
    body: "One page with the formulas and ideas that matter.",
    icon: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
  },
  {
    title: "Flashcards",
    body: "Cards from your files, reviewed on a spaced schedule.",
    icon: (
      <>
        <rect x="3" y="5" width="14" height="14" rx="2" />
        <path d="M7 3h12a2 2 0 0 1 2 2v12" />
      </>
    ),
  },
];

// Spec 01 §4 tour steps.
const STEPS: Step[] = [
  {
    target: '[data-tour="mode"]',
    title: "Two ways to learn",
    body: "Craft Courses builds a full course. Just need quick help? Instant Assistance is for that.",
  },
  { target: '[data-tour="composer"]', title: "Start here", body: "Ask anything or drop your lecture files." },
  {
    target: '[data-tour="tools"]',
    title: "Tools",
    body: "You can start a standalone whiteboard session here.",
  },
  {
    title: "Instant Assistance can do more",
    body: (
      <div className="tour-grid">
        {PREVIEWS.map((p) => (
          <div key={p.title} className="tour-grid__item">
            <span className="ln-tile" style={{ width: 36, height: 36 }}>
              <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                {p.icon}
              </svg>
            </span>
            <b>{p.title}</b>
            <span className="ln-muted">{p.body}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    target: "nav.ln-sidebar",
    title: "Everything else lives here",
    body: "Your Courses, the Learning Feed with what to review next, and your History.",
  },
];

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;
const GAP = 14;
const POP_W = 320;

/** Spotlight tour on Home. Runs once after onboarding; "Replay tour" in the profile menu restarts it. */
export default function ProductTour() {
  const me = useMe();
  const [replay, setReplay] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const active = Boolean(me && me.onboardingCompleted && (!me.tourCompleted || replay) && !dismissed);
  const step = STEPS[index];

  useEffect(() => {
    const onReplay = () => {
      setIndex(0);
      setDismissed(false);
      setReplay(true);
    };
    window.addEventListener("lantern:replay-tour", onReplay);
    return () => window.removeEventListener("lantern:replay-tour", onReplay);
  }, []);

  const measure = useCallback(() => {
    if (!step?.target) return setRect(null);
    const el = document.querySelector(step.target);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  useLayoutEffect(() => {
    if (!active) return;
    const el = step?.target ? document.querySelector(step.target) : null;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    const id = requestAnimationFrame(measure); // measure once layout has settled
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active, step, measure]);

  useEffect(() => {
    if (active) popRef.current?.focus();
  }, [active, index]);

  const finish = useCallback(async () => {
    setDismissed(true);
    setReplay(false);
    setIndex(0);
    await updateMe({ tourCompleted: true });
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void finish();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, finish]);

  if (!active || !step) return null;

  const last = index === STEPS.length - 1;
  const isModal = !step.target || !rect;
  const popStyle: CSSProperties = isModal ? {} : placePopover(rect!);

  return (
    <div className="tour" role="presentation">
      {/* Click shield: the page underneath stays put while the tour runs. */}
      <div className="tour__shield" style={isModal ? { background: "var(--scrim)" } : undefined} />
      {!isModal && (
        <div
          className="tour__spot"
          style={{ top: rect!.top, left: rect!.left, width: rect!.width, height: rect!.height }}
        />
      )}

      <button type="button" className="ln-chip tour__skip" onClick={finish}>
        Skip tour
      </button>

      <div
        ref={popRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className={`tour__pop ${isModal ? "tour__pop--modal" : ""}`}
        style={popStyle}
      >
        <span className="ln-label">
          {index + 1} of {STEPS.length}
        </span>
        <h2 id="tour-title" className="tour__title">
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
            onClick={() => (last ? finish() : setIndex((i) => i + 1))}
          >
            {last ? "Done" : "Next"}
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
  // Tall, narrow targets (the sidebar): put the popover to the right.
  if (r.height > vh * 0.5 && r.left + r.width + GAP + POP_W < vw) {
    return { top: Math.max(16, Math.min(r.top + 80, vh - 260)), left: r.left + r.width + GAP, width: POP_W };
  }
  const below = r.top + r.height + GAP;
  if (below + 200 < vh) return { top: below, left: clampX(r.left + r.width / 2 - POP_W / 2), width: POP_W };
  return { bottom: vh - r.top + GAP, left: clampX(r.left + r.width / 2 - POP_W / 2), width: POP_W };
}
