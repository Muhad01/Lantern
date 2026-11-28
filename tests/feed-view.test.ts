import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";
import { toFeedTask } from "../lib/feed/view";
import type { FeedTaskDoc } from "../lib/server/db";

const now = new Date("2026-11-28T12:00:00Z");
const task = (over: Partial<FeedTaskDoc> = {}): FeedTaskDoc => ({
  _id: new ObjectId(),
  userId: new ObjectId(),
  date: "2026-11-28",
  key: "k",
  kind: "weak",
  title: "Review Fitts's law",
  reason: "Scored 40% in a quiz",
  minutes: 15,
  score: 2.5,
  action: { label: "Start", href: null },
  status: "todo",
  snoozedUntil: null,
  prepare: null,
  preparedRef: null,
  preparedKind: null,
  createdAt: now,
  updatedAt: now,
  ...over,
});

test("an expired snooze shows as a normal task again", () => {
  const later = new Date(now.getTime() + 3_600_000);
  const earlier = new Date(now.getTime() - 1);
  assert.equal(toFeedTask(task({ status: "snoozed", snoozedUntil: later }), now).snoozedUntil, later.toISOString());
  const expired = toFeedTask(task({ status: "snoozed", snoozedUntil: earlier }), now);
  assert.equal(expired.status, "todo");
  assert.equal(expired.snoozedUntil, null);
});

test("a prepared material opens directly", () => {
  const ref = new ObjectId();
  const t = toFeedTask(
    task({
      prepare: { kind: "quiz", title: "Quick quiz", topics: [], fileIds: [] },
      preparedRef: ref,
      preparedKind: "quiz",
    }),
    now,
  );
  assert.equal(t.action?.href, `/quiz/${ref.toHexString()}`);
  assert.deepEqual(t.prepared, { kind: "quiz", title: "Quick quiz" });
  assert.equal(toFeedTask(task(), now).action?.href, null);
  assert.equal(toFeedTask(task(), now).prepared, null);
});
