import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseTemplate } from "../lib/courses/templates";
import { coverFor, courseMinutes, lessonCount } from "../lib/shared/courses";

const units = [{ title: "Basics", lessons: [{ title: "One", minutes: 30 }, { title: "Two", minutes: 45 }] }];

test("parseTemplate rejects templates without id, title or lessons", () => {
  assert.equal(parseTemplate(null, true), null);
  assert.equal(parseTemplate({ id: "x", title: "T", units: [] }, true), null);
  assert.equal(parseTemplate({ title: "T", units }, true), null);
  assert.equal(parseTemplate({ id: "x", units }, true), null);
});

test("parseTemplate fills defaults and derives hours", () => {
  const t = parseTemplate({ id: "Intro To HCI!", title: "Intro to HCI", category: "Nope", level: "guru", units }, true)!;
  assert.equal(t.id, "intro-to-hci");
  assert.equal(t.category, "Exam Prep");
  assert.equal(t.level, "beginner");
  assert.equal(t.publisher, "Lantern");
  assert.equal(t.hours, 1);
  assert.deepEqual(t.cover, coverFor("Intro to HCI"));
  assert.equal(t.units[0].lessons[0].id, "intro-to-hci-u1l1");
});

test("community templates can't claim to be verified or featured", () => {
  const t = parseTemplate({ id: "community-algo", title: "Algo", verified: true, featured: true, units }, false)!;
  assert.equal(t.id, "community-algo");
  assert.equal(t.verified, false);
  assert.equal(t.featured, false);
  assert.equal(t.official, false);
  assert.equal(t.publisher, "Community");
});

test("every bundled template parses", () => {
  for (const [file, official] of [
    ["official.json", true],
    ["community.json", false],
  ] as const) {
    const raw = JSON.parse(readFileSync(path.join("config", "courses", file), "utf8")) as unknown[];
    for (const t of raw) assert.ok(parseTemplate(t, official), `${file}: ${(t as { id?: string }).id}`);
  }
});

test("coverFor is stable and lesson totals add up", () => {
  assert.deepEqual(coverFor("Linear Algebra"), coverFor("linear algebra"));
  const [u] = parseTemplate({ id: "a", title: "A", units }, true)!.units;
  assert.equal(lessonCount([u]), 2);
  assert.equal(courseMinutes([u]), 75);
});
