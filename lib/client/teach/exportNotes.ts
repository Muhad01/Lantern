"use client";

/** One captured whiteboard page. */
export type BoardShot = { dataUrl: string; width: number; height: number };

/**
 * Renders a whiteboard page node to a JPG (spec 09 "Export whiteboard notes"), at its full
 * scroll height so nothing below the fold is cut off.
 */
export async function captureBoard(node: HTMLElement): Promise<BoardShot> {
  const { toJpeg } = await import("html-to-image");
  const width = Math.max(node.scrollWidth, node.clientWidth);
  const height = Math.max(node.scrollHeight, node.clientHeight);
  const board = node.closest(".tb-wb") ?? node;
  const background = getComputedStyle(board).backgroundColor || "#ffffff";
  const dataUrl = await toJpeg(node, {
    quality: 0.92,
    pixelRatio: Math.min(2, window.devicePixelRatio || 1) * 1.5,
    backgroundColor: background,
    width,
    height,
    style: { overflow: "visible", height: `${height}px` },
    // Live UI over the board (Follow tutor, skeletons) stays out of the notes.
    filter: (n) => !(n instanceof HTMLElement && n.dataset.noExport !== undefined),
  });
  return { dataUrl, width, height };
}

const dataUrlBytes = (u: string) => {
  const bin = atob(u.slice(u.indexOf(",") + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export const safeName = (s: string) =>
  s
    .replace(/[\/\\:*?"<>|\0]+/g, " ")
    .trim()
    .slice(0, 100) || "whiteboard";

/** One JPG for a single page; a ZIP of JPGs for several. */
export async function downloadJpgs(shots: BoardShot[], pages: number[], base: string) {
  if (shots.length === 1) {
    save(new Blob([dataUrlBytes(shots[0].dataUrl)], { type: "image/jpeg" }), `${base} - page ${pages[0]}.jpg`);
    return;
  }
  const { zipSync } = await import("fflate");
  const files: Record<string, Uint8Array> = {};
  shots.forEach((s, i) => (files[`${base} - page ${pages[i]}.jpg`] = dataUrlBytes(s.dataUrl)));
  save(new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" }), `${base} - notes.zip`);
}

/** A PDF with one PDF page per board page, each sized to its board. */
export async function downloadPdf(shots: BoardShot[], base: string) {
  const { jsPDF } = await import("jspdf");
  let doc: InstanceType<typeof jsPDF> | null = null;
  for (const s of shots) {
    const fmt: [number, number] = [s.width, s.height];
    const orientation = s.width > s.height ? "landscape" : "portrait";
    if (!doc) doc = new jsPDF({ unit: "px", format: fmt, orientation, hotfixes: ["px_scaling"], compress: true });
    else doc.addPage(fmt, orientation);
    doc.addImage(s.dataUrl, "JPEG", 0, 0, s.width, s.height);
  }
  doc?.save(`${base} - notes.pdf`);
}
