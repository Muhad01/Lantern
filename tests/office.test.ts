import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { pptxSlides } from "../lib/ingest/office";

const slide = (...paras: string[]) =>
  `<p:sld><p:txBody>${paras.map((p) => `<a:p><a:r><a:t>${p}</a:t></a:r></a:p>`).join("")}<a:p></a:p></p:txBody></p:sld>`;

const pptx = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

test("pptxSlides reads slides in numeric order with speaker notes", () => {
  const out = pptxSlides(
    pptx({
      "ppt/slides/slide10.xml": slide("Ten"),
      "ppt/slides/slide2.xml": slide("Two", "Fitts &amp; Hick &lt;3"),
      "ppt/notesSlides/notesSlide2.xml": slide("Say this out loud", "2"),
      "ppt/slides/_rels/slide2.xml.rels": "<x/>",
    }),
  );
  assert.deepEqual(out, ["Two\nFitts & Hick <3\n\nSpeaker notes: Say this out loud", "Ten"]);
});

test("pptxSlides decodes numeric entities and survives bad ones", () => {
  const [text] = pptxSlides(pptx({ "ppt/slides/slide1.xml": slide("caf&#233; &#x2192; &#99999999;ok") }));
  assert.equal(text, "café → ok");
});

test("pptxSlides rejects damaged or empty files", () => {
  assert.throws(() => pptxSlides(new Uint8Array([1, 2, 3])), /damaged/);
  assert.throws(() => pptxSlides(pptx({ "docProps/app.xml": "<x/>" })), /No slides/);
});
