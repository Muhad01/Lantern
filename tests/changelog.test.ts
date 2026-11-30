import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readChangelog } from "../lib/server/changelog";

test("every CHANGELOG entry has a version, a date and a body, newest first", async () => {
  const entries = await readChangelog();
  assert.ok(entries.length > 0);
  for (const e of entries) {
    assert.match(e.version, /^\d+\.\d+\.\d+$/, `odd version heading: ${e.version}`);
    assert.match(e.date ?? "", /^\d{4}-\d{2}-\d{2}$/, `${e.version} has no date`);
    assert.ok(e.body.length > 0, `${e.version} is empty`);
  }
  const num = (v: string) => v.split(".").reduce((n, p) => n * 1000 + Number(p), 0);
  for (let i = 1; i < entries.length; i++)
    assert.ok(num(entries[i - 1].version) > num(entries[i].version), `${entries[i].version} is out of order`);
});

test("the newest CHANGELOG entry matches package.json", async () => {
  const [newest] = await readChangelog();
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  assert.equal(newest.version, pkg.version);
});
