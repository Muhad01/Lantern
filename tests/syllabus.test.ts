import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeUnits } from "../lib/courses/syllabus";

const FILE = "64b7f0c2a1b2c3d4e5f60718";

test("normalizeUnits drops units and lessons without titles", () => {
  const units = normalizeUnits([
    { title: "Unit A", lessons: [{ title: "L1" }, { title: "  " }, null] },
    { title: "", lessons: [{ title: "orphan" }] },
    { title: "Empty unit", lessons: [] },
    "junk",
  ]);
  assert.equal(units.length, 1);
  assert.deepEqual(
    units[0].lessons.map((l) => l.title),
    ["L1"],
  );
});

test("normalizeUnits fills defaults and clamps minutes", () => {
  const [u] = normalizeUnits([
    { title: "U", lessons: [{ title: "a", minutes: 1 }, { title: "b", minutes: 999 }, { title: "c", kind: "nope" }] },
  ]);
  assert.deepEqual(
    u.lessons.map((l) => l.minutes),
    [5, 240, 20],
  );
  assert.equal(u.lessons[2].kind, "whiteboard");
  assert.deepEqual(
    u.lessons.map((l) => l.id),
    ["u1l1", "u1l2", "u1l3"],
  );
  assert.equal(u.id, "u1");
});

test("normalizeUnits keeps file sources only for owned files", () => {
  const [u] = normalizeUnits(
    [
      {
        title: "U",
        lessons: [
          { title: "owned", kind: "pdf", sources: [{ file_id: FILE, pages: [1, "2", -3, 1.5] }] },
          { title: "foreign", kind: "pdf", sources: [{ fileId: "aaaaaaaaaaaaaaaaaaaaaaaa", title: "Some article" }] },
        ],
      },
    ],
    { ownedFiles: new Set([FILE]) },
  );
  assert.deepEqual(u.lessons[0].sources, [{ fileId: FILE, pages: [1, 2] }]);
  assert.equal(u.lessons[0].kind, "pdf");
  // No owned file, so the PDF walkthrough falls back to the board.
  assert.deepEqual(u.lessons[1].sources, [{ web: "Some article" }]);
  assert.equal(u.lessons[1].kind, "whiteboard");
});

test("normalizeUnits keeps existing ids and de-duplicates clashes", () => {
  const [u] = normalizeUnits([
    {
      id: "intro",
      title: "U",
      lessons: [
        { id: "x", title: "a" },
        { id: "x", title: "b" },
        { id: "bad id!", title: "c" },
      ],
    },
  ]);
  assert.equal(u.id, "intro");
  assert.equal(u.lessons[0].id, "x");
  assert.match(u.lessons[1].id, /^x-[0-9a-f]{8}$/);
  assert.equal(u.lessons[2].id, "badid");
});
