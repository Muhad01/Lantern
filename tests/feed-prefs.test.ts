import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PROACTIVE, HHMM, proactivePrefs, validTimeZone } from "../lib/shared/feed";

test("proactivePrefs merges stored values over the defaults", () => {
  assert.deepEqual(proactivePrefs(null), DEFAULT_PROACTIVE);
  const p = proactivePrefs({ push: true, sources: { canvas: false }, types: { briefing: false } });
  assert.equal(p.push, true);
  assert.equal(p.sources.canvas, false);
  assert.equal(p.sources.syllabus, true);
  assert.equal(p.types.briefing, false);
  assert.equal(p.types.deadlines, true);
  // The defaults themselves are never mutated.
  assert.equal(DEFAULT_PROACTIVE.sources.canvas, true);
});

test("HHMM accepts 24-hour times only", () => {
  for (const ok of ["00:00", "08:30", "23:59"]) assert.match(ok, HHMM);
  for (const bad of ["24:00", "8:30", "12:60", "12:3", "noon"]) assert.doesNotMatch(bad, HHMM);
});

test("validTimeZone accepts IANA names and rejects junk", () => {
  assert.equal(validTimeZone("Asia/Karachi"), true);
  assert.equal(validTimeZone("UTC"), true);
  assert.equal(validTimeZone("Mars/Olympus"), false);
});
