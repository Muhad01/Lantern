import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PERSONA, mergePersona, normalizePersona } from "../lib/shared/memory";
import { rankMemories } from "../lib/memory";

test("normalizePersona turns junk into a valid persona", () => {
  const p = normalizePersona({
    level_by_subject: { HCI: "advanced", X: "guru" },
    preferences: { pace: "zoom", style: ["examples", "Examples", 3] },
    goals: "nope",
    notes: ["  a   b "],
  });
  assert.deepEqual(p.level_by_subject, { HCI: "advanced" });
  assert.equal(p.preferences.pace, null);
  assert.deepEqual(p.preferences.style, ["examples"]);
  assert.deepEqual(p.goals, []);
  assert.deepEqual(p.notes, ["a b"]);
  assert.deepEqual(normalizePersona(null), EMPTY_PERSONA);
});

test("mergePersona moves topics between weak and strong and edits goals", () => {
  const base = { ...EMPTY_PERSONA, weak_topics: ["Fitts's law", "GOMS"], goals: ["Pass midterm"] };
  const m = mergePersona(base, {
    add_strong: ["fitts's law"],
    remove_goals: ["pass midterm"],
    add_goals: ["Ace final"],
    level_by_subject: { HCI: "intermediate" },
    pace: "slow",
  });
  assert.deepEqual(m.weak_topics, ["GOMS"]);
  assert.deepEqual(m.strong_topics, ["fitts's law"]);
  assert.deepEqual(m.goals, ["Ace final"]);
  assert.equal(m.level_by_subject.HCI, "intermediate");
  assert.equal(m.preferences.pace, "slow");
  assert.equal(mergePersona(m, {}).preferences.pace, "slow", "an empty delta keeps the pace");
});

test("mergePersona keeps the newest entry when a list is full", () => {
  const full = { ...EMPTY_PERSONA, notes: Array.from({ length: 20 }, (_, i) => `n${i}`) };
  const m = mergePersona(full, { add_notes: ["newest"] });
  assert.equal(m.notes.length, 20);
  assert.equal(m.notes.at(-1), "newest");
  assert.ok(!m.notes.includes("n0"));
});

test("rankMemories uses vectors when the model matches, keywords otherwise", () => {
  const docs = [
    { content: "Prefers worked examples", embedding: [1, 0], embedModel: "m" },
    { content: "Studies HCI at uni", embedding: [0, 1], embedModel: "m" },
    { content: "Exam on Fitts law Friday", embedding: null, embedModel: null },
  ];
  const names = (q: Parameters<typeof rankMemories>[1]) => rankMemories(docs, q).map((d) => d.content).sort();
  assert.deepEqual(names({ text: "examples", vector: [0.9, 0.1], model: "m" }), ["Prefers worked examples"]);
  assert.deepEqual(names({ text: "fitts law exam", vector: [0.9, 0.1], model: "m" }), [
    "Exam on Fitts law Friday",
    "Prefers worked examples",
  ]);
  assert.deepEqual(names({ text: "studies stuff", vector: [1, 0], model: "other" }), ["Studies HCI at uni"]);
});
