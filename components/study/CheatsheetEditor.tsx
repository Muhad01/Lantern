"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { api } from "@/lib/client/api";
import { download, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import type { CheatItem, CheatSection, CheatsheetContent, CheatsheetLayout, HighlightColor } from "@/lib/shared/study";
import { Inline, Tex } from "./Inline";
import Mermaid from "./Mermaid";
import StudyHeader, { Cite, StudyState } from "./StudyHeader";

const COLORS: HighlightColor[] = ["yellow", "green", "pink", "blue"];

/** Section order: the learner's drag order (topic), or by first cited file and page (source order). */
function ordered(content: CheatsheetContent, layout: CheatsheetLayout, fileOrder: string[]): CheatSection[] {
  if (layout.organize === "source") {
    const key = (s: CheatSection) => {
      const cs = s.items.flatMap((i) => i.citations);
      if (!cs.length) return [Infinity, Infinity];
      return cs
        .map((c) => [fileOrder.indexOf(c.fileId) < 0 ? 99 : fileOrder.indexOf(c.fileId), c.page])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
    };
    return [...content.sections].sort((a, b) => {
      const [fa, pa] = key(a);
      const [fb, pb] = key(b);
      return fa - fb || pa - pb;
    });
  }
  if (!layout.order.length) return content.sections;
  const pos = new Map(layout.order.map((id, i) => [id, i]));
  return [...content.sections].sort((a, b) => (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999));
}

/** Plain-text editing in place: Enter (without Shift) or blur commits. */
function Editable({
  value,
  onCommit,
  className,
  render,
  label,
}: {
  value: string;
  onCommit: (v: string) => void;
  className?: string;
  render?: (v: string) => React.ReactNode;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (editing && ref.current) {
      ref.current.textContent = value;
      ref.current.focus();
      const sel = window.getSelection();
      sel?.selectAllChildren(ref.current);
      sel?.collapseToEnd();
    }
  }, [editing, value]);
  const commit = () => {
    const v = (ref.current?.textContent ?? "").trim();
    setEditing(false);
    if (v !== value) onCommit(v);
  };
  if (editing)
    return (
      <span
        ref={ref}
        className={`cs-editing ${className ?? ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={label}
        onBlur={commit}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  return (
    <span className={`cs-editable ${className ?? ""}`} tabIndex={0} title="Click to edit" onClick={() => setEditing(true)} onKeyDown={(e) => e.key === "Enter" && setEditing(true)}>
      {render ? render(value) : value}
    </span>
  );
}

/**
 * `/cheatsheet/[id]` (spec 10 §1): print-ready, multi-column cheatsheet. Layout controls in the
 * top bar (columns, font size, highlights, organize, paper, citations), drag to reorder sections,
 * edit in place, and a side chat that revises it.
 */
export default function CheatsheetEditor({ id }: { id: string }) {
  const { data, error, reload } = useMaterial(id, "cheatsheet");
  const [content, setContent] = useState<CheatsheetContent | null>(null);
  const [layout, setLayout] = useState<CheatsheetLayout | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
  const [drag, setDrag] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!data) return;
    // A fresh load (or a revision from the chat) replaces local state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setContent(data.content);
    setLayout(data.layout);
  }, [data]);

  const fileOrder = useMemo(() => data?.summary.sourceFiles.map((f) => f.id) ?? [], [data]);
  if (!data || !content || !layout) return <StudyState error={error} />;

  const sections = ordered(content, layout, fileOrder);

  const saveContent = (next: CheatsheetContent) => {
    setContent(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const r = await api(`/api/materials/${id}`, { method: "PATCH", body: { content: next } });
      if (!r.ok) toast(r.error, "error");
    }, 500);
  };
  const setLayoutPart = (patch: Partial<CheatsheetLayout>) => {
    setLayout({ ...layout, ...patch });
    void api(`/api/materials/${id}`, { method: "PATCH", body: { layout: patch } }).then((r) => !r.ok && toast(r.error, "error"));
  };
  const editItem = (sid: string, iid: string, patch: Partial<CheatItem>) =>
    saveContent({
      ...content,
      sections: content.sections.map((s) =>
        s.id !== sid ? s : { ...s, items: s.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)).filter((i) => i.text || i.latex || i.rows || i.mermaid) },
      ),
    });
  const editSection = (sid: string, patch: Partial<CheatSection>) =>
    saveContent({ ...content, sections: content.sections.map((s) => (s.id === sid ? { ...s, ...patch } : s)) });
  const removeSection = (sid: string) => saveContent({ ...content, sections: content.sections.filter((s) => s.id !== sid) });

  const dropOn = (target: string) => {
    if (!drag || drag === target) return;
    const ids = sections.map((s) => s.id);
    const from = ids.indexOf(drag);
    ids.splice(from, 1);
    ids.splice(ids.indexOf(target), 0, drag);
    setLayoutPart({ order: ids, organize: "topic" });
    setDrag(null);
  };

  const sheetStyle = {
    "--cs-cols": layout.columns,
    "--cs-font": `${layout.fontPt}pt`,
  } as CSSProperties;

  return (
    <div className="st-page cs">
      {/* Paper size and margins for printing (A4 / Letter). */}
      <style>{`@page { size: ${layout.paper === "a4" ? "A4" : "letter"}; margin: 9mm; }`}</style>
      <StudyHeader summary={data.summary}>
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=md`)}>
          Markdown
        </button>
        <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={() => window.print()}>
          Print / PDF
        </button>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" aria-pressed={chatOpen} onClick={() => setChatOpen((o) => !o)}>
          {chatOpen ? "Hide chat" : "Ask Lumi to edit"}
        </button>
      </StudyHeader>

      <div className="cs-bar no-print" role="toolbar" aria-label="Layout">
        <label className="cs-ctl">
          Columns
          <span className="ln-seg ln-seg--sm" role="radiogroup" aria-label="Columns">
            {([1, 2, 3, 4] as const).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={layout.columns === n} onClick={() => setLayoutPart({ columns: n })}>
                {n}
              </button>
            ))}
          </span>
        </label>
        <label className="cs-ctl">
          Font
          <select className="ln-input cs-select" value={layout.fontPt} onChange={(e) => setLayoutPart({ fontPt: Number(e.target.value) })}>
            {[7, 7.5, 8, 9, 10, 11, 12].map((n) => (
              <option key={n} value={n}>
                {n} pt
              </option>
            ))}
          </select>
        </label>
        <span className="cs-ctl">
          Highlights
          <button
            type="button"
            role="switch"
            aria-checked={layout.highlights}
            aria-label="Highlights"
            className="ln-toggle"
            onClick={() => setLayoutPart({ highlights: !layout.highlights })}
          />
          {layout.highlights &&
            COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`cs-swatch cs-swatch--${c}`}
                aria-label={`${c} highlights`}
                aria-pressed={layout.highlightColor === c}
                onClick={() => setLayoutPart({ highlightColor: c })}
              />
            ))}
        </span>
        <label className="cs-ctl">
          Organize
          <span className="ln-seg ln-seg--sm" role="radiogroup" aria-label="Organize by">
            <button type="button" role="radio" aria-checked={layout.organize === "topic"} onClick={() => setLayoutPart({ organize: "topic" })}>
              By topic
            </button>
            <button type="button" role="radio" aria-checked={layout.organize === "source"} onClick={() => setLayoutPart({ organize: "source" })}>
              Source order
            </button>
          </span>
        </label>
        <label className="cs-ctl">
          Paper
          <span className="ln-seg ln-seg--sm" role="radiogroup" aria-label="Paper">
            <button type="button" role="radio" aria-checked={layout.paper === "a4"} onClick={() => setLayoutPart({ paper: "a4" })}>
              A4
            </button>
            <button type="button" role="radio" aria-checked={layout.paper === "letter"} onClick={() => setLayoutPart({ paper: "letter" })}>
              Letter
            </button>
          </span>
        </label>
        <span className="cs-ctl">
          Citations
          <button
            type="button"
            role="switch"
            aria-checked={layout.showCitations}
            aria-label="Show citations"
            className="ln-toggle"
            onClick={() => setLayoutPart({ showCitations: !layout.showCitations })}
          />
        </span>
      </div>

      <div className={`cs-split${chatOpen ? "" : " cs-split--solo"}`}>
        <div className="cs-paperwrap">
          <article
            className={`cs-sheet cs-sheet--${layout.paper} cs-hl--${layout.highlightColor}${layout.highlights ? "" : " cs-nohl"}${layout.showCitations ? "" : " cs-nocite"}`}
            style={sheetStyle}
            aria-label="Cheatsheet"
          >
            <h1 className="cs-title">{data.summary.title}</h1>
            <div className="cs-cols">
              {sections.map((s) => (
                <section
                  key={s.id}
                  className={`cs-sec${drag === s.id ? " is-dragging" : ""}`}
                  draggable={layout.organize === "topic"}
                  onDragStart={(e) => {
                    setDrag(s.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => drag && e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(s.id);
                  }}
                >
                  <h2 className="cs-sec__title">
                    {layout.organize === "topic" && (
                      <span className="cs-grip no-print" aria-hidden="true" title="Drag to reorder">
                        ⋮⋮
                      </span>
                    )}
                    <Editable value={s.title} label="Section title" onCommit={(v) => (v ? editSection(s.id, { title: v }) : removeSection(s.id))} />
                  </h2>
                  {s.items.map((it) => (
                    <ItemView key={it.id} item={it} onEdit={(patch) => editItem(s.id, it.id, patch)} />
                  ))}
                </section>
              ))}
              {content.mistakes.length > 0 && (
                <section className="cs-sec cs-sec--mistakes">
                  <h2 className="cs-sec__title">Common mistakes</h2>
                  <ul className="cs-list">
                    {content.mistakes.map((m, i) => (
                      <li key={i}>
                        <Editable
                          value={m}
                          label="Mistake"
                          render={(v) => <Inline text={v} />}
                          onCommit={(v) =>
                            saveContent({ ...content, mistakes: v ? content.mistakes.map((x, j) => (j === i ? v : x)) : content.mistakes.filter((_, j) => j !== i) })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </article>
          <p className="ln-muted cs-hint no-print">
            Click any text to edit it. Drag sections by ⋮⋮ to reorder. Print uses the paper size above; turn citations off
            for a cleaner print.
          </p>
        </div>
        {chatOpen && <ReviseChat id={id} onRevised={reload} />}
      </div>
    </div>
  );
}

function ItemView({ item, onEdit }: { item: CheatItem; onEdit: (patch: Partial<CheatItem>) => void }) {
  const cites = (
    <span className="cs-cites">
      {item.citations.map((c, i) => (
        <sup key={i}>
          <Cite {...c} />
        </sup>
      ))}
    </span>
  );
  switch (item.kind) {
    case "formula":
      return (
        <div className="cs-item cs-formula">
          <Editable value={item.latex ?? ""} label="Formula (LaTeX)" className="cs-tex" render={(v) => <Tex latex={v} />} onCommit={(v) => onEdit({ latex: v })} />
          {item.text && (
            <span className="cs-formula__note">
              <Editable value={item.text} label="Formula note" render={(v) => <Inline text={v} />} onCommit={(v) => onEdit({ text: v })} />
            </span>
          )}
          {cites}
        </div>
      );
    case "table": {
      const rows = item.rows ?? [];
      const setCell = (r: number, c: number, v: string) => onEdit({ rows: rows.map((row, i) => (i !== r ? row : row.map((x, j) => (j === c ? v : x)))) });
      return (
        <div className="cs-item">
          <table className="cs-table">
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => {
                    const Cell = r === 0 ? "th" : "td";
                    return (
                      <Cell key={c}>
                        <Editable value={cell} label="Table cell" render={(v) => <Inline text={v} />} onCommit={(v) => setCell(r, c, v)} />
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {cites}
        </div>
      );
    }
    case "diagram":
      return (
        <div className="cs-item cs-diagram">
          <Mermaid source={item.mermaid ?? ""} />
          {cites}
        </div>
      );
    default:
      return (
        <div className={`cs-item cs-bullet${item.kind === "example" ? " cs-example" : ""}`}>
          {item.kind === "example" && <span className="cs-tag">Example</span>}
          {item.term && (
            <>
              <Editable value={item.term} label="Keyword" className="cs-term" onCommit={(v) => onEdit({ term: v || undefined })} />{" "}
            </>
          )}
          <Editable value={item.text ?? ""} label="Text" render={(v) => <Inline text={v} />} onCommit={(v) => onEdit({ text: v })} />
          {cites}
        </div>
      );
  }
}

/** The right-hand chat: "make the probability section shorter". */
function ReviseChat({ id, onRevised }: { id: string; onRevised: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<{ who: "you" | "lumi"; text: string }[]>([
    { who: "lumi", text: "Tell me what to change: shorten a section, add formulas, more examples, merge topics…" },
  ]);
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setText("");
    setBusy(true);
    setLog((l) => [...l, { who: "you", text: t }]);
    const r = await api(`/api/materials/${id}/revise`, { body: { instruction: t } });
    setBusy(false);
    if (!r.ok) {
      setLog((l) => [...l, { who: "lumi", text: `That didn't work: ${r.error}` }]);
      return;
    }
    await onRevised();
    setLog((l) => [...l, { who: "lumi", text: "Done. The cheatsheet is updated." }]);
  };
  return (
    <aside className="panel cs-chat no-print" aria-label="Edit with Lumi">
      <div className="panel-head">
        <span>Edit with Lumi</span>
      </div>
      <div className="panel-body cs-chat__log" aria-live="polite">
        {log.map((m, i) =>
          m.who === "you" ? (
            <div key={i} className="bubble-user">
              {m.text}
            </div>
          ) : (
            <p key={i} className="cs-chat__lumi">
              {m.text}
            </p>
          ),
        )}
        {busy && (
          <div className="log">
            <span className="ln-spin" /> Rewriting the cheatsheet…
          </div>
        )}
      </div>
      <form
        className="panel-foot"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label style={{ flex: 1 }}>
          <span className="sr-only">Ask for a change</span>
          <input className="ln-input" placeholder="Make the probability section shorter" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} style={{ height: 36 }} />
        </label>
        <button type="submit" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
    </aside>
  );
}
