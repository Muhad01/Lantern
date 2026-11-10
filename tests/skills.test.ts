import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadSkills, skillIndex } from "../lib/ai/skills";

test("every skill file has a unique name, a description and a body", async () => {
  const files = readdirSync(path.join("lib", "ai", "skills")).filter((f) => f.endsWith(".md"));
  const skills = await loadSkills();
  assert.equal(skills.size, files.length, "two skill files share a name");
  for (const [name, s] of skills) {
    assert.match(name, /^[A-Za-z]+$/, `odd skill name ${name}`);
    assert.ok(s.description, `${name} has no description`);
    assert.ok(s.body && !s.body.startsWith("---"), `${name} has no body`);
  }
});

test("skillIndex lists one line per skill", async () => {
  const index = await skillIndex();
  const skills = await loadSkills();
  assert.equal(index.split("\n").length, skills.size);
  assert.match(index, /^- quiz: /m);
});
