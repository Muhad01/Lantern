import "server-only";

export type ExtractedPage = {
  text: string;
  words: { t: string; x: number; y: number; w: number; h: number }[];
  width: number;
  height: number;
};

const canvasImport = () => import("@napi-rs/canvas");
type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };

/** unpdf's types omit destroy(); it frees PDF.js workers and memory. */
const close = (doc: unknown) => (doc as { destroy?: () => Promise<void> }).destroy?.();

async function open(bytes: Uint8Array) {
  const { getDocumentProxy } = await import("unpdf");
  // Copy: PDF.js may transfer (detach) the buffer it's given.
  return getDocumentProxy(new Uint8Array(bytes));
}

export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const doc = await open(bytes);
  const n = doc.numPages;
  await close(doc);
  return n;
}

/**
 * Text + word boxes per page (spec 06: "Word bounding boxes are essential"). Boxes are split from
 * PDF.js text items proportionally by character count and normalised to 0–1 from the top-left.
 */
export async function extractPdf(
  bytes: Uint8Array,
  maxPages: number,
  onPage: (done: number, total: number) => Promise<void> | void,
): Promise<{ pages: ExtractedPage[]; total: number; outline: { title: string; page: number }[] }> {
  const doc = await open(bytes);
  const total = doc.numPages;
  if (total > maxPages) {
    await close(doc);
    throw new IngestError(`Over the page limit: ${total} pages (the limit is ${maxPages}).`);
  }
  const pages: ExtractedPage[] = [];
  for (let n = 1; n <= total; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const words: ExtractedPage["words"] = [];
    let text = "";
    for (const raw of content.items as TextItem[]) {
      if (typeof raw.str !== "string") continue;
      text += raw.str + (raw.hasEOL ? "\n" : " ");
      const str = raw.str;
      if (!str.trim()) continue;
      const [, , , d, e, f] = raw.transform;
      const h = Math.abs(raw.height || d || 10);
      const perChar = str.length ? raw.width / str.length : 0;
      let offset = 0;
      for (const part of str.split(/(\s+)/)) {
        if (part.trim()) {
          words.push({
            t: part,
            x: round((e + offset * perChar) / vp.width),
            y: round((vp.height - f - h) / vp.height),
            w: round((part.length * perChar) / vp.width),
            h: round(h / vp.height),
          });
        }
        offset += part.length;
      }
    }
    pages.push({
      text: text
        .replace(/[ \t]+\n/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .trim(),
      words,
      width: vp.width,
      height: vp.height,
    });
    page.cleanup();
    await onPage(n, total);
  }

  let outline: { title: string; page: number }[] = [];
  try {
    const items = (await doc.getOutline()) ?? [];
    for (const it of items.slice(0, 80)) {
      let pageNo = 0;
      try {
        const dest = typeof it.dest === "string" ? await doc.getDestination(it.dest) : it.dest;
        if (dest?.[0]) pageNo = (await doc.getPageIndex(dest[0])) + 1;
      } catch {}
      if (it.title?.trim() && pageNo) outline.push({ title: it.title.trim().slice(0, 140), page: pageNo });
    }
  } catch {
    outline = [];
  }
  await close(doc);
  return { pages, total, outline };
}

const round = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000;

/** Renders one page to PNG at the given pixel width. */
export async function renderPage(bytes: Uint8Array, page: number, width: number): Promise<Buffer> {
  const { renderPageAsImage } = await import("unpdf");
  const doc = await open(bytes);
  const p = await doc.getPage(page);
  const scale = width / p.getViewport({ scale: 1 }).width;
  await close(doc);
  const png = await renderPageAsImage(new Uint8Array(bytes), page, { canvasImport, scale });
  return Buffer.from(png);
}

/** An expected, user-explainable failure (shown on the file's red chip). */
export class IngestError extends Error {}
