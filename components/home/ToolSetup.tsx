"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { localToday } from "@/lib/client/study";
import { QUESTION_TYPE_LABEL, QUESTION_TYPES, type QuestionType, type ToolConfig } from "@/lib/shared/study";

export type SetupTool = "cheatsheet" | "flashcards" | "quiz" | "planner";
export const SETUP_TOOLS: SetupTool[] = ["cheatsheet", "flashcards", "quiz", "planner"];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function defaultConfig(tool: SetupTool): ToolConfig {
  switch (tool) {
    case "cheatsheet":
      return { pages: 1, density: "normal", formulas: true, examples: true };
    case "flashcards":
      return { count: 20 };
    case "quiz":
      return { count: 10, types: ["mcq", "multi", "tf", "short"], difficulty: "mixed", timer: "off", timerMinutes: 10 };
    case "planner":
      return { exams: [{ name: "", date: "" }], hoursPerDay: [1, 2, 2, 2, 2, 2, 1], restDays: [], startDate: localToday() };
  }
}

/** One line for the tool chip ("10 questions · mixed · timed"). */
export function configSummary(tool: SetupTool, c: ToolConfig | null): string {
  if (!c) return "";
  switch (tool) {
    case "cheatsheet":
      return `${c.pages === 12 ? "10–15" : c.pages} page${c.pages === 1 ? "" : "s"} · ${c.density}`;
    case "flashcards":
      return `${c.count} cards`;
    case "quiz":
      return `${c.count} questions · ${c.difficulty}${c.timer !== "off" ? " · timed" : ""}`;
    case "planner": {
      const n = c.exams?.filter((e) => e.date).length ?? 0;
      return n ? `${n} exam${n === 1 ? "" : "s"}` : "";
    }
  }
}

