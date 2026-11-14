import { BlendMode, PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import type { BoardCommand, Rect } from "../shared/teach";

export type Mark = BoardCommand & { page: number; rects: Rect[] };

const COLORS = {
  yellow: rgb(1, 0.87, 0.35),
  green: rgb(0.62, 0.9, 0.62),
  blue: rgb(0.66, 0.82, 1),
  pen: rgb(0.83, 0.23, 0.2),
  penGreen: rgb(0.16, 0.6, 0.35),
  ink: rgb(0.16, 0.2, 0.45),
  accent: rgb(0.95, 0.66, 0.23),
};

/** Standard PDF fonts only cover Latin-1; swap or drop what they can't draw. */
export function winAnsi(s: string) {
  return s
    .replace(/[→⟶]/g, "->")
    .replace(/[←⟵]/g, "<-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[•·]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of winAnsi(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/**
 * Maps a normalised rect (0–1 from the top-left of the page as displayed) to PDF user space,
 * taking the crop box and page rotation into account.
 */
function toPdf(box: { x: number; y: number; width: number; height: number }, rot: number, r: Rect) {
  const map = (u: number, v: number) => {
    switch (rot) {
      case 90:
        return { x: box.x + v * box.width, y: box.y + u * box.height };
      case 180:
        return { x: box.x + (1 - u) * box.width, y: box.y + v * box.height };
      case 270:
        return { x: box.x + (1 - v) * box.width, y: box.y + (1 - u) * box.height };
      default:
        return { x: box.x + u * box.width, y: box.y + (1 - v) * box.height };
    }
  };
  const a = map(r.x, r.y);
  const b = map(r.x + r.w, r.y + r.h);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/**
 * Draws session marks into a PDF (spec 08 annotated export): highlights, underlines, circles and
 * margin notes (pages with notes get a wider right margin, like on screen). Pure: no database.
 */
export async function drawMarks(doc: PDFDocument, byPage: Map<number, Mark[]>, hand: boolean) {
  const font = await doc.embedFont(hand ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica);
  for (const [n, marks] of byPage) {
    if (n < 1 || n > doc.getPageCount()) continue;
    const page = doc.getPage(n - 1);
    const upright = page.getRotation().angle % 360 === 0;
    // Measured before the margin is added, so marks map onto the original page area.
    const box = page.getCropBox();
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const notes = marks.filter((m) => m.cmd === "margin_note");
    const marginW = Math.round(box.width * 0.36);
    if (notes.length && upright) {
      const media = page.getMediaBox();
      page.setMediaBox(media.x, media.y, media.width + marginW, media.height);
      page.setCropBox(box.x, box.y, box.width + marginW, box.height);
    }

    for (const m of marks) {
      const rects = m.rects!.map((r) => toPdf(box, rot, r));
      if (m.cmd === "highlight") {
        for (const r of rects)
          page.drawRectangle({
            x: r.x - 1,
            y: r.y - 1,
            width: r.w + 2,
            height: r.h + 2,
            color: COLORS[(m.color as "yellow" | "green" | "blue") ?? "yellow"] ?? COLORS.yellow,
            opacity: 0.45,
            blendMode: BlendMode.Multiply,
          });
      } else if (m.cmd === "underline") {
        for (const r of rects)
          page.drawLine({
            start: { x: r.x, y: r.y - 1.5 },
            end: { x: r.x + r.w, y: r.y - 1 },
            thickness: 1.6,
            color: COLORS.penGreen,
          });
      } else if (m.cmd === "circle") {
        const r = rects[0];
        page.drawEllipse({
          x: r.x + r.w / 2,
          y: r.y + r.h / 2,
          xScale: r.w / 2 + 10,
          yScale: r.h / 2 + 8,
          borderColor: COLORS.pen,
          borderWidth: 1.8,
        });
      }
    }

    // Margin notes stacked down the new margin, each with a connector to its anchor.
    let bottom = Infinity;
    const size = Math.max(9, Math.min(13, box.width / 55));
    for (const m of notes) {
      const anchor = toPdf(box, rot, m.rects![0]);
      const width = upright ? marginW - 24 : Math.min(180, box.width * 0.3);
      const lines = wrap(m.text ?? "", font, size, width);
      const lineH = size * 1.3;
      let top = anchor.y + anchor.h + 4;
      if (top > bottom - 8) top = bottom - 8;
      const x = upright
        ? box.x + box.width + 16
        : Math.min(anchor.x + anchor.w + 8, box.x + box.width - width);
      lines.forEach((l, i) =>
        page.drawText(l, { x, y: top - size - i * lineH, size, font, color: COLORS.ink }),
      );
      bottom = top - lines.length * lineH;
      if (upright) {
        const ax = anchor.x + anchor.w + 2;
        const ay = anchor.y + anchor.h / 2;
        const tx = x - 4;
        const ty = top - size / 2;
        const mid = (ax + tx) / 2;
        // drawSvgPath uses a y-down coordinate system from its origin.
        const H = box.y + box.height;
        page.drawSvgPath(`M ${ax} ${H - ay} C ${mid} ${H - ay}, ${mid} ${H - ty}, ${tx} ${H - ty}`, {
          x: 0,
          y: H,
          borderColor: COLORS.accent,
          borderWidth: 1.4,
        });
        page.drawCircle({ x: ax, y: ay, size: 2.2, color: COLORS.accent });
      }
    }
  }
}
