import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultModelFor } from "../lib/ai/router";

test("defaultModelFor takes the first preferred model the provider lists", () => {
  const listed = ["mistral-small-latest", "mistral-large-latest", "mistral-medium-latest"];
  assert.equal(defaultModelFor("mistral", "main", listed), "mistral-medium-latest");
  assert.equal(defaultModelFor("mistral", "fast", listed), "mistral-small-latest");
});

test("defaultModelFor falls back to the first listed model, then null", () => {
  assert.equal(defaultModelFor("gemini", "main", ["gemini-x", "gemini-y"]), "gemini-x");
  // Groq has no vision preference list.
  assert.equal(defaultModelFor("groq", "vision", ["llava"]), "llava");
  assert.equal(defaultModelFor("openai", "main", []), null);
});
