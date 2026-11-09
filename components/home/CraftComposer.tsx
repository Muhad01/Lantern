"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import { useUploads } from "@/lib/client/uploads";
import { ACCEPT_ATTR, CRAFT_PLACEHOLDER } from "@/lib/shared/composer";
import FileChips from "./FileChips";
import { GOAL_LABEL, GOALS, LEVEL_LABEL, STYLE_LABEL, STYLES, type CourseStyle, type Goal } from "@/lib/shared/courses";

const LEVELS = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
] as const;
const VERSIONS = [
  { id: "self-study", label: "Self Study" },
  { id: "exam-prep", label: "Exam Prep" },
  { id: "semester", label: "Semester course" },
] as const;

/**
 * Craft Courses composer (spec 04/11): topic, level, version, hours per week, optional files, then
 * a clarifying card (level, goal, time, style) before the syllabus is generated.
 */
export default function CraftComposer() {
  const me = useMe();
  const router = useRouter();
  const uploads = useUploads();
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<(typeof LEVELS)[number]["id"]>("beginner");
  const [version, setVersion] = useState<(typeof VERSIONS)[number]["id"]>("self-study");
  const [hours, setHours] = useState(4);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [clarify, setClarify] = useState(false);
  const [goal, setGoal] = useState<Goal>(version === "exam-prep" ? "exam" : "curiosity");
  const [style, setStyle] = useState<CourseStyle>("whiteboard");
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const noKey = me ? !me.hasAiKey : false;

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [topic]);

  const canSend = topic.trim().length >= 2 && !uploads.uploading && !busy && !noKey;

  /** Send opens the clarifying card (spec 11 step 1); its button builds the syllabus. */
  function send(e?: FormEvent) {
    e?.preventDefault();
    if (!canSend) return;
    if (version === "exam-prep") setGoal("exam");
    setClarify(true);
  }

  async function build() {
    setBusy(true);
    const r = await api<{ id: string }>("/api/courses", {
      body: { topic: topic.trim(), level, version, hoursPerWeek: hours, goal, style, fileIds: uploads.readyIds },
    });
    if (!r.ok) {
      toast(r.error, "error");
      setBusy(false);
      return;
    }
    router.push(`/courses/${r.data.id}`);
  }

  const choice = <T extends string>(label: string, value: T, options: readonly T[], labels: Record<T, string>, set: (v: T) => void) => (
    <div className="craft-q">
      <span className="craft-q__label">{label}</span>
      <div className="craft-q__opts" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} className="ln-option craft-q__opt" onClick={() => set(o)}>
            {labels[o]}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <form
        className="ln-composer cmp"
        data-tour="composer"
        data-composer
        onSubmit={send}
        style={{ minHeight: 120 }}
      >
        {noKey && (
          <div className="ln-banner ln-banner--warn" role="status">
            <span style={{ flex: 1 }}>Connect an AI provider to start.</span>
            <Link className="ln-btn ln-btn--primary ln-btn--sm" href="/settings/providers">
              Add key
            </Link>
          </div>
        )}
        <FileChips items={uploads.items} onRemove={uploads.remove} />
        <label className="cmp-field">
          <span className="sr-only">Topic</span>
          <textarea
            ref={area}
            rows={2}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={CRAFT_PLACEHOLDER}
            disabled={noKey}
          />
        </label>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPT_ATTR}
          onChange={(e) => {
            if (e.target.files) uploads.add(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="ln-composer__bar cmp-bar" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="ln-iconbtn ln-iconbtn--sm"
            aria-label="Add files"
            onClick={() => fileInput.current?.click()}
          >
            <Icon name="plus" size={16} />
          </button>
          <label className="cmp-select">
            <span className="sr-only">Level</span>
            <select
              className="ln-chip ln-chip--muted"
              value={level}
              onChange={(e) => setLevel(e.target.value as typeof level)}
            >
              {LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  Level: {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="cmp-select">
            <span className="sr-only">Course type</span>
            <select
              className="ln-chip ln-chip--muted"
              value={version}
              onChange={(e) => setVersion(e.target.value as typeof version)}
            >
              {VERSIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <span className="cmp-hours">
            Hours per week
            <span className="ln-stepper" style={{ height: 32 }}>
              <button
                type="button"
                aria-label="Fewer hours"
                onClick={() => setHours((h) => Math.max(1, h - 1))}
              >
                −
              </button>
              <span aria-live="polite">{hours} h</span>
              <button
                type="button"
                aria-label="More hours"
                onClick={() => setHours((h) => Math.min(40, h + 1))}
              >
                +
              </button>
            </span>
          </span>
          <span className="ln-spacer" />
          <button type="submit" className="ln-send" aria-label="Build course" disabled={!canSend}>
            {busy ? <span className="ln-spin" aria-hidden="true" /> : <Icon name="arrowRight" size={18} />}
          </button>
        </div>
      </form>
      <div className="cmp-links">
        <Link href="/settings/integrations" className="ln-link">
          Import directly from your school&apos;s LMS
        </Link>
        <button type="button" className="link-button ln-link" onClick={() => setHelp(true)}>
          What topics can I use for generating courses?
        </button>
      </div>
      <Modal open={clarify} onClose={() => !busy && setClarify(false)} title="A few quick questions" width={560}>
        <div className="craft-clarify">
          <p className="ln-muted" style={{ margin: 0 }}>
            So the syllabus for <b>{topic.trim()}</b> fits you.
          </p>
          {choice("Your level", level, LEVELS.map((l) => l.id), LEVEL_LABEL, setLevel)}
          {choice("Your goal", goal, GOALS, GOAL_LABEL, setGoal)}
          <div className="craft-q">
            <span className="craft-q__label">Time available</span>
            <span className="ln-stepper" style={{ height: 34, alignSelf: "flex-start" }}>
              <button type="button" aria-label="Fewer hours" onClick={() => setHours((h) => Math.max(1, h - 1))}>
                −
              </button>
              <span aria-live="polite">{hours} h / week</span>
              <button type="button" aria-label="More hours" onClick={() => setHours((h) => Math.min(40, h + 1))}>
                +
              </button>
            </span>
          </div>
          {choice("How you like to learn", style, STYLES, STYLE_LABEL, setStyle)}
          <div className="ln-modal__actions">
            <button type="button" className="ln-btn ln-btn--ghost" disabled={busy} onClick={() => setClarify(false)}>
              Back
            </button>
            <button type="button" className="ln-btn ln-btn--primary" disabled={busy} onClick={() => void build()}>
              {busy ? "Starting…" : "Build my syllabus"}
            </button>
          </div>
        </div>
      </Modal>
      <Modal open={help} onClose={() => setHelp(false)} title="Good course topics">
        <div className="auth-form">
          <p style={{ margin: 0 }}>Anything you could study over a few weeks works well. A few patterns:</p>
          <ul className="set-list">
            <li>
              <b>A subject at a level:</b> “Linear algebra for machine learning”, “Intro to organic chemistry”
            </li>
            <li>
              <b>An exam:</b> “AP Calculus BC”, “Statistics final for psychology majors”
            </li>
            <li>
              <b>A skill:</b> “Reading academic papers faster”, “SQL for data analysis”
            </li>
            <li>
              <b>Your own material:</b> attach your syllabus or lecture slides and name the course
            </li>
          </ul>
          <p className="ln-muted" style={{ margin: 0 }}>
            Very broad topics (“science”) or single facts (“what is a mitochondrion”) work better as a normal
            question in Instant Assistance.
          </p>
        </div>
      </Modal>
    </>
  );
}
