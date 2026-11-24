import assert from "node:assert/strict";
import { test } from "node:test";
import { LLM_PROVIDER_IDS, PROVIDER_IDS, PROVIDERS, providerInfo } from "../lib/shared/providers";
import { PRICES } from "../lib/ai/pricing";
import { DEFAULT_SLOTS, LOCAL_ENGINES, SLOT_IDS, VOICE_PERSONA_IDS } from "../lib/shared/settings";

test("provider ids are unique and looked up by id", () => {
  assert.equal(new Set(PROVIDER_IDS).size, PROVIDERS.length);
  assert.equal(providerInfo("mistral")?.id, "mistral");
  assert.equal(providerInfo("nope"), undefined);
  assert.ok(LLM_PROVIDER_IDS.every((id) => providerInfo(id)?.kind === "llm"));
});

test("every priced provider exists", () => {
  for (const p of Object.keys(PRICES)) assert.ok(providerInfo(p), `${p} is priced but unknown`);
});

test("settings vocabularies have no duplicates and sane defaults", () => {
  assert.equal(new Set(SLOT_IDS).size, SLOT_IDS.length);
  assert.equal(new Set(VOICE_PERSONA_IDS).size, VOICE_PERSONA_IDS.length);
  for (const k of ["embeddings", "tts", "stt"] as const)
    assert.ok(LOCAL_ENGINES[k].some((e) => e.choice === DEFAULT_SLOTS[k]), `${k} default isn't offered`);
});
