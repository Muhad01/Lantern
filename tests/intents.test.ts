import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyIntent, commandLabel, lessonEnded, type LessonPlan } from "../lib/shared/teach";

test("classifyIntent recognises short navigation commands", () => {
  const cases: [string, string | null][] = [
    ["Next", "next"],
    ["okay, next slide.", "next"],
    ["go back", "back"],
    ["I already know this", "skip"],
    ["say that again?", "repeat"],
    ["slow down", "slower"],
    ["speed up!", "faster"],
    ["hold on", "pause"],
    ["resume", "resume"],
    ["I'm done", "stop"],
    ["  end   the lesson ", "stop"],
    ["next, can you explain why the gulf of evaluation matters here?", null],
    ["what is next-key locking", null],
  ];
  for (const [text, intent] of cases) assert.equal(classifyIntent(text), intent, text);
});

test("lessonEnded when stopped or every keypoint is done", () => {
  const plan = { keypoints: [{ id: "a" }, { id: "b" }] } as LessonPlan;
  assert.equal(lessonEnded("ended", plan, {}), true);
  assert.equal(lessonEnded("active", plan, { a: "done", b: "active" }), false);
  assert.equal(lessonEnded("active", plan, { a: "done", b: "done" }), true);
  assert.equal(lessonEnded("active", { keypoints: [] } as unknown as LessonPlan, {}), false);
});

test("commandLabel describes board commands for the panel", () => {
  assert.deepEqual(commandLabel({ cmd: "highlight", page: 3 }), { icon: "✎", text: "Highlight · p.3" });
  assert.deepEqual(commandLabel({ cmd: "underline", phrase: "x", element: "e1" }), { icon: "✎", text: "Underline · x" });
  assert.deepEqual(commandLabel({ cmd: "write", style: "heading" }), { icon: "✎", text: "Heading" });
  assert.equal(commandLabel({ cmd: "zoom" }), null);
});
