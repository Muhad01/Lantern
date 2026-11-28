import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";
import { interrupted, toVideoView } from "../lib/video/view";
import type { VideoDoc } from "../lib/server/db";

process.env.APP_URL = "https://lantern.test";
const video = (over: Partial<VideoDoc>) =>
  ({
    _id: new ObjectId(),
    title: "Fourier series",
    stage: "ready",
    progress: { done: 4, total: 4 },
    scenes: [{ narration: "Hi.", status: "ok", error: null }],
    persona: "warm",
    durationSec: 61,
    error: null,
    shareToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  }) as unknown as VideoDoc;

test("a finished video shows as is, with its share link", () => {
  const v = toVideoView(video({ shareToken: "tok" }));
  assert.equal(v.stage, "ready");
  assert.equal(v.shareUrl, "https://lantern.test/video/tok");
  assert.deepEqual(v.scenes, [{ n: 1, narration: "Hi.", status: "ok", error: null }]);
});

test("an unfinished video nobody is working on shows as failed with Retry", () => {
  const stuck = video({ stage: "animating" });
  assert.equal(interrupted(stuck), true);
  const v = toVideoView(stuck);
  assert.equal(v.stage, "failed");
  assert.match(v.error!, /Retry/);
  assert.equal(interrupted(video({ stage: "failed", error: "boom" })), false);
});
