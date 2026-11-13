import "server-only";
import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";

type WordBox = { t: string; x: number; y: number; w: number; h: number };

const workers = new Map<string, Promise<Worker>>();
let queue: Promise<unknown> = Promise.resolve();

/** Spec 15 §1b: Tesseract language data for the learner's language, added to English. */
const TESSERACT: Record<string, string> = {
  ur: "urd",
  hi: "hin",
  es: "spa",
  de: "deu",
  fr: "fra",
  ja: "jpn",
  ko: "kor",
  "zh-Hans": "chi_sim",
  "zh-Hant": "chi_tra",
};
export const tesseractLang = (language: string) => (TESSERACT[language] ? `eng+${TESSERACT[language]}` : "eng");

function getWorker(lang = "eng") {
  let w = workers.get(lang);
  if (!w) {
    w = createWorker(lang, 1, {
      // Language data (~10 MB each) downloads once from the tesseract.js CDN and is cached here.
      cachePath: process.env.MODELS_CACHE_DIR
        ? path.join(process.env.MODELS_CACHE_DIR, "tesseract")
        : path.join(process.cwd(), ".cache", "tesseract"),
    });
    workers.set(lang, w);
    w.catch(() => workers.delete(lang));
  }
  return w;
}

/** Plain text of a scanned page with Tesseract (spec 15: the free OCR when no AI provider can read images). */
export async function ocrText(png: Buffer, lang = "eng"): Promise<string> {
  const run = queue.then(async () => {
    const w = await getWorker(lang);
    const { data } = await w.recognize(png);
    return data.text ?? "";
  });
  queue = run.catch(() => {});
  return run;
}

/** PNG width/height from its header. */
function pngSize(png: Buffer) {
  return { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
}

/**
 * Word boxes for a scanned page (spec 08 edge case): Tesseract.js finds where each word sits so
 * highlights can land on scanned slides too. The page text itself still comes from the vision
 * model, which reads layouts better; phrase matching is fuzzy, so small OCR differences are fine.
 * Runs one page at a time. Returns [] if OCR isn't available.
 */
export async function ocrWordBoxes(png: Buffer, lang = "eng"): Promise<WordBox[]> {
  const run = queue.then(async () => {
    try {
      const w = await getWorker(lang);
      const { w: W, h: H } = pngSize(png);
      const { data } = await w.recognize(png, {}, { blocks: true, text: false });
      const out: WordBox[] = [];
      for (const b of data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines)
            for (const word of l.words) {
              if (word.confidence < 40 || !word.text.trim()) continue;
              const { x0, y0, x1, y1 } = word.bbox;
              out.push({ t: word.text, x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H });
            }
      return out;
    } catch (err) {
      console.warn("[ingest] word boxes for a scanned page failed", err);
      return [];
    }
  });
  queue = run.catch(() => {});
  return run;
}
