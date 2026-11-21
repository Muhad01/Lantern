"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { createActivity } from "@/lib/client/activities";
import { download, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import type { Citation, GapReportContent, GapStatus } from "@/lib/shared/study";
import StudyHeader, { Cite, StudyState } from "./StudyHeader";

const STATUS_LABEL: Record<GapStatus, string> = { open: "", known: "Marked known", reviewed: "Reviewed", carded: "In flashcards" };

const cites = (cs: (Citation | null | undefined)[]) =>
  cs.filter((c): c is Citation => Boolean(c)).map((c, i) => (
    <span key={i} className="gap__cite">
      {c.fileName} <Cite {...c} />
    </span>
  ));

/**
 * `/gaps/[id]` (spec 10 §8): the blind-spot report. Missed topics (ranked), contradictions
 * side by side, and shaky spots, each with Review / Add to flashcards / Mark known.
 */
export default function GapReportView({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, setData } = useMaterial(id, "gap_report");
  const [busy, setBusy] = useState<string | null>(null);
  const [hideDone, setHideDone] = useState(false);
  if (!data) return <StudyState error={error} />;
  const g: GapReportContent = data.content;
  const statusOf = (itemId: string): GapStatus => g.status[itemId] ?? "open";

  const act = async (itemId: string, action: GapStatus) => {
    setBusy(`${itemId}:${action}`);
    const r = await api<{ deckId: string | null }>(`/api/materials/${id}/gaps`, { body: { itemId, action } });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    setData({ ...data, content: { ...g, status: { ...g.status, [itemId]: action } } });
    if (action === "carded" && r.data.deckId)
      toast("Added to your Blind spots deck.", "success");
  };
  const review = async (itemId: string, topic: string, cs: (Citation | null)[]) => {
    setBusy(`${itemId}:review`);
    const pages = cs.filter((c): c is Citation => Boolean(c)).map((c) => `${c.fileName} p.${c.page}`);
    const r = await createActivity({
      prompt: `Teach me "${topic}". It's a gap in my notes${pages.length ? `; the material is on ${pages.join(", ")}` : ""}.`,
      tool: "whiteboard",
      fileIds: data.summary.sourceFiles.map((f) => f.id),
    });
    if (!r.ok) {
      setBusy(null);
      return toast(r.error, "error");
    }
    await api(`/api/materials/${id}/gaps`, { body: { itemId, action: "reviewed" } });
    router.push(`/whiteboard/${r.data.activity.id}`);
  };

  const actions = (itemId: string, topic: string, cs: (Citation | null)[]) => {
    const st = statusOf(itemId);
    return (
      <div className="gap__acts">
        {st !== "open" ? (
          <>
            <span className="ln-badge ln-badge--success">{STATUS_LABEL[st]}</span>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void act(itemId, "open")}>
              Undo
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={Boolean(busy)} onClick={() => void review(itemId, topic, cs)}>
              {busy === `${itemId}:review` ? "Opening…" : "Review"}
            </button>
            <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={Boolean(busy)} onClick={() => void act(itemId, "carded")}>
              Add to flashcards
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={Boolean(busy)} onClick={() => void act(itemId, "known")}>
              Mark known
            </button>
          </>
        )}
      </div>
    );
  };
  const show = (itemId: string) => !hideDone || statusOf(itemId) === "open";
  const openCount = [...g.missed, ...g.contradictions, ...g.shaky].filter((x) => statusOf(x.id) === "open").length;

  const section = (title: string, hint: string, rows: ReactNode[]) =>
    rows.length > 0 && (
      <section className="gap__sec">
        <h2 className="h-sec">{title}</h2>
        <p className="ln-muted gap__hint">{hint}</p>
        <div className="gap__rows">{rows}</div>
      </section>
    );

  return (
    <div className="page st-page gap">
      <StudyHeader summary={data.summary}>
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=md`)}>
          Export
        </button>
      </StudyHeader>
      <div className="gap__top">
        <div className="gap__files">
          {g.files.map((f) => (
            <span key={f.fileId} className="ln-chip ln-chip--muted">
              <b>{f.role}</b> · {f.name}
            </span>
          ))}
        </div>
        <label className="gap__filter">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide handled ({openCount} open)
        </label>
      </div>
      {openCount > 0 && (
        <p className="ln-muted" style={{ marginTop: 0 }}>
          Open items show up in <Link href="/feed">Weak spots</Link> in your Learning Feed until you review them, add them to
          flashcards or mark them known.
        </p>
      )}

      {section(
        "Missed topics",
        "In your slides or textbook, but missing or thin in your notes. Most important first.",
        g.missed.filter((m) => show(m.id)).map((m) => (
          <div key={m.id} className={`ln-gap gap__row${statusOf(m.id) !== "open" ? " is-handled" : ""}`}>
            <span className="gap__imp" title={`Importance ${m.importance} of 5`}>
              {"●".repeat(m.importance)}
              <span className="gap__imp-off">{"●".repeat(5 - m.importance)}</span>
            </span>
            <div>
              <b>{m.topic}</b>
              <p className="gap__text">{m.why}</p>
              <div className="gap__cites">{cites(m.citations)}</div>
            </div>
            {actions(m.id, m.topic, m.citations)}
          </div>
        )),
      )}

      {section(
        "Contradictions",
        "Places where your sources disagree.",
        g.contradictions.filter((x) => show(x.id)).map((x) => (
          <div key={x.id} className={`ln-gap gap__row gap__row--wide${statusOf(x.id) !== "open" ? " is-handled" : ""}`}>
            <span className="ln-badge ln-badge--danger">Conflict</span>
            <div>
              <b>{x.topic}</b>
              <div className="ln-gap__pair">
                <div>
                  “{x.a.text}”<div className="gap__cites">{cites([x.a.citation])}</div>
                </div>
                <div>
                  “{x.b.text}”<div className="gap__cites">{cites([x.b.citation])}</div>
                </div>
              </div>
              {x.note && <p className="gap__text">{x.note}</p>}
            </div>
            {actions(x.id, x.topic, [x.a.citation, x.b.citation])}
          </div>
        )),
      )}

      {section(
        "Shaky spots",
        "In your notes, but with an error or confusion.",
        g.shaky.filter((x) => show(x.id)).map((x) => (
          <div key={x.id} className={`ln-gap gap__row${statusOf(x.id) !== "open" ? " is-handled" : ""}`}>
            <span className="ln-badge ln-badge--accent">Check</span>
            <div>
              <b>{x.topic}</b>
              <p className="gap__text">{x.issue}</p>
              {x.correction && (
                <p className="gap__text">
                  <b>Correct: </b>
                  {x.correction}
                </p>
              )}
              <div className="gap__cites">{cites(x.citations)}</div>
            </div>
            {actions(x.id, x.topic, x.citations)}
          </div>
        )),
      )}
    </div>
  );
}
