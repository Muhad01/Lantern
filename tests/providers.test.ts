import assert from "node:assert/strict";
import { test } from "node:test";
import { gate, gateRps, onRateLimited, rateAwareFetch, retriesFor } from "../lib/ai/queue";
import { kokoroRuntime, speechLang, whisperRuntime } from "../lib/client/voice/hardware";
import { tesseractLang } from "../lib/ingest/ocrwords";

test("only free Mistral keys are rate-gated", () => {
  assert.equal(gateRps("mistral", "free"), 1);
  assert.equal(gateRps("mistral", "paid"), null);
  assert.equal(gateRps("openai", "free"), null);
  assert.equal(retriesFor("mistral", "free"), 4);
  assert.equal(retriesFor("openai", "paid"), 2);
});

test("gate spaces calls on one key and leaves other keys alone", async () => {
  const t0 = Date.now();
  const times: number[] = [];
  await Promise.all([0, 1, 2].map(() => gate("mistral", "test-key-a", "free").then(() => times.push(Date.now() - t0))));
  times.sort((a, b) => a - b);
  assert.ok(times[0] < 50 && times[1] >= 1000 && times[2] >= 2100, `spacing ${times}`);
  const t1 = Date.now();
  await gate("mistral", "test-key-b", "free");
  assert.ok(Date.now() - t1 < 50);
});

test("rateAwareFetch reports 429s only to the request that registered", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("slow down", { status: 429 }));
  let inside = 0;
  await (async () => {
    onRateLimited(() => inside++);
    await Promise.resolve();
    await rateAwareFetch("https://example.test");
  })();
  assert.equal(inside, 1);
  // A different request (its own async context) doesn't see that listener.
  let outside = 0;
  await (async () => {
    onRateLimited(() => outside++);
  })();
  await rateAwareFetch("https://example.test");
  assert.equal(inside, 1);
});

test("voice ladder picks engines per device tier and language", () => {
  assert.deepEqual(kokoroRuntime("webgpu"), { device: "webgpu", dtype: "fp32" });
  assert.deepEqual(kokoroRuntime("wasm"), { device: "wasm", dtype: "q8" });
  assert.equal(kokoroRuntime("weak"), null);
  assert.deepEqual(whisperRuntime("wasm", "en"), { model: "whisper-tiny.en", device: "wasm" });
  assert.deepEqual(whisperRuntime("webgpu", "ur"), { model: "whisper-base", device: "webgpu" });
  assert.equal(whisperRuntime("weak", "en"), null);
  assert.equal(speechLang("ur"), "ur-PK");
  assert.equal(speechLang("xx"), "en-US");
});

test("Tesseract adds the learner's language to English", () => {
  assert.equal(tesseractLang("ur"), "eng+urd");
  assert.equal(tesseractLang("zh-Hans"), "eng+chi_sim");
  assert.equal(tesseractLang("en"), "eng");
});
