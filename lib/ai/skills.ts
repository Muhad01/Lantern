import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Skills (spec 05): markdown files in lib/ai/skills/*.md with `name` and `description` front
 * matter. The agent sees only the index and loads a skill's body on demand, which keeps the
 * system prompt small and lets contributors add skills by adding a file.
 */
export type Skill = { name: string; description: string; body: string };

const DIR = path.join(process.cwd(), "lib", "ai", "skills");
let cache: Promise<Map<string, Skill>> | null = null;

function parse(file: string, raw: string): Skill {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(raw);
  const meta: Record<string, string> = {};
  for (const line of (m?.[1] ?? "").split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return {
    name: meta.name || path.basename(file, ".md"),
    description: meta.description || "",
    body: (m?.[2] ?? raw).trim(),
  };
}

export function loadSkills(): Promise<Map<string, Skill>> {
  // Re-read in development so edits to skill files show up without a restart.
  if (cache && process.env.NODE_ENV === "production") return cache;
  cache = (async () => {
    const out = new Map<string, Skill>();
    let files: string[] = [];
    try {
      files = (await readdir(DIR)).filter((f) => f.endsWith(".md"));
    } catch {
      console.warn("[skills] lib/ai/skills not found");
    }
    for (const f of files) {
      const s = parse(f, await readFile(path.join(DIR, f), "utf8"));
      out.set(s.name, s);
    }
    return out;
  })();
  return cache;
}

export async function skillIndex(): Promise<string> {
  const skills = await loadSkills();
  return [...skills.values()].map((s) => `- ${s.name}: ${s.description}`).join("\n");
}
