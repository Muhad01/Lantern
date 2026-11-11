"use client";

import { useEffect, useState } from "react";
import { Lumi } from "@/components/Brand";
import { Icon } from "@/components/icons";
import type { StepPart } from "@/lib/shared/chat";

const SLOW_MS = 45_000;

/** Visible agent steps (spec 05): spinner → ✓ / ✗, expandable detail, skill pills, elapsed time. */
export default function StepTimeline({
  steps,
  onRetry,
  hideDetail = false,
}: {
  steps: StepPart[];
  onRetry?: () => void;
  hideDetail?: boolean;
}) {
  const running = steps.some((s) => s.status === "running");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  if (!steps.length) return null;
  const slow = steps.find((s) => s.status === "running" && now - Date.parse(s.startedAt) > SLOW_MS);

  return (
    <div className="ln-steps steps" aria-live="polite">
      {steps.map((s) => (
        <Step key={s.id} step={s} now={now} onRetry={onRetry} hideDetail={hideDetail} />
      ))}
      {slow && (
        <div className="steps__slow" role="status">
          <Lumi width={28} />
          <span>
            Sorry, this is taking longer than usual. Hang tight — or pause and start a new conversation.
          </span>
        </div>
      )}
    </div>
  );
}

function Step({
  step: s,
  now,
  onRetry,
  hideDetail,
}: {
  step: StepPart;
  now: number;
  onRetry?: () => void;
  hideDetail: boolean;
}) {
  const [open, setOpen] = useState(false);
  const elapsed = Math.round(((s.endedAt ? Date.parse(s.endedAt) : now) - Date.parse(s.startedAt)) / 1000);
  const detail = hideDetail ? null : s.detail;
  const icon =
    s.status === "running" ? (
      <span className="ln-spin" aria-label="Running" />
    ) : s.status === "done" ? (
      <span className="ok" aria-label="Done">
        <Icon name="check" size={14} />
      </span>
    ) : s.status === "error" ? (
      <span className="steps__err" aria-label="Failed">
        <Icon name="close" size={14} />
      </span>
    ) : (
      <span className="steps__cancel" aria-label="Cancelled">
        –
      </span>
    );

  return (
    <div className="steps__item">
      <div className="ln-step">
        {icon}
        {detail ? (
          <button
            type="button"
            className="steps__toggle"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {s.label}
            <Icon name="chevronDown" size={12} />
          </button>
        ) : (
          <span>{s.label}</span>
        )}
        {s.status === "running" && elapsed >= 3 && <span className="steps__time">{elapsed}s</span>}
        {s.status === "cancelled" && <span className="steps__time">Cancelled</span>}
        {s.pills?.map((p, i) => (
          <span key={`${p}-${i}`} className="ln-skillpill">
            {p}
          </span>
        ))}
        {s.status === "error" && onRetry && (
          <button type="button" className="link-button ln-link steps__retry" onClick={onRetry}>
            Retry step
          </button>
        )}
      </div>
      {s.subline && s.status === "running" && <div className="ln-step__nest">{s.subline}</div>}
      {open && detail && <div className="ln-step__nest">{detail}</div>}
    </div>
  );
}
