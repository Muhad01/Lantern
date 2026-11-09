"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { Icon, type IconName } from "@/components/icons";
import { useDismiss } from "@/components/ui/overlay";
import { createActivity } from "@/lib/client/activities";
import { useDictation } from "@/lib/client/dictation";
import { updateMe, useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import { useUploads } from "@/lib/client/uploads";
import {
  ACCEPT_ATTR,
  MAX_UPLOAD_MB,
  PLACEHOLDERS,
  TOOL_LABEL,
  TOOLS,
  type ToolId,
} from "@/lib/shared/composer";
import { EXPLANATION_MODES, type ExplanationMode } from "@/lib/shared/settings";
import FileChips from "./FileChips";
import ToolSetup, { configSummary, SETUP_TOOLS, type SetupTool } from "./ToolSetup";
import type { ToolConfig } from "@/lib/shared/study";
import { ProgressRing } from "@/components/ui/ProgressRing";
import KbPicker from "./KbPicker";
import CanvasPicker from "./CanvasPicker";
import { api } from "@/lib/client/api";
import type { Subject } from "@/lib/shared/me";

export type ComposerHandle = {
  /** Fills the textarea; a `{placeholder}` token is selected so typing replaces it. */
  applyTemplate: (template: string) => void;
  setTool: (tool: ToolId | null) => void;
  pickFiles: () => void;
  focus: () => void;
};

const TOOL_ICON: Record<ToolId, IconName> = {
  whiteboard: "whiteboard",
  cheatsheet: "pdf",
  planner: "history",
  flashcards: "materials",
  quiz: "check",
  blindspots: "feed",
};

/** Instant Assistance composer (spec 04). */
export type ComposerPayload = {
  text: string;
  fileIds: string[];
  tool: ToolId | null;
  mode: "fast" | "normal" | "deep";
  explanationMode: ExplanationMode;
  kbEnabled: boolean;
  kbSubjectId: string | null;
  /** Spec 10 tool setup form. */
  toolConfig: ToolConfig | null;
};

/**
 * The composer (spec 04). On Home it starts a conversation; docked in a conversation (spec 05)
 * it calls `onSend`, can be locked while a question card is open, and turns Send into Stop.
 */
export default function Composer({
  ref,
  onSend,
  placeholderText,
  lockedReason = null,
  streaming = false,
  onStop,
  dock = false,
}: {
  ref?: Ref<ComposerHandle>;
  onSend?: (p: ComposerPayload) => Promise<boolean>;
  placeholderText?: string;
  lockedReason?: string | null;
  streaming?: boolean;
  onStop?: () => void;
  dock?: boolean;
}) {
  const me = useMe();
  const router = useRouter();
  const uploads = useUploads();
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [tool, setToolState] = useState<ToolId | null>(null);
  const [toolConfig, setToolConfig] = useState<ToolConfig | null>(null);
  const [setup, setSetup] = useState<SetupTool | null>(null);
  const setTool = (t: ToolId | null) => {
    setToolState(t);
    setToolConfig(null);
  };
  /** Study tools open their setup form first (spec 10 §10). */
  const pickTool = (t: ToolId) => {
    if ((SETUP_TOOLS as string[]).includes(t)) setSetup(t as SetupTool);
    else setTool(t);
  };
  const [mode, setMode] = useState<"fast" | "normal" | "deep" | null>(null);
  const [explain, setExplain] = useState<ExplanationMode | null>(null);
  const [kb, setKb] = useState(false);
  const [kbSubject, setKbSubject] = useState<string | null>(null);
  const [kbPicker, setKbPicker] = useState(false);
  const [canvasPicker, setCanvasPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [placeholder, setPlaceholder] = useState(0);
  const [focused, setFocused] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dictBase = useRef("");

  const noKey = me ? !me.hasAiKey : false;
  const locked = noKey || Boolean(lockedReason);
  const effectiveMode = mode ?? me?.chatMode ?? "normal";
  const effectiveExplain = explain ?? me?.explanationMode ?? "intuitive";

  // Rotating placeholder every 4 s, paused while typing or focused (spec 04).
  useEffect(() => {
    if (text || focused) return;
    const t = setInterval(() => setPlaceholder((p) => (p + 1) % PLACEHOLDERS.length), 4000);
    return () => clearInterval(t);
  }, [text, focused]);

  // Auto-grow.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [text, interim]);

  useImperativeHandle(ref, () => ({
    applyTemplate(template) {
      setText(template);
      requestAnimationFrame(() => {
        const el = area.current;
        if (!el) return;
        el.focus();
        const m = /\{[a-z]+\}/i.exec(template);
        if (m) el.setSelectionRange(m.index, m.index + m[0].length);
        else el.setSelectionRange(template.length, template.length);
      });
    },
    setTool,
    pickFiles: () => fileInput.current?.click(),
    focus: () => area.current?.focus(),
  }));

  const dictation = useDictation(
    useCallback((finalText: string, partial: string) => {
      setText(`${dictBase.current}${dictBase.current && finalText ? " " : ""}${finalText}`.trimStart());
      setInterim(partial);
    }, []),
    useCallback((msg: string) => toast(msg, "error"), []),
  );

  function toggleDictation() {
    if (dictation.state === "listening") dictation.stop();
    else if (dictation.state === "idle") {
      dictBase.current = text;
      void dictation.start();
    }
  }

  const hasContent = text.trim().length > 0 || uploads.readyIds.length > 0;
  const canSend =
    hasContent &&
    !uploads.uploading &&
    !uploads.processing &&
    !uploads.tooMany &&
    !sending &&
    !locked &&
    !streaming &&
    dictation.state !== "transcribing";

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!canSend) return;
    if (dictation.state === "listening") dictation.stop();
    setSending(true);
    // Unresolved template tokens like {topic} shouldn't reach the agent.
    const prompt = text.replace(/\{(topic|concept)\}/gi, "this").trim();
    if (onSend) {
      const ok = await onSend({
        text: prompt,
        fileIds: uploads.readyIds,
        tool,
        mode: effectiveMode,
        explanationMode: effectiveExplain,
        kbEnabled: kb,
        kbSubjectId: kb ? kbSubject : null,
        toolConfig: tool && toolConfig ? toolConfig : null,
      });
      setSending(false);
      if (ok) {
        setText("");
        setTool(null);
        uploads.clear();
      }
      return;
    }
    const r = await createActivity({
      prompt,
      fileIds: uploads.readyIds,
      tool,
      mode: effectiveMode,
      explanationMode: effectiveExplain,
      kbEnabled: kb,
      kbSubjectId: kb ? kbSubject : null,
      toolConfig: tool && toolConfig ? toolConfig : null,
    });
    if (!r.ok) {
      toast(r.error, "error");
      setSending(false);
      return;
    }
    const a = r.data.activity;
    router.push(a.type === "whiteboard" ? `/whiteboard/${a.id}` : `/c/${a.id}`);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <form
      className="ln-composer cmp"
      data-tour={dock ? undefined : "composer"}
      data-composer
      data-dock={dock || undefined}
      onSubmit={send}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        uploads.add(e.dataTransfer.files);
      }}
    >
      {noKey && (
        <div className="ln-banner ln-banner--warn" role="status">
          <span style={{ flex: 1 }}>Connect an AI provider to start.</span>
          <Link className="ln-btn ln-btn--primary ln-btn--sm" href="/settings/providers">
            Add key
          </Link>
        </div>
      )}

      <FileChips items={uploads.items} onRemove={uploads.remove} onRetry={(k) => void uploads.retry(k)} />

      {tool && (
        <div className="cmp-chips">
          <span className="ln-chip ln-chip--accent cmp-toolchip">
            <Icon name={TOOL_ICON[tool]} size={16} /> {TOOL_LABEL[tool]}
            {(SETUP_TOOLS as string[]).includes(tool) && (
              <button
                type="button"
                className="cmp-toolcfg"
                title="Change the settings"
                onClick={() => setSetup(tool as SetupTool)}
              >
                {configSummary(tool as SetupTool, toolConfig) || "Settings"}
              </button>
            )}
            <button
              type="button"
              className="cmp-x"
              aria-label={`Remove ${TOOL_LABEL[tool]}`}
              onClick={() => setTool(null)}
            >
              <Icon name="close" size={14} />
            </button>
          </span>
        </div>
      )}

      <label className="cmp-field">
        <span className="sr-only">Message</span>
        <textarea
          ref={area}
          rows={2}
          value={interim ? `${text}${text ? " " : ""}${interim}` : text}
          onChange={(e) => {
            setText(e.target.value);
            setInterim("");
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={lockedReason ?? placeholderText ?? PLACEHOLDERS[placeholder]}
          disabled={locked}
          aria-describedby="cmp-status"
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

      <div className="ln-composer__bar cmp-bar">
        <AddMenu
          onFiles={() => fileInput.current?.click()}
          onKb={() => setKbPicker(true)}
          onCanvas={() => setCanvasPicker(true)}
        />
        <KbScope
          on={kb}
          subject={kbSubject}
          onChange={(on, subject) => {
            setKb(on);
            setKbSubject(subject);
          }}
        />
        <ToolsMenu value={tool} onPick={pickTool} />
        <button
          type="button"
          className={`ln-iconbtn ln-iconbtn--sm ${dictation.state === "listening" ? "cmp-recording" : ""}`}
          aria-label={dictation.state === "listening" ? "Stop dictation" : "Dictate"}
          aria-pressed={dictation.state === "listening"}
          title={`Dictate (${dictation.engine})`}
          onClick={toggleDictation}
          disabled={dictation.state === "transcribing" || locked}
        >
          {dictation.state === "listening" ? (
            <span className="ln-audiobars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2" />
            </svg>
          )}
        </button>

        <span id="cmp-status" className="cmp-status" aria-live="polite">
          {uploads.uploading && (
            <>
              <ProgressRing value={uploads.progress} /> Files uploading…
            </>
          )}
          {!uploads.uploading && uploads.processing && "Reading your files…"}
          {uploads.tooMany && "Up to 10 files per message"}
          {dictation.state === "listening" && "Listening…"}
          {dictation.state === "transcribing" && "Transcribing…"}
        </span>

        <span className="ln-spacer" />
        <ExplainPill value={effectiveExplain} onChange={setExplain} />
        <ModeMenu
          value={effectiveMode}
          onChange={(m) => {
            setMode(m);
            void updateMe({ chatMode: m });
          }}
        />
        {streaming && onStop ? (
          <button type="button" className="ln-send cmp-stop" aria-label="Stop" onClick={onStop}>
            <span className="cmp-stop__sq" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="ln-send" aria-label="Send" disabled={!canSend}>
            {sending ? <span className="ln-spin" aria-hidden="true" /> : <Icon name="arrowRight" size={18} />}
          </button>
        )}
      </div>

      {kbPicker && (
        <KbPicker
          onClose={() => setKbPicker(false)}
          onPick={(files) => {
            uploads.attachExisting(files);
            setKbPicker(false);
          }}
        />
      )}
      {canvasPicker && (
        <CanvasPicker
          onClose={() => setCanvasPicker(false)}
          onImported={(files) => {
            uploads.attachExisting(files);
            setCanvasPicker(false);
          }}
        />
      )}
      {setup && (
        <ToolSetup
          tool={setup}
          initial={tool === setup ? toolConfig : null}
          onCancel={() => setSetup(null)}
          onDone={(cfg) => {
            setToolState(setup);
            setToolConfig(cfg);
            setSetup(null);
          }}
        />
      )}
    </form>
  );
}

