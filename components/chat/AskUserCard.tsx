"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import type { AskUserPart } from "@/lib/shared/chat";

/** Clarifying-question card (spec 05 `ask_user`). Answering resumes the agent. */
export default function AskUserCard({
  ask,
  disabled,
  onSubmit,
}: {
  ask: AskUserPart;
  disabled?: boolean;
  onSubmit?: (a: { choices: string[]; other: string | null; skipped: boolean }) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [otherOn, setOtherOn] = useState(false);
  const answered = ask.answer;
  const locked = Boolean(answered) || disabled || !onSubmit;

  const toggle = (o: string) => {
    if (locked) return;
    setPicked((p) =>
      ask.multi ? (p.includes(o) ? p.filter((x) => x !== o) : [...p, o]) : p[0] === o ? [] : [o],
    );
    if (!ask.multi) setOtherOn(false);
  };
  const chosen = answered ? answered.choices : picked;
  const canSubmit = !locked && (picked.length > 0 || (otherOn && other.trim().length > 0));

  return (
    <div className="ln-clarify ask" role="group" aria-label="Lumi has a question">
      <div className="ask__pills">
        {ask.skill && <span className="ln-skillpill">{ask.skill}</span>}
        <span className="ln-badge ln-badge--neutral">{ask.multi ? "Multiple Choice" : "Single Choice"}</span>
        {!answered && onSubmit && (
          <button
            type="button"
            className="ln-badge ln-badge--neutral ask__skip"
            disabled={locked}
            onClick={() => onSubmit({ choices: [], other: null, skipped: true })}
          >
            Skip
          </button>
        )}
      </div>
      <div className="ln-clarify__q">{ask.question}</div>
      <div className="ask__options" role={ask.multi ? "group" : "radiogroup"}>
        {ask.options.map((o) => (
          <button
            key={o}
            type="button"
            role={ask.multi ? "checkbox" : "radio"}
            aria-checked={chosen.includes(o)}
            className="ln-option"
            onClick={() => toggle(o)}
            disabled={locked && !chosen.includes(o)}
          >
            {o}
            {chosen.includes(o) && <Icon name="check" size={16} />}
          </button>
        ))}
        {!answered ? (
          otherOn ? (
            <input
              className="ln-input"
              placeholder="Other…"
              value={other}
              autoFocus
              onChange={(e) => setOther(e.target.value)}
              disabled={locked}
              aria-label="Other answer"
            />
          ) : (
            <button
              type="button"
              className="ln-option ask__other"
              disabled={locked}
              onClick={() => {
                setOtherOn(true);
                if (!ask.multi) setPicked([]);
              }}
            >
              Other…
            </button>
          )
        ) : (
          answered.other && (
            <div className="ln-option" aria-checked="true">
              {answered.other}
            </div>
          )
        )}
      </div>
      {answered ? (
        <span className="ln-muted ask__done">{answered.skipped ? "Skipped" : "Answered"}</span>
      ) : (
        onSubmit && (
          <button
            type="button"
            className="ln-btn ln-btn--primary"
            style={{ alignSelf: "flex-start" }}
            disabled={!canSubmit}
            onClick={() =>
              onSubmit({
                choices: picked,
                other: otherOn && other.trim() ? other.trim() : null,
                skipped: false,
              })
            }
          >
            Submit answers
          </button>
        )
      )}
    </div>
  );
}
