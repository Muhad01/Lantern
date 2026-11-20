"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";
import { useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import { RATINGS, type Flashcard, type RatingValue } from "@/lib/shared/study";
import { Inline } from "./Inline";
import { Cite, StudyState } from "./StudyHeader";

type Queued = { card: Flashcard; intervals: Record<RatingValue, string> | null };

/**
 * `/flashcards/[deckId]` study mode (spec 10 §2): flip with space, rate 1–4 (Again / Hard /
 * Good / Easy), scheduled with FSRS. Cards rated Again come back later in the same session.
 */
export default function FlashcardStudy({ id }: { id: string }) {
  const { data, error } = useMaterial(id, "flashcards");
  const [queue, setQueue] = useState<Queued[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cram, setCram] = useState(false);

  // The session's queue: cards due when the deck loaded, oldest first.
  useEffect(() => {
    if (!data || queue !== null) return;
    const now = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQueue(
      data.cards
        .filter((c) => new Date(c.due).getTime() <= now)
        .sort((a, b) => a.due.localeCompare(b.due))
        .map((card) => ({ card, intervals: data.intervals[card.id] ?? null })),
    );
  }, [data, queue]);

  const current = queue?.[0] ?? null;

  const rate = useCallback(
    async (rating: RatingValue) => {
      if (!current || busy) return;
      setBusy(true);
      const r = await api<{ card: Flashcard; intervals: Record<RatingValue, string> }>(`/api/materials/${id}/review`, {
        body: { cardId: current.card.id, rating },
      });
      setBusy(false);
      if (!r.ok) return toast(r.error, "error");
      setFlipped(false);
      setDone((n) => n + 1);
      // Learning steps (due within ~20 minutes) come back at the end of this session.
      const soon = new Date(r.data.card.due).getTime() - Date.now() < 20 * 60_000;
      setQueue((q) => {
        const rest = (q ?? []).slice(1);
        return soon ? [...rest, { card: r.data.card, intervals: r.data.intervals }] : rest;
      });
    },
    [current, busy, id],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        void rate(Number(e.key) as RatingValue);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipped, rate]);

  if (!data || !queue) return <StudyState error={error} />;

  const total = done + queue.length;
  const nextDue = data.cards.map((c) => c.due).sort()[0];
  const studyAll = () => {
    setCram(true);
    setDone(0);
    setQueue(data.cards.map((card) => ({ card, intervals: null })));
  };

  return (
    <div className="ln-root fc ln-dots">
      <header className="fc__top">
        <Link className="ln-iconbtn" href="/materials" aria-label="Close">
          <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </Link>
        <b className="fc__title">{data.summary.title}</b>
        <span className="fc__right">
          <span className="ln-muted">{total ? `${Math.min(done + 1, total)} / ${total}` : ""}</span>
          <Link className="ln-btn ln-btn--ghost ln-btn--sm" href={`/flashcards/${id}/edit`}>
            Edit deck
          </Link>
          <ThemeToggle variant="icon" />
        </span>
      </header>
      <div className="bar fc__bar" aria-hidden="true">
        <i style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
      </div>

      {!current ? (
        <div className="ln-empty fc__empty">
          <Lumi width={72} float />
          <h4>{done ? "Session complete" : data.cards.length ? "All caught up" : "This deck is empty"}</h4>
          <p>
            {done
              ? `You reviewed ${done} card${done === 1 ? "" : "s"}.`
              : data.cards.length
                ? `Nothing is due. Next card is due ${new Date(nextDue).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.`
                : "Add cards in the deck editor."}
          </p>
          <div className="ln-row" style={{ gap: 8, justifyContent: "center" }}>
            {data.cards.length > 0 && !cram && (
              <button type="button" className="ln-btn ln-btn--secondary" onClick={studyAll}>
                Study all cards anyway
              </button>
            )}
            <Link className="ln-btn ln-btn--primary" href="/feed">
              Back to the feed
            </Link>
          </div>
        </div>
      ) : (
        <main className="fc__main">
          <button
            type="button"
            className={`fc__card${flipped ? " is-flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "Show the question" : "Show the answer"}
          >
            <span className="fc__inner">
              <span className="fc__face fc__front">
                <span className="fc__label ln-label">Question</span>
                <span className="fc__text">
                  <Inline text={current.card.front} />
                </span>
              </span>
              <span className="fc__face fc__back">
                <span className="fc__label ln-label">Answer</span>
                <span className="fc__text">
                  <Inline text={current.card.back} />
                </span>
                {current.card.source && (
                  <span className="fc__src" onClick={(e) => e.stopPropagation()}>
                    {current.card.source.fileName} · <Cite {...current.card.source} />
                  </span>
                )}
              </span>
            </span>
          </button>
          <div className="fc__meta ln-muted">
            {current.card.tags.map((t) => (
              <span key={t} className="ln-badge ln-badge--neutral">
                {t}
              </span>
            ))}
            {current.card.state === 0 && <span className="ln-badge ln-badge--accent">New</span>}
          </div>
          {flipped ? (
            <div className="ln-rate fc__rate" role="group" aria-label="How well did you know it?">
              {RATINGS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  className={r.value === 1 ? "again" : r.value === 4 ? "easy" : undefined}
                  disabled={busy}
                  onClick={() => void rate(r.value)}
                >
                  {r.label}
                  <small>
                    {current.intervals?.[r.value] ?? ""} · {r.key}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="ln-btn ln-btn--primary fc__show" onClick={() => setFlipped(true)}>
              Show answer <span className="ln-muted fc__key">space</span>
            </button>
          )}
          <p className="ln-muted fc__keys">Space flips · 1 Again · 2 Hard · 3 Good · 4 Easy</p>
        </main>
      )}
    </div>
  );
}
