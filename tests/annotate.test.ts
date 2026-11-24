import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { drawMarks, winAnsi, type Mark } from "../lib/teach/annotate";

test("winAnsi swaps symbols standard PDF fonts can't draw", () => {
  assert.equal(winAnsi("a → b ≤ c — “d” …"), 'a -> b <= c - "d" ...');
  assert.equal(winAnsi("π ≈ 3.14 ✓"), "  3.14 ");
  assert.equal(winAnsi("café\nline"), "café\nline");
});

const rect = { x: 0.1, y: 0.1, w: 0.3, h: 0.05 };

test("drawMarks widens pages that get margin notes", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]);
  doc.addPage([600, 800]);
  const marks = new Map<number, Mark[]>([
    [
      1,
      [
        { cmd: "highlight", page: 1, rects: [rect], color: "green" },
        { cmd: "underline", page: 1, rects: [rect] },
        { cmd: "circle", page: 1, rects: [rect] },
        { cmd: "margin_note", page: 1, rects: [rect], text: "Remember → this ≥ that" },
      ],
    ],
    [2, [{ cmd: "highlight", page: 2, rects: [rect] }]],
    [9, [{ cmd: "highlight", page: 9, rects: [rect] }]],
  ]);
  await drawMarks(doc, marks, true);
  assert.equal(doc.getPage(0).getMediaBox().width, 600 + Math.round(600 * 0.36));
  assert.equal(doc.getPage(1).getMediaBox().width, 600);
  // The result still saves as a valid PDF.
  const reloaded = await PDFDocument.load(await doc.save());
  assert.equal(reloaded.getPageCount(), 2);
});
