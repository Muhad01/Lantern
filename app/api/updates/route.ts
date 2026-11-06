import { connection } from "next/server";
import { json } from "@/lib/server/http";
import { readChangelog } from "@/lib/server/changelog";

type Update = { version: string; title: string; url: string | null; source: "github" | "changelog" };
let cached: { at: number; value: Update | null } | null = null;

/** "owner/repo" from NEXT_PUBLIC_REPO_URL when it points at GitHub. */
function githubRepo(): string | null {
  const m = (process.env.NEXT_PUBLIC_REPO_URL || "").match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
  return m ? m[1] : null;
}

/**
 * GET /api/updates: the "Project updates" card (spec 02): the latest GitHub release when the
 * repo is configured, otherwise the newest CHANGELOG.md entry. Cached for an hour.
 */
export async function GET() {
  await connection();
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return json({ update: cached.value });

  let value: Update | null = null;
  const repo = githubRepo();
  if (repo) {
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "lantern-app" },
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (res.ok) {
        const r = (await res.json()) as { tag_name: string; name?: string; html_url: string };
        value = { version: r.tag_name, title: r.name || r.tag_name, url: r.html_url, source: "github" };
      }
    } catch {}
  }
  if (!value) {
    const [latest] = await readChangelog();
    if (latest) {
      const firstLine =
        latest.body
          .split("\n")
          .find((l) => l.startsWith("- "))
          ?.slice(2) ?? "";
      value = { version: latest.version, title: firstLine, url: null, source: "changelog" };
    }
  }
  cached = { at: Date.now(), value };
  return json({ update: value });
}
