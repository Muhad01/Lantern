import assert from "node:assert/strict";
import { test } from "node:test";
import { citedFiles, cite, extractJson, nameCitations } from "../lib/study/common";

const F = "64b7f0c2a1b2c3d4e5f60718";

test("extractJson pulls JSON out of fences and prose", () => {
  assert.deepEqual(extractJson('```json\n{"a": [1, 2]}\n```'), { a: [1, 2] });
  assert.deepEqual(extractJson('Sure! Here it is: [{"q": "x"}] Hope that helps.'), [{ q: "x" }]);
  assert.deepEqual(extractJson('{"s": "a } in a string \\" quote"} trailing {"b":1}'), { s: 'a } in a string " quote' });
});

test("extractJson throws on missing or unterminated JSON", () => {
  assert.throws(() => extractJson("no json here"), /no JSON/);
  assert.throws(() => extractJson('{"a": [1, 2'), /unterminated/);
});

test("cite keeps only owned files and positive integer pages", () => {
  const owned = new Set([F]);
  assert.deepEqual(cite({ file_id: F, page: "3" }, owned), { fileId: F, page: 3 });
  assert.deepEqual(cite({ fileId: F, page: 1 }, owned), { fileId: F, page: 1 });
  assert.equal(cite({ file_id: "other", page: 1 }, owned), null);
  assert.equal(cite({ file_id: F, page: 0 }, owned), null);
  assert.equal(cite({ file_id: F, page: 1.5 }, owned), null);
  assert.equal(cite("x", owned), null);
});

test("nameCitations and citedFiles walk nested values", () => {
  const value = { sections: [{ body: "x", citations: [{ fileId: F, page: 2 }] }], more: { fileId: "b", page: 1 } };
  const named = nameCitations(value, new Map([[F, "Week 5.pdf"]]));
  assert.deepEqual(named.sections[0].citations[0], { fileId: F, page: 2, fileName: "Week 5.pdf" });
  assert.deepEqual(named.more, { fileId: "b", page: 1, fileName: "file" });
  assert.deepEqual(citedFiles(value).sort(), [F, "b"].sort());
});
