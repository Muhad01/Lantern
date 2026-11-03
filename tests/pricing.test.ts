import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateCost } from "../lib/ai/pricing";

test("estimateCost uses the per-million price table", () => {
  // gpt-4o-mini: $0.15 in, $0.60 out per 1M tokens.
  assert.equal(estimateCost("openai", "gpt-4o-mini", 1_000_000, 1_000_000), 0.75);
  assert.ok(Math.abs(estimateCost("gemini", "gemini-2.5-pro", 2000, 500)! - 0.0075) < 1e-12);
});

test("estimateCost is free for local engines and free-tier keys", () => {
  assert.equal(estimateCost("ollama", "llama3", 10_000, 10_000), 0);
  assert.equal(estimateCost("browser", "speech", 1, 1), 0);
  assert.equal(estimateCost("mistral", "mistral-large-latest", 10_000, 10_000, true), 0);
});

test("estimateCost returns null for unlisted models", () => {
  assert.equal(estimateCost("openai", "gpt-unknown", 100, 100), null);
  assert.equal(estimateCost("nowhere", "x", 100, 100), null);
});
