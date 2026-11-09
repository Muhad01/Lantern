// Project links, set at build time via NEXT_PUBLIC_* env vars (see .env.example).
const repo = (process.env.NEXT_PUBLIC_REPO_URL || "").replace(/\/+$/, "");

export const LINKS = {
  repo: repo || null,
  docs: process.env.NEXT_PUBLIC_DOCS_URL || (repo ? `${repo}#readme` : null),
  issues: repo ? `${repo}/issues` : null,
};

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0";

/** Prefilled "new issue" URL on GitHub, or null when no repo is configured. */
export function newIssueUrl(title: string, body: string, label?: string): string | null {
  if (!repo || !/github\.com\//.test(repo)) return null;
  const params = new URLSearchParams({ title, body });
  if (label) params.set("labels", label);
  return `${repo}/issues/new?${params}`;
}
