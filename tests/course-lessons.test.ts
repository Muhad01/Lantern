import assert from "node:assert/strict";
import { test } from "node:test";
import { findTarget } from "../lib/courses/lessons";
import { normalizeUnits } from "../lib/courses/syllabus";
import type { CourseDoc } from "../lib/server/db";

const course = {
  units: normalizeUnits([
    { id: "u1", title: "Basics", lessons: [{ id: "l1", title: "Intro" }, { id: "l2", title: "Next" }] },
    { id: "u2", title: "More", lessons: [{ id: "l3", title: "Deep" }] },
  ]),
} as unknown as CourseDoc;

test("findTarget finds a lesson and its unit", () => {
  const t = findTarget(course, "l3");
  assert.equal(t.unit.id, "u2");
  assert.equal(t.lesson?.title, "Deep");
});

test("findTarget finds a unit's end-of-unit quiz", () => {
  const t = findTarget(course, "unitquiz:u1");
  assert.equal(t.unit.title, "Basics");
  assert.equal(t.lesson, null);
});

test("findTarget 404s for lessons that were removed", () => {
  assert.throws(() => findTarget(course, "gone"), { status: 404 });
  assert.throws(() => findTarget(course, "unitquiz:u9"), { status: 404 });
});