/** Spec 10 §10 setup forms: cheatsheet, flashcards, quiz and planner options before sending. */
export default function ToolSetup({
  tool,
  initial,
  onDone,
  onCancel,
}: {
  tool: SetupTool;
  initial: ToolConfig | null;
  onDone: (c: ToolConfig) => void;
  onCancel: () => void;
}) {
  const [c, setC] = useState<ToolConfig>(initial ?? defaultConfig(tool));
  const set = (patch: Partial<ToolConfig>) => setC((x) => ({ ...x, ...patch }));
  const title = { cheatsheet: "Cheatsheet setup", flashcards: "Flashcards setup", quiz: "Quiz setup", planner: "Study plan setup" }[tool];

  const seg = <T extends string | number>(label: string, value: T | undefined, options: [T, string][], pick: (v: T) => void) => (
    <div className="setup__field">
      <span className="setup__label">{label}</span>
      <div className="ln-seg ln-seg--sm" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => pick(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
  const toggle = (label: string, value: boolean | undefined, pick: (v: boolean) => void) => (
    <div className="setup__field">
      <span className="setup__label">{label}</span>
      <button type="button" role="switch" aria-checked={Boolean(value)} aria-label={label} className="ln-toggle" onClick={() => pick(!value)} />
    </div>
  );

  const validExams = (c.exams ?? []).filter((e) => e.name.trim() && e.date);
  const plannerOk = tool !== "planner" || validExams.length > 0;

  const done = () => {
    if (tool === "planner") onDone({ ...c, exams: validExams });
    else if (tool === "quiz" && !c.types?.length) onDone({ ...c, types: ["mcq"] });
    else onDone(c);
  };

  return (
    <Modal open onClose={onCancel} title={title} width={560}>
      <div className="setup">
        {tool === "cheatsheet" && (
          <>
            {seg<number>(
              "Length",
              c.pages,
              [
                [1, "1 page"],
                [2, "2 pages"],
                [4, "4 pages"],
                [12, "10–15 (semester)"],
              ],
              (v) => set({ pages: v as ToolConfig["pages"] }),
            )}
            {seg(
              "Density",
              c.density,
              [
                ["compact", "Compact"],
                ["normal", "Normal"],
              ],
              (v) => set({ density: v }),
            )}
            {toggle("Include formulas", c.formulas, (v) => set({ formulas: v }))}
            {toggle("Include worked examples", c.examples, (v) => set({ examples: v }))}
          </>
        )}

        {(tool === "flashcards" || tool === "quiz") && (
          <label className="setup__field">
            <span className="setup__label">{tool === "quiz" ? "Questions" : "Cards"}</span>
            <span className="setup__range">
              <input
                type="range"
                min={tool === "quiz" ? 5 : 5}
                max={tool === "quiz" ? 50 : 60}
                step={5}
                value={c.count ?? 10}
                onChange={(e) => set({ count: Number(e.target.value) })}
              />
              <b>{c.count}</b>
            </span>
          </label>
        )}

        {tool === "quiz" && (
          <>
            <div className="setup__field setup__field--col">
              <span className="setup__label">Question types</span>
              <div className="setup__chips">
                {QUESTION_TYPES.map((t: QuestionType) => {
                  const on = c.types?.includes(t) ?? false;
                  return (
                    <button
                      key={t}
                      type="button"
                      className={`ln-chip${on ? " ln-chip--selected" : ""}`}
                      aria-pressed={on}
                      onClick={() => set({ types: on ? c.types!.filter((x) => x !== t) : [...(c.types ?? []), t] })}
                    >
                      {QUESTION_TYPE_LABEL[t]}
                    </button>
                  );
                })}
              </div>
            </div>
            {seg(
              "Difficulty",
              c.difficulty,
              [
                ["easy", "Easy"],
                ["medium", "Medium"],
                ["hard", "Hard"],
                ["mixed", "Mixed"],
              ],
              (v) => set({ difficulty: v }),
            )}
            <label className="setup__field setup__field--col">
              <span className="setup__label">Scope (optional)</span>
              <input
                className="ln-input"
                placeholder="e.g. pages 10–40, or just sorting algorithms"
                value={c.scope ?? ""}
                maxLength={300}
                onChange={(e) => set({ scope: e.target.value })}
              />
            </label>
            {seg(
              "Timer",
              c.timer,
              [
                ["off", "Off"],
                ["quiz", "Per quiz"],
                ["question", "Per question"],
              ],
              (v) => set({ timer: v, timerMinutes: v === "question" ? 1 : v === "quiz" ? 10 : c.timerMinutes }),
            )}
            {c.timer !== "off" && (
              <label className="setup__field">
                <span className="setup__label">Minutes {c.timer === "question" ? "per question" : "for the quiz"}</span>
                <input
                  className="ln-input setup__num"
                  type="number"
                  min={c.timer === "question" ? 0.5 : 1}
                  max={240}
                  step={c.timer === "question" ? 0.5 : 1}
                  value={c.timerMinutes ?? 10}
                  onChange={(e) => set({ timerMinutes: Math.max(0.5, Number(e.target.value) || 1) })}
                />
              </label>
            )}
          </>
        )}

        {tool === "planner" && (
          <>
            <div className="setup__field setup__field--col">
              <span className="setup__label">Exams and deadlines</span>
              {(c.exams ?? []).map((e, i) => (
                <div key={i} className="setup__exam">
                  <input
                    className="ln-input"
                    placeholder="e.g. Linear Algebra final"
                    value={e.name}
                    aria-label={`Exam ${i + 1} name`}
                    onChange={(ev) => set({ exams: c.exams!.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })}
                  />
                  <input
                    className="ln-input"
                    type="date"
                    value={e.date}
                    min={localToday()}
                    aria-label={`Exam ${i + 1} date`}
                    onChange={(ev) => set({ exams: c.exams!.map((x, j) => (j === i ? { ...x, date: ev.target.value } : x)) })}
                  />
                  {(c.exams?.length ?? 0) > 1 && (
                    <button
                      type="button"
                      className="ln-iconbtn ln-iconbtn--sm"
                      aria-label={`Remove exam ${i + 1}`}
                      onClick={() => set({ exams: c.exams!.filter((_, j) => j !== i) })}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {(c.exams?.length ?? 0) < 10 && (
                <button
                  type="button"
                  className="ln-btn ln-btn--ghost ln-btn--sm"
                  style={{ alignSelf: "flex-start" }}
                  onClick={() => set({ exams: [...(c.exams ?? []), { name: "", date: "" }] })}
                >
                  + Add an exam
                </button>
              )}
            </div>
            <div className="setup__field setup__field--col">
              <span className="setup__label">Hours per day · tap a day to make it a rest day</span>
              <div className="setup__week">
                {DAYS.map((d, i) => {
                  const rest = c.restDays?.includes(i) ?? false;
                  return (
                    <div key={d} className={`setup__day${rest ? " is-rest" : ""}`}>
                      <button
                        type="button"
                        className="setup__dayname"
                        aria-pressed={rest}
                        title={rest ? "Rest day" : "Study day"}
                        onClick={() => set({ restDays: rest ? c.restDays!.filter((x) => x !== i) : [...(c.restDays ?? []), i] })}
                      >
                        {d}
                      </button>
                      <input
                        className="ln-input setup__num"
                        type="number"
                        min={0}
                        max={16}
                        step={0.5}
                        disabled={rest}
                        aria-label={`Hours on ${d}`}
                        value={rest ? 0 : (c.hoursPerDay?.[i] ?? 2)}
                        onChange={(e) =>
                          set({ hoursPerDay: (c.hoursPerDay ?? [2, 2, 2, 2, 2, 2, 2]).map((h, j) => (j === i ? Math.min(16, Math.max(0, Number(e.target.value) || 0)) : h)) })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <label className="setup__field">
              <span className="setup__label">Start date</span>
              <input className="ln-input setup__date" type="date" value={c.startDate ?? localToday()} onChange={(e) => set({ startDate: e.target.value })} />
            </label>
            <label className="setup__field setup__field--col">
              <span className="setup__label">Topics (optional; attached files are used too)</span>
              <textarea
                className="ln-input"
                rows={2}
                style={{ height: "auto", padding: 10 }}
                maxLength={1000}
                placeholder="e.g. eigenvalues, SVD, least squares"
                value={c.topics ?? ""}
                onChange={(e) => set({ topics: e.target.value })}
              />
            </label>
          </>
        )}

        <div className="ln-modal__actions">
          <button type="button" className="ln-btn ln-btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="ln-btn ln-btn--primary" disabled={!plannerOk} onClick={done}>
            Use these settings
          </button>
        </div>
        {!plannerOk && <span className="ln-muted setup__hint">Add at least one exam with a name and date.</span>}
      </div>
    </Modal>
  );
}
