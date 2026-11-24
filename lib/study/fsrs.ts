import "server-only";
import { createEmptyCard, fsrs, generatorParameters, type Card, type Grade } from "ts-fsrs";
import type { FlashcardDoc } from "@/lib/server/db";
import type { Flashcard, RatingValue } from "@/lib/shared/study";

/** Spaced repetition with FSRS (spec 10, `ts-fsrs`). Fuzz spreads reviews so cards don't clump. */
const scheduler = fsrs(generatorParameters({ enable_fuzz: true, request_retention: 0.9 }));

export function newCardState(now = new Date()): Record<string, unknown> {
  return { ...createEmptyCard(now) } as unknown as Record<string, unknown>;
}

function toCard(raw: Record<string, unknown>): Card {
  const c = raw as unknown as Card;
  return {
    ...c,
    due: new Date(c.due),
    last_review: c.last_review ? new Date(c.last_review) : undefined,
  };
}

/** Applies a 1–4 rating; returns the new FSRS state and due date. */
export function review(raw: Record<string, unknown>, rating: RatingValue, now = new Date()) {
  const { card } = scheduler.next(toCard(raw), now, rating as Grade);
  return { fsrs: { ...card } as unknown as Record<string, unknown>, dueAt: card.due };
}

/** When each rating would bring the card back ("<10m", "4d"), for the rating buttons. */
export function previewIntervals(raw: Record<string, unknown>, now = new Date()): Record<RatingValue, string> {
  const card = toCard(raw);
  const out = {} as Record<RatingValue, string>;
  for (const r of [1, 2, 3, 4] as RatingValue[]) {
    const due = scheduler.next(card, now, r as Grade).card.due;
    out[r] = humanInterval(due.getTime() - now.getTime());
  }
  return out;
}

export function humanInterval(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d}d`;
  const mo = Math.round(d / 30);
  // 345–364 days round to 12 months: show a full year, not "0.9y".
  return mo < 12 ? `${mo}mo` : `${Math.max(1, d / 365).toFixed(1)}y`;
}

export function toFlashcard(d: FlashcardDoc): Flashcard {
  const f = d.fsrs as unknown as Card;
  return {
    id: d._id.toHexString(),
    front: d.front,
    back: d.back,
    tags: d.tags,
    difficulty: d.difficulty,
    source: d.source,
    due: d.dueAt.toISOString(),
    state: Number(f.state ?? 0),
    reps: Number(f.reps ?? 0),
    lapses: Number(f.lapses ?? 0),
    lastReview: f.last_review ? new Date(f.last_review).toISOString() : null,
  };
}
