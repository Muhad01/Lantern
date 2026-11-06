import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ChangelogEntry } from "@/lib/shared/me";

/** Parses CHANGELOG.md ("## [1.2.3] - 2026-01-31" headings), newest first. */
export async function readChangelog(): Promise<ChangelogEntry[]> {
  let text = "";
  try {
    text = await readFile(path.join(process.cwd(), "CHANGELOG.md"), "utf8");
  } catch {
    return [];
  }
  const entries: ChangelogEntry[] = [];
  const re = /^## \[?v?([^\]\s]+)\]?(?:\s*[-–]\s*(\S+))?\s*$/gm;
  const heads = [...text.matchAll(re)];
  heads.forEach((m, i) => {
    const start = m.index! + m[0].length;
    const end = i + 1 < heads.length ? heads[i + 1].index! : text.length;
    entries.push({ version: m[1], date: m[2] ?? null, body: text.slice(start, end).trim() });
  });
  return entries;
}
