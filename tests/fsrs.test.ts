import assert from "node:assert/strict";
import { test } from "node:test";
import { humanInterval, newCardState, previewIntervals, review } from "../lib/study/fsrs";

const now = new Date("2026-11-24T10:00:00Z");

test("a new card is due now and reviews push it forward", () => {
  const card = newCardState(now);
  assert.equal(new Date(card.due as Date).getTime(), now.getTime());
  const again = review(card, 1, now);
  const easy = review(card, 4, now);
  assert.ok(again.dueAt.getTime() >= now.getTime());
  assert.ok(easy.dueAt.getTime() > again.dueAt.getTime());
  assert.equal(easy.fsrs.reps, 1);
});

test("review accepts state that went through JSON storage", () => {
  const stored = JSON.parse(JSON.stringify(review(newCardState(now), 3, now).fsrs));
  const later = new Date(now.getTime() + 30 * 86_400_000);
  const next = review(stored, 3, later);
  assert.equal(next.fsrs.reps, 2);
  assert.ok(next.dueAt > later);
});

test("previewIntervals labels every rating", () => {
  const p = previewIntervals(newCardState(now), now);
  assert.deepEqual(Object.keys(p).sort(), ["1", "2", "3", "4"]);
  for (const v of Object.values(p)) assert.match(v, /^\d+(\.\d)?(m|h|d|mo|y)$/);
});

test("humanInterval picks a readable unit", () => {
  const min = 60_000;
  const day = 1440 * min;
  assert.equal(humanInterval(10_000), "1m");
  assert.equal(humanInterval(90 * min), "2h");
  assert.equal(humanInterval(4 * day), "4d");
  assert.equal(humanInterval(75 * day), "3mo");
  assert.equal(humanInterval(330 * day), "11mo");
  // Rounds up to 12 months: shown as a year, never "0.9y".
  assert.equal(humanInterval(345 * day), "1.0y");
  assert.equal(humanInterval(730 * day), "2.0y");
});
