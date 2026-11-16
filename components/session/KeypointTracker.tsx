"use client";

import { useState } from "react";
import type { KeypointStatus } from "@/lib/shared/teach";

/**
 * "Class Keypoints n/N" stepper on the right of the whiteboard (spec 09): the current keypoint is
 * bold and filled, done ones are checked, upcoming ones are grey. Clicking one asks before jumping.
 */
export default function KeypointTracker({
  keypoints,
  status,
  current,
  onJump,
}: {
  keypoints: { id: string; title: string }[];
  status: Record<string, KeypointStatus>;
  current: number;
  /** Omit for a read-only tracker (replays). */
  onJump?: (index: number) => void;
}) {
  const [asking, setAsking] = useState<number | null>(null);
  const done = keypoints.filter((k) => status[k.id] === "done").length;

  return (
    <nav className="tb-kpt" aria-label="Class keypoints" data-tour="keypoints">
      <div className="ln-label tb-kpt__head">
        Class Keypoints {done}/{keypoints.length}
      </div>
      <ol className="tb-kpt__list">
        {keypoints.map((k, i) => {
          const s = status[k.id] === "done" ? "done" : i === current ? "current" : "todo";
          return (
            <li key={k.id} className={`tb-kpt__item tb-kpt__item--${s}`}>
              <button
                type="button"
                className="tb-kpt__btn"
                disabled={!onJump || i === current}
                aria-current={i === current ? "step" : undefined}
                onClick={() => setAsking(i)}
              >
                <span className="tb-kpt__node" aria-hidden="true">
                  {s === "done" ? (
                    <svg className="ln-icon" viewBox="0 0 24 24" width="10" height="10">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : null}
                </span>
                <span className="tb-kpt__title">{k.title}</span>
                <span className="tb-sr">{s === "done" ? "(done)" : s === "current" ? "(current)" : ""}</span>
              </button>
              {asking === i && onJump && (
                <div className="ln-menu tb-kpt__ask" role="dialog" aria-label={`Skip ahead to ${k.title}?`}>
                  <span>
                    {i < current ? "Go back to" : "Skip ahead to"} <b>{k.title}</b>?
                  </span>
                  <div className="tb-kpt__askbtns">
                    <button
                      type="button"
                      className="ln-btn ln-btn--ghost ln-btn--sm"
                      onClick={() => setAsking(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="ln-btn ln-btn--primary ln-btn--sm"
                      autoFocus
                      onClick={() => {
                        setAsking(null);
                        onJump(i);
                      }}
                    >
                      {i < current ? "Go back" : "Skip ahead"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
