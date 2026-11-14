import type { Rect } from "@/lib/shared/teach";

type Word = { t: string; x: number; y: number; w: number; h: number };

/** Lowercase, accents and punctuation removed: "Two-way" → "twoway", "inter-" + "action" join up. */
function norm(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Approximate substring match (Sellers' algorithm): the cheapest edit-distance alignment of
 * `pat` anywhere in `text`. Returns [start, end) in `text`.
 */
function fuzzyFind(
  text: string,
  pat: string,
  maxErr: number,
): { start: number; end: number; cost: number } | null {
  const m = pat.length;
  let cost = new Array<number>(m + 1);
  let start = new Array<number>(m + 1);
  for (let i = 0; i <= m; i++) {
    cost[i] = i;
    start[i] = 0;
  }
  let best: { start: number; end: number; cost: number } | null = null;
  for (let j = 1; j <= text.length; j++) {
    const nc = new Array<number>(m + 1);
    const ns = new Array<number>(m + 1);
    nc[0] = 0; // free start anywhere
    ns[0] = j;
    const ch = text[j - 1];
    for (let i = 1; i <= m; i++) {
      const sub = cost[i - 1] + (pat[i - 1] === ch ? 0 : 1);
      const del = cost[i] + 1; // extra char in text
      const ins = nc[i - 1] + 1; // char missing from text
      if (sub <= del && sub <= ins) {
        nc[i] = sub;
        ns[i] = start[i - 1];
      } else if (del <= ins) {
        nc[i] = del;
        ns[i] = start[i];
      } else {
        nc[i] = ins;
        ns[i] = ns[i - 1];
      }
    }
    if (nc[m] <= maxErr && (!best || nc[m] < best.cost)) best = { start: ns[m], end: j, cost: nc[m] };
    cost = nc;
    start = ns;
  }
  return best;
}

/**
 * Resolves a phrase the tutor quoted to word boxes on a page (spec 07 "Phrase → coordinates").
 * Tolerant of line breaks, hyphenation, punctuation and a few typos (≤ 15% of characters).
 * Returns one rect per text line, or null when it can't be found.
 */
export function resolvePhrase(words: Word[] | undefined, phrase: string): Rect[] | null {
  if (!words?.length) return null;
  const pat = norm(phrase);
  if (pat.length < 2) return null;

  // Concatenate normalised words, remembering which word each character came from.
  let text = "";
  const owner: number[] = [];
  words.forEach((w, i) => {
    const n = norm(w.t);
    text += n;
    for (let k = 0; k < n.length; k++) owner.push(i);
  });
  if (!text) return null;

  let range: { start: number; end: number } | null = null;
  const exact = text.indexOf(pat);
  if (exact >= 0) range = { start: exact, end: exact + pat.length };
  else if (pat.length <= 600) range = fuzzyFind(text, pat, Math.max(1, Math.floor(pat.length * 0.15)));
  if (!range || range.end <= range.start) return null;

  const first = owner[range.start];
  const last = owner[range.end - 1];
  const picked = words.slice(first, last + 1);
  return linesOf(picked);
}

/** Groups word boxes into lines and returns each line's bounding box. */
export function linesOf(picked: Word[]): Rect[] {
  const lines: Word[][] = [];
  for (const w of picked) {
    const line = lines.find((l) => {
      const ref = l[l.length - 1];
      const mid = w.y + w.h / 2;
      return mid > ref.y - ref.h * 0.2 && mid < ref.y + ref.h * 1.2;
    });
    if (line) line.push(w);
    else lines.push([w]);
  }
  return lines.map((l) => {
    const x = Math.min(...l.map((w) => w.x));
    const y = Math.min(...l.map((w) => w.y));
    const r = Math.max(...l.map((w) => w.x + w.w));
    const b = Math.max(...l.map((w) => w.y + w.h));
    return { x, y, w: r - x, h: b - y };
  });
}

/** Union of rects (for circles and note anchors). */
export function unionRect(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const r = Math.max(...rects.map((q) => q.x + q.w));
  const b = Math.max(...rects.map((q) => q.y + q.h));
  return { x, y, w: r - x, h: b - y };
}
