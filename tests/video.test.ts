import assert from "node:assert/strict";
import { test } from "node:test";
import { cuesFor, toSrt, toVtt } from "../lib/shared/video";
import { checkSceneCode, extractCode, fallbackScene } from "../lib/video/manim";

const GOOD = extractCode(
  "Here you go:\n```python\nfrom manim import *\nimport numpy as np\n\nclass Scene1(Scene):\n    def construct(self):\n        self.wait(1)\n```",
);

test("cuesFor covers the whole scene and splits long sentences", () => {
  const cues = cuesFor(
    "First idea here. Second, a much longer sentence that goes on and on, with a comma, and keeps going well past ninety characters!",
    2,
    10,
  );
  assert.equal(cues[0].start, 2);
  assert.equal(cues.at(-1)!.end, 12);
  assert.ok(cues.length >= 3);
  for (let i = 1; i < cues.length; i++) assert.equal(cues[i].start, cues[i - 1].end);
});

test("toVtt and toSrt format timestamps", () => {
  assert.equal(toVtt([{ start: 0, end: 1.5, text: "Hi" }]), "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHi\n");
  assert.equal(toSrt([{ start: 61.25, end: 3725, text: "Hi" }]), "1\n00:01:01,250 --> 01:02:05,000\nHi\n");
});

test("checkSceneCode accepts a plain scene", () => {
  assert.equal(checkSceneCode(GOOD, "Scene1"), null);
  assert.match(checkSceneCode(GOOD, "Scene2")!, /class Scene2/);
  assert.match(checkSceneCode(GOOD.replace("self.wait(1)", "pass").replace("def construct(self)", "def run(self)"), "Scene1")!, /construct/);
});

test("checkSceneCode rejects imports and escapes", () => {
  assert.match(checkSceneCode("import os\n" + GOOD, "Scene1")!, /Import not allowed/);
  assert.match(checkSceneCode("from subprocess import run\n" + GOOD, "Scene1")!, /Import not allowed/);
  assert.match(checkSceneCode(GOOD + "\nopen('/etc/passwd')\n", "Scene1")!, /not allowed/);
  assert.match(checkSceneCode(GOOD + "\nx = __import__('os')\n", "Scene1")!, /not allowed/);
});

test("fallbackScene is valid scene code and escapes quotes", () => {
  const code = fallbackScene("Scene3", 'He said "hi". Then more.', 6);
  assert.equal(checkSceneCode(code, "Scene3"), null);
  assert.match(code, /Text\("He said \\"hi\\"\."/);
  assert.match(code, /self\.wait\(5\.00\)/);
});
