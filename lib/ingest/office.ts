import "server-only";
import { strFromU8, unzipSync } from "fflate";
import { IngestError } from "./pdf";

/** A numeric entity's character; out-of-range code points are dropped instead of throwing. */
const codePoint = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "");

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&amp;/g, "&");

/** Paragraph text from DrawingML: <a:p> paragraphs of <a:t> runs. */
function drawingText(xml: string): string {
  return (xml.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) ?? [])
    .map((p) => (p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map((t) => decode(t.slice(5, -6))).join(""))
    .filter((l) => l.trim())
    .join("\n");
}

/**
 * PPTX without LibreOffice: slide text (and speaker notes) straight from the XML, one page per
 * slide. No thumbnails or word boxes in this mode.
 */
export function pptxSlides(bytes: Uint8Array): string[] {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(bytes, { filter: (f) => /^ppt\/(slides|notesSlides)\/\w+\.xml$/.test(f.name) });
  } catch {
    throw new IngestError("This PowerPoint file looks damaged and couldn't be opened.");
  }
  const num = (name: string) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0);
  const slides = Object.keys(zip)
    .filter((n) => n.startsWith("ppt/slides/slide"))
    .sort((a, b) => num(a) - num(b));
  if (!slides.length) throw new IngestError("No slides found in this PowerPoint file.");
  return slides.map((name) => {
    const text = drawingText(strFromU8(zip[name]));
    const notesXml = zip[`ppt/notesSlides/notesSlide${num(name)}.xml`];
    const notes = notesXml ? drawingText(strFromU8(notesXml)).replace(/^\d+$/m, "").trim() : "";
    return notes ? `${text}\n\nSpeaker notes: ${notes}` : text;
  });
}

/**
 * DOCX without LibreOffice: text via mammoth, split into ~3,500-character "pages" at paragraph
 * boundaries (Word documents have no fixed pages), so citations still point somewhere useful.
 */
export async function docxPages(bytes: Buffer): Promise<string[]> {
  const mammoth = await import("mammoth");
  let text: string;
  try {
    text = (await mammoth.extractRawText({ buffer: bytes })).value;
  } catch {
    throw new IngestError("This Word document looks damaged and couldn't be opened.");
  }
  const paras = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const pages: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > 3500) {
      pages.push(cur);
      cur = "";
    }
    cur += (cur ? "\n\n" : "") + p;
  }
  if (cur) pages.push(cur);
  return pages.length ? pages : [""];
}
