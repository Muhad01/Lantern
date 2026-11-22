import assert from "node:assert/strict";
import { test } from "node:test";
import { describeToolConfig, MATERIAL_KINDS, materialHref } from "../lib/shared/study";

test("materialHref gives every material kind its own page", () => {
  const hrefs = MATERIAL_KINDS.map((k) => materialHref(k, "abc"));
  assert.ok(hrefs.every((h) => h.startsWith("/") && h.endsWith("abc")));
  assert.equal(materialHref("plan", "x"), "/planner/x");
});

test("describeToolConfig summarises only the chosen tool's settings", () => {
  assert.equal(describeToolConfig("quiz", null), "");
  assert.equal(describeToolConfig("quiz", {}), "");
  assert.equal(
    describeToolConfig("quiz", { count: 10, types: ["mcq", "tf"], timer: "question", pages: 2 }),
    "Setup the learner chose: 10 questions; types: mcq, tf; timer: 10 min per question.",
  );
  assert.equal(
    describeToolConfig("cheatsheet", { pages: 12, formulas: false }),
    "Setup the learner chose: length: 10–15 pages (semester review); no formulas.",
  );
});

test("describeToolConfig names weekdays for the planner", () => {
  const s = describeToolConfig("planner", { hoursPerDay: [0, 1, 1, 1, 1, 1, 3], restDays: [0, 6], startDate: "2026-11-02" });
  assert.match(s, /hours per day: Sun 0h, Mon 1h, .*Sat 3h/);
  assert.match(s, /rest days: Sun, Sat/);
  assert.match(s, /start on 2026-11-02\.$/);
});
