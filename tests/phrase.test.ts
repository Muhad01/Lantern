import assert from "node:assert/strict";
import { test } from "node:test";
import { linesOf, resolvePhrase, unionRect } from "../lib/teach/phrase";

// Two lines of words, 0.1 wide, 0.05 tall.
const line = (y: number, ts: string[]) => ts.map((t, i) => ({ t, x: 0.1 * i, y, w: 0.09, h: 0.05 }));
const words = [...line(0.1, ["The", "gulf", "of", "exe-"]), ...line(0.2, ["cution", "is", "wide."])];

test("resolvePhrase finds a phrase across a hyphenated line break", () => {
  const rects = resolvePhrase(words, "gulf of execution")!;
  assert.equal(rects.length, 2);
  assert.ok(Math.abs(rects[0].x - 0.1) < 1e-9 && Math.abs(rects[0].w - 0.29) < 1e-9);
  assert.equal(rects[1].x, 0);
  assert.ok(Math.abs(rects[1].h - 0.05) < 1e-9);
});

test("resolvePhrase tolerates small typos but not unrelated text", () => {
  assert.ok(resolvePhrase(words, "gulf of exucution"));
  assert.equal(resolvePhrase(words, "mental model of the user"), null);
});

test("resolvePhrase needs words and a real phrase", () => {
  assert.equal(resolvePhrase(undefined, "gulf"), null);
  assert.equal(resolvePhrase([], "gulf"), null);
  assert.equal(resolvePhrase(words, "?"), null);
});

test("linesOf groups by line and unionRect covers them all", () => {
  const rects = linesOf(words);
  assert.equal(rects.length, 2);
  const u = unionRect(rects);
  assert.equal(u.x, 0);
  assert.equal(u.y, 0.1);
  assert.ok(Math.abs(u.h - 0.15) < 1e-9);
});
