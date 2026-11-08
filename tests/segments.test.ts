import assert from "node:assert/strict";
import { test } from "node:test";
import { JsonLines, parseSegment } from "../lib/teach/segments";

test("say segments strip Markdown and LaTeX for speech", () => {
  const r = parseSegment({ type: "say", text: "  **Fitts's** law: $T = a + b$ `x` " }, "pdf");
  assert.deepEqual(r?.seg, { type: "say", text: "Fitts's law: T = a + b x" });
  assert.equal(parseSegment({ type: "say", text: "   " }, "pdf"), null);
});

test("quick checks need two options and a valid answer index", () => {
  const ok = parseSegment({ type: "quick_check", question: "2+2?", options: ["3", "4"], answer_index: 1 }, "pdf");
  assert.deepEqual(ok?.check, { question: "2+2?", options: ["3", "4"], answerIndex: 1 });
  assert.equal(ok?.seg.type, "quick_check");
  assert.ok(!("answerIndex" in ok!.seg));
  for (const answer_index of [2, -1, 0.5, undefined])
    assert.equal(parseSegment({ type: "quick_check", question: "q", options: ["a", "b"], answer_index }, "pdf"), null);
  assert.equal(parseSegment({ type: "quick_check", question: "q", options: ["a"], answer_index: 0 }, "pdf"), null);
});

test("end_turn defaults to awaiting the user", () => {
  assert.deepEqual(parseSegment({ type: "end_turn", next: "next_page" }, "pdf")?.seg, { type: "end_turn", next: "next_page" });
  assert.deepEqual(parseSegment({ type: "end_turn", next: "??" }, "pdf")?.seg, { type: "end_turn", next: "await_user" });
});

test("commands are limited to the session kind", () => {
  assert.equal(parseSegment({ type: "cmd", cmd: "write", text: "hi" }, "pdf"), null);
  assert.equal(parseSegment({ type: "cmd", cmd: "go_to_page", page: 3 }, "whiteboard"), null);
  assert.equal(parseSegment({ type: "cmd", cmd: "rm -rf" }, "whiteboard"), null);
});

test("page commands need a positive page", () => {
  assert.deepEqual(parseSegment({ type: "cmd", cmd: "go_to_page", page: "4" }, "pdf")?.seg, {
    type: "cmd",
    cmd: "go_to_page",
    page: 4,
  });
  assert.equal(parseSegment({ type: "cmd", cmd: "go_to_page", page: -2 }, "pdf"), null);
  assert.equal(parseSegment({ type: "cmd", cmd: "set_scope", from: 5, to: 2 }, "pdf"), null);
});

test("highlights need a phrase on PDFs and an element on the board", () => {
  const pdf = parseSegment({ type: "cmd", cmd: "highlight", target: { phrase: "gulf of execution" } }, "pdf");
  assert.deepEqual(pdf?.seg, { type: "cmd", cmd: "highlight", phrase: "gulf of execution", color: "yellow" });
  assert.equal(parseSegment({ type: "cmd", cmd: "highlight" }, "pdf"), null);
  assert.equal(parseSegment({ type: "cmd", cmd: "highlight", phrase: "x" }, "whiteboard"), null);
  const wb = parseSegment({ type: "cmd", cmd: "highlight", element: "e1", color: "green" }, "whiteboard");
  assert.equal(wb?.seg.type === "cmd" && wb.seg.color, "green");
});

test("zoom regions are clamped to the page", () => {
  const r = parseSegment({ type: "cmd", cmd: "zoom", region: { x: -1, y: 0.2, w: 2, h: "1" } }, "pdf");
  assert.deepEqual(r?.seg.type === "cmd" && r.seg.region, { x: 0, y: 0.2, w: 1, h: 1 });
  const fit = parseSegment({ type: "cmd", cmd: "zoom", region: { x: 1 } }, "pdf");
  assert.equal(fit?.seg.type === "cmd" && fit.seg.region, "fit");
});

test("diagram specs keep valid nodes and edges", () => {
  const r = parseSegment(
    {
      type: "cmd",
      cmd: "diagram",
      title: "Flow",
      spec: { nodes: [{ id: "a", label: "A" }, { id: "b" }, { label: "no id" }], edges: [{ from: "a", to: "b" }, { from: "a" }] },
    },
    "whiteboard",
  );
  assert.ok(r?.seg.type === "cmd");
  assert.deepEqual(r.seg.spec, {
    nodes: [
      { id: "a", label: "A" },
      { id: "b", label: "b" },
    ],
    edges: [{ from: "a", to: "b", label: undefined }],
  });
  assert.equal(r.seg.label, "Flow");
});

test("JsonLines reads streamed lines across chunks", () => {
  const r = new JsonLines();
  assert.deepEqual(r.push('```jsonl\n{"a":'), []);
  assert.deepEqual(r.push('1},\n{"b":2}{"c":{"d":3}}\nnot json\n'), [{ a: 1 }, { b: 2 }, { c: { d: 3 } }]);
  assert.deepEqual(r.push('{"e":4}'), []);
  assert.deepEqual(r.flush(), [{ e: 4 }]);
  assert.deepEqual(r.flush(), []);
});
