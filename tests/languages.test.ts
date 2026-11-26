import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LANGUAGE, LANGUAGE_CODES } from "../lib/shared/languages";
import { tesseractLang } from "../lib/ingest/ocrwords";

test("language codes are unique and include the default", () => {
  assert.equal(new Set(LANGUAGE_CODES).size, LANGUAGE_CODES.length);
  assert.ok(LANGUAGE_CODES.includes(DEFAULT_LANGUAGE));
});

test("every language can be read from scanned pages", () => {
  for (const code of LANGUAGE_CODES) {
    const lang = tesseractLang(code);
    assert.ok(lang.startsWith("eng"), code);
    if (code !== "en") assert.match(lang, /^eng\+\w+$/, `${code} has no Tesseract language data`);
  }
});