// ---------- Small parts ----------

function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  return { open, setOpen, close, root };
}

/** Knowledge-base toggle (spec 06): search all files, or only one subject. */
function KbScope({
  on,
  subject,
  onChange,
}: {
  on: boolean;
  subject: string | null;
  onChange: (on: boolean, subject: string | null) => void;
}) {
  const { open, setOpen, close, root } = usePopover();
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  useEffect(() => {
    if (!open || subjects) return;
    let alive = true;
    void api<{ subjects: Subject[] }>("/api/subjects").then(
      (r) => alive && setSubjects(r.ok ? r.data.subjects : []),
    );
    return () => {
      alive = false;
    };
  }, [open, subjects]);
  const label = !on
    ? "Search my files: off"
    : subject
      ? `Searching ${subjects?.find((s) => s.id === subject)?.name ?? "a subject"}`
      : "Searching all my files";
  return (
    <div ref={root} className="cmp-pop-root">
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm cmp-toggle"
        aria-label={label}
        aria-pressed={on}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="files" size={16} />
      </button>
      {open && (
        <div className="ln-menu cmp-pop" role="menu">
          <span className="ln-label" style={{ padding: "4px 10px" }}>
            Search my files
          </span>
          {[
            { id: "off", label: "Off", on: false, subject: null },
            { id: "all", label: "All files", on: true, subject: null },
            ...(subjects ?? []).map((s) => ({ id: s.id, label: s.name, on: true, subject: s.id })),
          ].map((o) => {
            const checked = o.on === on && (o.subject ?? null) === (on ? subject : null);
            return (
              <button
                key={o.id}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                className="ln-menu__item"
                onClick={() => {
                  onChange(o.on, o.subject);
                  close();
                }}
              >
                {o.label}
                {checked && (
                  <span style={{ marginLeft: "auto" }}>
                    <Icon name="check" size={14} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddMenu({
  onFiles,
  onKb,
  onCanvas,
}: {
  onFiles: () => void;
  onKb: () => void;
  onCanvas: () => void;
}) {
  const { open, setOpen, close, root } = usePopover();
  return (
    <div ref={root} className="cmp-pop-root">
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm"
        aria-label="Add"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="plus" size={16} />
      </button>
      {open && (
        <div className="ln-menu cmp-pop" role="menu">
          <button
            type="button"
            role="menuitem"
            className="ln-menu__item"
            onClick={() => (close(), onFiles())}
          >
            <Icon name="plus" size={16} /> Add files <small>Max {MAX_UPLOAD_MB} MB</small>
          </button>
          <button
            type="button"
            role="menuitem"
            className="ln-menu__item"
            onClick={() => (close(), onCanvas())}
          >
            <Icon name="courses" size={16} /> Add from Canvas
          </button>
          <button type="button" role="menuitem" className="ln-menu__item" onClick={() => (close(), onKb())}>
            <Icon name="files" size={16} /> Add from Knowledge Base
          </button>
        </div>
      )}
    </div>
  );
}

function ToolsMenu({ value, onPick }: { value: ToolId | null; onPick: (t: ToolId) => void }) {
  const { open, setOpen, close, root } = usePopover();
  const [hover, setHover] = useState<string | null>(null);
  const tip = TOOLS.find((t) => t.id === hover);
  return (
    <div ref={root} className="cmp-pop-root">
      <button
        type="button"
        className="ln-chip ln-chip--muted"
        data-tour="tools"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="sparkle" size={14} /> Tools <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="ln-menu cmp-pop cmp-tools" role="menu" onMouseLeave={() => setHover(null)}>
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitemradio"
              aria-checked={value === t.id}
              aria-describedby={hover === t.id ? "cmp-tool-tip" : undefined}
              className={`ln-menu__item ${hover === t.id ? "is-hover" : ""}`}
              onMouseEnter={() => setHover(t.id)}
              onFocus={() => setHover(t.id)}
              onClick={() => {
                onPick(t.id);
                close();
              }}
            >
              <Icon name={t.icon as IconName} size={16} /> {t.label}
              {value === t.id && (
                <span style={{ marginLeft: "auto" }}>
                  <Icon name="check" size={14} />
                </span>
              )}
            </button>
          ))}
          {tip && (
            <div id="cmp-tool-tip" role="tooltip" className="ln-tooltip cmp-tooltip">
              {tip.hint}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ModeMenu({
  value,
  onChange,
}: {
  value: "fast" | "normal" | "deep";
  onChange: (m: "fast" | "normal" | "deep") => void;
}) {
  const { open, setOpen, close, root } = usePopover();
  const options = [
    { id: "fast", label: "Fast", hint: "Quickest answers, lighter model" },
    { id: "normal", label: "Normal", hint: "Each task uses its own model" },
    { id: "deep", label: "Deep", hint: "Slower, more careful, more of your files" },
  ] as const;
  return (
    <div ref={root} className="cmp-pop-root">
      <button
        type="button"
        className="ln-chip ln-chip--muted"
        aria-label={`Model mode: ${value}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {options.find((o) => o.id === value)!.label} <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="ln-menu cmp-pop cmp-pop--up" role="menu">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemradio"
              aria-checked={value === o.id}
              className="ln-menu__item cmp-option"
              onClick={() => {
                onChange(o.id);
                close();
              }}
            >
              <span>
                <b>{o.label}</b>
                <small>{o.hint}</small>
              </span>
              {value === o.id && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ExplainPill({
  value,
  onChange,
}: {
  value: ExplanationMode;
  onChange: (m: ExplanationMode) => void;
}) {
  const { open, setOpen, close, root } = usePopover();
  const current = EXPLANATION_MODES.find((m) => m.id === value)!;
  return (
    <div ref={root} className="cmp-pop-root">
      <button
        type="button"
        className="ln-chip cmp-explain"
        aria-label={`Teaching style: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {current.label} <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="ln-menu cmp-pop cmp-pop--up" role="menu">
          <span className="ln-label" style={{ padding: "4px 10px" }}>
            Teaching style
          </span>
          {EXPLANATION_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="menuitemradio"
              aria-checked={value === m.id}
              className="ln-menu__item cmp-option"
              onClick={() => {
                onChange(m.id);
                close();
              }}
            >
              <span>
                <b>{m.label}</b>
                <small>{m.hint}</small>
              </span>
              {value === m.id && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
