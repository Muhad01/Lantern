import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCEPT_ATTR, formatBytes, kindForName } from "../lib/shared/composer";

test("kindForName maps extensions case-insensitively", () => {
  assert.equal(kindForName("Week5.PDF"), "pdf");
  assert.equal(kindForName("notes.final.md"), "text");
  assert.equal(kindForName("deck.pptx"), "pptx");
  assert.equal(kindForName("clip.webm"), "video");
  assert.equal(kindForName("archive.zip"), null);
});

test("kindForName needs a real extension", () => {
  assert.equal(kindForName("pdf"), null);
  assert.equal(kindForName("README"), null);
  assert.equal(kindForName("trailing."), null);
});

test("ACCEPT_ATTR lists every extension with a dot", () => {
  const exts = ACCEPT_ATTR.split(",");
  assert.ok(exts.includes(".pdf") && exts.includes(".jpeg"));
  assert.ok(exts.every((e) => e.startsWith(".")));
});

test("formatBytes picks B, KB or MB", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.00 MB");
});
