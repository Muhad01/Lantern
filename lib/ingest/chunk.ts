/** ~800 tokens per chunk (≈4 characters per token), 15% overlap, never crossing a page (spec 06). */
const TARGET = 3200;
const OVERLAP = Math.round(TARGET * 0.15);

export function chunkPage(text: string): string[] {
  const t = text.trim();
  if (!t) return [];
  if (t.length <= TARGET) return [t];
  const out: string[] = [];
  let start = 0;
  while (start < t.length) {
    let end = Math.min(t.length, start + TARGET);
    if (end < t.length) {
      // Prefer breaking at a paragraph, then a sentence, then a space.
      const window = t.slice(start + TARGET * 0.6, end);
      const cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf(" "));
      if (cut > 0) end = start + Math.round(TARGET * 0.6) + cut + 1;
    }
    out.push(t.slice(start, end).trim());
    if (end >= t.length) break;
    start = Math.max(end - OVERLAP, start + 1);
  }
  return out.filter(Boolean);
}

export const estimateTokens = (s: string) => Math.ceil(s.length / 4);
