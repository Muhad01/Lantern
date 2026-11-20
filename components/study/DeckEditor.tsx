"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { download, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import type { Flashcard } from "@/lib/shared/study";
import { parseCsv } from "@/lib/shared/csv";
import StudyHeader, { StudyState } from "./StudyHeader";

/** `/flashcards/[deckId]/edit` (spec 10 §10): the deck as an editable table. */
export default function DeckEditor({ id }: { id: string }) {
  const { data, error, reload } = useMaterial(id, "flashcards");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState({ front: "", back: "", tags: "" });
  const fileInput = useRef<HTMLInputElement>(null);

  if (!data) return <StudyState error={error} />;
  const cards = data.cards;

  const patch = async (card: Flashcard, body: Record<string, unknown>) => {
    const r = await api(`/api/materials/${id}/cards`, { method: "PATCH", body: { id: card.id, ...body } });
    if (!r.ok) toast(r.error, "error");
    await reload();
  };
  const add = async () => {
    if (!draft.front.trim() || !draft.back.trim()) return toast("A card needs a front and a back.", "error");
    setBusy("add");
    const r = await api(`/api/materials/${id}/cards`, {
      body: { cards: [{ front: draft.front, back: draft.back, tags: splitTags(draft.tags) }] },
    });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    setDraft({ front: "", back: "", tags: "" });
    await reload();
  };
  const bulkDelete = async () => {
    setBusy("delete");
    const r = await api<{ deleted: number }>(`/api/materials/${id}/cards`, { method: "DELETE", body: { ids: [...selected] } });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    toast(`Deleted ${r.data.deleted} card${r.data.deleted === 1 ? "" : "s"}.`);
    setSelected(new Set());
    await reload();
  };
  const generate = async () => {
    setBusy("generate");
    const r = await api<{ added: number }>(`/api/materials/${id}/cards/generate`, { body: { count: 10 } });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    toast(r.data.added ? `Added ${r.data.added} new cards.` : "No new cards this time. Try again.");
    await reload();
  };
  const importCsv = async (file: File) => {
    const rows = parseCsv(await file.text());
    const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
    const hasHeader = header.includes("front") || header.includes("back") || header.includes("question");
    const col = (names: string[], fallback: number) => {
      const i = header.findIndex((h) => names.includes(h));
      return hasHeader && i >= 0 ? i : fallback;
    };
    const fi = col(["front", "question", "term"], 0);
    const bi = col(["back", "answer", "definition"], 1);
    const ti = col(["tags", "tag"], 2);
    const parsed = (hasHeader ? rows.slice(1) : rows)
      .map((r) => ({ front: (r[fi] ?? "").trim().slice(0, 600), back: (r[bi] ?? "").trim().slice(0, 1200), tags: splitTags(r[ti] ?? "") }))
      .filter((c) => c.front && c.back);
    if (!parsed.length) return toast("No cards found. Use two columns: front, back (optional third: tags).", "error");
    setBusy("import");
    let added = 0;
    for (let i = 0; i < parsed.length; i += 500) {
      const r = await api<{ added: number }>(`/api/materials/${id}/cards`, { body: { cards: parsed.slice(i, i + 500) } });
      if (!r.ok) {
        toast(r.error, "error");
        break;
      }
      added += r.data.added;
    }
    setBusy(null);
    toast(`Imported ${added} card${added === 1 ? "" : "s"}.`);
    await reload();
  };

  const allOn = cards.length > 0 && selected.size === cards.length;
  return (
    <div className="page st-page deck">
      <StudyHeader summary={data.summary}>
        <Link className="ln-btn ln-btn--primary ln-btn--sm" href={`/flashcards/${id}`}>
          Study
        </Link>
      </StudyHeader>
      <div className="deck__bar">
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={busy === "generate"} onClick={() => void generate()}>
          {busy === "generate" ? "Generating…" : "✨ Generate 10 more"}
        </button>
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={busy === "import"} onClick={() => fileInput.current?.click()}>
          {busy === "import" ? "Importing…" : "Import CSV"}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importCsv(f);
            e.target.value = "";
          }}
        />
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=anki`)}>
          Export Anki
        </button>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=csv`)}>
          Export CSV
        </button>
        <span className="ln-spacer" />
        {selected.size > 0 && (
          <button type="button" className="ln-btn ln-btn--danger ln-btn--sm" disabled={busy === "delete"} onClick={() => void bulkDelete()}>
            Delete {selected.size}
          </button>
        )}
      </div>

      <div className="deck__tablewrap">
        <table className="tbl deck__table">
          <thead>
            <tr>
              <th style={{ width: 32 }}>
                <input
                  type="checkbox"
                  aria-label="Select all cards"
                  checked={allOn}
                  onChange={() => setSelected(allOn ? new Set() : new Set(cards.map((c) => c.id)))}
                />
              </th>
              <th>Front</th>
              <th>Back</th>
              <th style={{ width: 150 }}>Tags</th>
              <th style={{ width: 90 }}>Source page</th>
              <th style={{ width: 90 }}>Due</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => (
              <tr key={c.id} className={selected.has(c.id) ? "is-selected" : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select card: ${c.front}`}
                    checked={selected.has(c.id)}
                    onChange={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(c.id)) n.delete(c.id);
                        else n.add(c.id);
                        return n;
                      })
                    }
                  />
                </td>
                <td>
                  <CellInput value={c.front} label="Front" multiline onSave={(v) => v && patch(c, { front: v })} />
                </td>
                <td>
                  <CellInput value={c.back} label="Back" multiline onSave={(v) => v && patch(c, { back: v })} />
                </td>
                <td>
                  <CellInput value={c.tags.join(", ")} label="Tags" onSave={(v) => patch(c, { tags: splitTags(v) })} />
                </td>
                <td>
                  <CellInput
                    value={c.source ? String(c.source.page) : ""}
                    label="Source page"
                    title={c.source?.fileName}
                    onSave={(v) => {
                      const n = Number(v);
                      if (!v.trim()) return patch(c, { page: null });
                      if (Number.isInteger(n) && n > 0) return patch(c, { page: n });
                      toast("Enter a page number.", "error");
                    }}
                  />
                </td>
                <td className="ln-muted deck__due">{dueLabel(c.due)}</td>
              </tr>
            ))}
            <tr className="deck__new">
              <td />
              <td>
                <textarea className="ln-input deck__in" rows={2} placeholder="New card front" value={draft.front} onChange={(e) => setDraft({ ...draft, front: e.target.value })} />
              </td>
              <td>
                <textarea className="ln-input deck__in" rows={2} placeholder="Back" value={draft.back} onChange={(e) => setDraft({ ...draft, back: e.target.value })} />
              </td>
              <td>
                <input className="ln-input deck__in" placeholder="tags" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
              </td>
              <td colSpan={2}>
                <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy === "add"} onClick={() => void add()}>
                  Add row
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="ln-muted deck__foot">
        {cards.length} card{cards.length === 1 ? "" : "s"}. Edits save when you leave a cell. CSV import: columns front, back
        and optional tags. Anki: File › Import the exported file.
      </p>
    </div>
  );
}

const splitTags = (s: string) =>
  s
    .split(/[,;]+|\s{2,}/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6);

function dueLabel(iso: string) {
  const d = new Date(iso);
  const diff = d.getTime() - Date.now();
  if (diff <= 0) return "Now";
  const days = Math.round(diff / 86_400_000);
  return days < 1 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} d`;
}

function CellInput({
  value,
  label,
  onSave,
  multiline = false,
  title,
}: {
  value: string;
  label: string;
  onSave: (v: string) => unknown;
  multiline?: boolean;
  title?: string;
}) {
  const [v, setV] = useState(value);
  const [base, setBase] = useState(value);
  if (value !== base) {
    // The card changed on the server (reload): take the new value.
    setBase(value);
    setV(value);
  }
  const commit = () => {
    if (v.trim() !== value.trim()) void onSave(v.trim());
  };
  return multiline ? (
    <textarea className="ln-input deck__in" aria-label={label} rows={2} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <input className="ln-input deck__in" aria-label={label} title={title} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  );
}
