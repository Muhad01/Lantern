import "server-only";
import type { FileDoc } from "./db";
import { collections } from "./db";

export type PageText = { page: number; label: string; text: string };

/**
 * Pages of an ingested file (spec 06). Returns `{ status }` when the file isn't ready yet so the
 * agent can say so instead of guessing.
 */
export async function filePages(
  file: FileDoc,
  pages?: number[],
): Promise<
  { ok: true; pages: PageText[]; total: number } | { ok: false; status: string; error?: string | null }
> {
  if (file.status !== "ready") {
    return {
      ok: false,
      status: file.status === "failed" ? "failed" : "processing",
      error: file.error ?? null,
    };
  }
  const c = await collections();
  const filter = { fileId: file._id, ...(pages?.length ? { page: { $in: pages } } : {}) };
  const docs = await c.pages
    .find(filter, { projection: { page: 1, label: 1, text: 1 } })
    .sort({ page: 1 })
    .limit(pages?.length ? pages.length : 40)
    .toArray();
  return {
    ok: true,
    pages: docs.map((d) => ({ page: d.page, label: d.label, text: d.text })),
    total: file.pageCount ?? docs.length,
  };
}
