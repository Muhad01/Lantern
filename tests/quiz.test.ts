import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeQuiz, publicQuestion, weakTopicsOf } from "../lib/study/quiz";
import type { QuizQuestion } from "../lib/shared/study";
import type { UserDoc } from "../lib/server/db";

// Objective questions never reach the model, so no user or database is needed.
const user = {} as UserDoc;
const q = (over: Partial<QuizQuestion>): QuizQuestion =>
  ({ id: "q", type: "mcq", prompt: "?", options: ["a", "b", "c", "d"], points: 2, topic: "T", answer: 1, ...over }) as QuizQuestion;

test("mcq, true/false and numeric questions are graded exactly", async () => {
  const qs = [
    q({ id: "m", answer: 2 }),
    q({ id: "t", type: "tf", answer: false }),
    q({ id: "n", type: "numeric", answer: 9.81, tolerance: 0.05, unit: "m/s²" }),
    q({ id: "n2", type: "numeric", answer: 3 }),
  ];
  const r = await gradeQuiz(user, qs, { m: 2, t: false, n: "9,8", n2: "4" });
  assert.deepEqual(
    r.map((x) => x.verdict),
    ["correct", "correct", "correct", "wrong"],
  );
  assert.equal(r[3].feedback, "Expected 3.");
});

test("true/false accepts the answer sent as a string", async () => {
  const qs = [q({ id: "a", type: "tf", answer: false }), q({ id: "b", type: "tf", answer: true })];
  const r = await gradeQuiz(user, qs, { a: "false", b: "false" });
  assert.deepEqual(
    r.map((x) => x.verdict),
    ["correct", "wrong"],
  );
});

test("multi-select gives partial credit and penalises wrong picks", async () => {
  const multi = q({ id: "x", type: "multi", answer: [0, 2], points: 4 });
  const [all] = await gradeQuiz(user, [multi], { x: [2, 0] });
  assert.equal(all.verdict, "correct");
  assert.equal(all.earned, 4);
  const [half] = await gradeQuiz(user, [multi], { x: [0] });
  assert.deepEqual([half.verdict, half.earned, half.feedback], ["partial", 2, "1 of 2 right options."]);
  const [none] = await gradeQuiz(user, [multi], { x: [0, 1] });
  assert.deepEqual([none.verdict, none.earned], ["wrong", 0]);
});

test("blank answers are unanswered", async () => {
  const r = await gradeQuiz(user, [q({ id: "a" }), q({ id: "b", type: "multi", answer: [1] }), q({ id: "c" })], {
    a: null,
    b: [],
    c: "  ",
  });
  assert.ok(r.every((x) => x.verdict === "unanswered" && x.earned === 0));
});

test("weakTopicsOf flags topics under 60%", async () => {
  const qs = [q({ id: "1", topic: "A" }), q({ id: "2", topic: "A" }), q({ id: "3", topic: "B" })];
  const r = await gradeQuiz(user, qs, { 1: 1, 2: 0, 3: 1 });
  assert.deepEqual(weakTopicsOf(qs, r), ["A"]);
});

test("publicQuestion hides the answer", () => {
  const p = publicQuestion(q({ rubric: ["x"] }));
  assert.ok(!("answer" in p) && !("rubric" in p));
});
