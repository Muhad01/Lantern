import "server-only";
import type { FileSummaryDoc, UserDoc } from "@/lib/server/db";
import { runText } from "@/lib/ai/generate";
import { NoProviderError } from "@/lib/ai/router";

const MAX_SECTIONS = 40;
const SECTION_CHARS = 10_000;

/** Up to `budget` characters sampled evenly across the pages, so long sections stay in context. */
function sample(pages: { page: number; text: string }[], budget: number) {
  const per = Math.max(300, Math.floor(budget / Math.max(1, pages.length)));
  return pages.map((p) => `[p.${p.page}] ${p.text.slice(0, per)}`).join("\n\n");
}

function parseJson<T>(raw: string): T | null {
  const m = /\{[\s\S]*\}/.exec(raw);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as T;
  } catch {
    return null;
  }
}

/**
 * Hierarchical summary for long-file digestion (spec 06): sections of pages → whole document, plus
 * outline and key terms, with the fast model. Returns null when no AI provider is connected
 * (the file is still searchable; only the overview is missing).
 */
export async function summarizeFile(
  user: UserDoc,
  name: string,
  pages: { page: number; label: string; text: string }[],
  pdfOutline: { title: string; page: number }[],
  onProgress: (done: number, total: number) => Promise<void>,
): Promise<FileSummaryDoc | null> {
  const withText = pages.filter((p) => p.text.trim());
  if (!withText.length) return null;
  const size = Math.max(6, Math.ceil(pages.length / MAX_SECTIONS));
  const groups: (typeof pages)[] = [];
  for (let i = 0; i < pages.length; i += size) groups.push(pages.slice(i, i + size));

  const sections: FileSummaryDoc["sections"] = [];
  try {
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const text = sample(
        g.filter((p) => p.text.trim()),
        SECTION_CHARS,
      );
      if (!text.trim()) continue;
      const r = await runText({
        user,
        slot: "fast",
        task: "ingest-summary",
        activityId: null,
        maxOutputTokens: 300,
        prompt: `Summarise this part of "${name}" (pages ${g[0].label}–${g[g.length - 1].label}) for a student.\nReply exactly as:\nTITLE: <a 2–6 word section title>\nSUMMARY: <2–4 sentences>\n\n${text}`,
      });
      const title =
        /TITLE:\s*(.+)/i.exec(r.text)?.[1]?.trim() ?? `Pages ${g[0].label}–${g[g.length - 1].label}`;
      const summary = /SUMMARY:\s*([\s\S]+)/i.exec(r.text)?.[1]?.trim() ?? r.text.trim();
      sections.push({
        from: g[0].page,
        to: g[g.length - 1].page,
        title: title.slice(0, 120),
        summary: summary.slice(0, 1200),
      });
      await onProgress(i + 1, groups.length + 1);
    }

    const overview = await runText({
      user,
      slot: "fast",
      task: "ingest-summary",
      activityId: null,
      maxOutputTokens: 900,
      prompt: `These are section summaries of "${name}" (${pages.length} pages).\n\n${sections
        .map((s) => `Pages ${s.from}–${s.to} · ${s.title}: ${s.summary}`)
        .join(
          "\n",
        )}\n\nReturn JSON only: {"summary": "<one paragraph overview>", "keyTerms": ["up to 15 key terms"], "outline": [{"title": "<heading>", "page": <first page number>}]}`,
    });
    const parsed = parseJson<{
      summary?: string;
      keyTerms?: string[];
      outline?: { title: string; page: number }[];
    }>(overview.text);
    await onProgress(groups.length + 1, groups.length + 1);
    return {
      doc: (parsed?.summary ?? overview.text).slice(0, 3000),
      sections,
      outline: pdfOutline.length
        ? pdfOutline
        : (parsed?.outline ?? sections.map((s) => ({ title: s.title, page: s.from })))
            .filter((o) => o && typeof o.title === "string" && Number.isFinite(o.page))
            .slice(0, 80),
      keyTerms: (parsed?.keyTerms ?? []).filter((k) => typeof k === "string").slice(0, 20),
    };
  } catch (err) {
    if (err instanceof NoProviderError) return null;
    // Summaries are a bonus: keep whatever sections we got rather than failing the file.
    console.warn("[ingest] summary stopped early:", err instanceof Error ? err.message : err);
    return sections.length
      ? {
          doc: "",
          sections,
          outline: pdfOutline.length ? pdfOutline : sections.map((s) => ({ title: s.title, page: s.from })),
          keyTerms: [],
        }
      : null;
  }
}
