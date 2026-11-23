import "server-only";
import type { LmsConnection, LmsFile, LmsProvider } from "./types";

const MAX_DOWNLOAD = (Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB) || 100) * 1024 * 1024;

export class LmsError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Canvas base URL, normalised and restricted to https (tokens must never go over plain http). */
export function normaliseCanvasUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new LmsError("Enter your school's Canvas address, e.g. https://school.instructure.com");
  }
  if (url.protocol !== "https:") throw new LmsError("Canvas must be reached over https.");
  return url.origin;
}

async function call<T>(c: LmsConnection, path: string): Promise<T> {
  const res = await fetch(`${c.baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${c.token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 401)
    throw new LmsError("Canvas rejected the access token. Generate a new one and reconnect.", 401);
  if (res.status === 403)
    throw new LmsError("Canvas didn't allow access to that (your teacher may have hidden it).", 403);
  if (!res.ok) throw new LmsError(`Canvas returned an error (${res.status}).`, 502);
  return (await res.json()) as T;
}

/** Follows Canvas pagination (Link: rel="next"), up to `max` items. */
async function paged<T>(c: LmsConnection, path: string, max = 500): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = `${c.baseUrl}${path}${path.includes("?") ? "&" : "?"}per_page=100`;
  while (next && out.length < max) {
    const res: Response = await fetch(next, {
      headers: { Authorization: `Bearer ${c.token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    if (res.status === 401)
      throw new LmsError("Canvas rejected the access token. Generate a new one and reconnect.", 401);
    if (!res.ok) throw new LmsError(`Canvas returned an error (${res.status}).`, 502);
    out.push(...((await res.json()) as T[]));
    const link = res.headers.get("link") ?? "";
    next = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1] ?? null;
    // Only follow links back to the same Canvas host (the token goes with them).
    if (next && new URL(next).origin !== c.baseUrl) next = null;
  }
  return out;
}

type CanvasFile = { id: number; display_name: string; size: number; "content-type": string; url: string };

/** Canvas LMS (reference implementation of the LMS plugin interface). */
export const canvas: LmsProvider = {
  id: "canvas",
  name: "Canvas",

  async verify(c) {
    const me = await call<{ name?: string; short_name?: string }>(c, "/api/v1/users/self");
    return { accountName: me.short_name || me.name || "Canvas account" };
  },

  async courses(c) {
    const list = await paged<{
      id: number;
      name?: string;
      course_code?: string;
      access_restricted_by_date?: boolean;
    }>(c, "/api/v1/courses?enrollment_state=active");
    return list
      .filter((x) => x.name && !x.access_restricted_by_date)
      .map((x) => ({ id: String(x.id), name: x.name!, code: x.course_code ?? null }));
  },

  async files(c, courseId) {
    const id = encodeURIComponent(courseId);
    // Modules first (how most teachers organise files); fall back to the course Files area.
    const out: LmsFile[] = [];
    const seen = new Set<string>();
    try {
      const modules = await paged<{
        name: string;
        items?: { type: string; content_id?: number; title: string }[];
      }>(c, `/api/v1/courses/${id}/modules?include[]=items`);
      for (const m of modules) {
        for (const it of m.items ?? []) {
          if (it.type !== "File" || !it.content_id || seen.has(String(it.content_id))) continue;
          seen.add(String(it.content_id));
          out.push({
            id: String(it.content_id),
            name: it.title,
            size: null,
            contentType: null,
            group: m.name,
          });
        }
      }
    } catch (err) {
      if (err instanceof LmsError && err.status === 401) throw err;
    }
    try {
      const files = await paged<CanvasFile>(c, `/api/v1/courses/${id}/files`);
      for (const f of files) {
        const existing = out.find((o) => o.id === String(f.id));
        if (existing) {
          existing.size = f.size;
          existing.contentType = f["content-type"];
          existing.name = f.display_name;
        } else {
          out.push({
            id: String(f.id),
            name: f.display_name,
            size: f.size,
            contentType: f["content-type"],
            group: "Files",
          });
        }
      }
    } catch (err) {
      // Students often can't list the Files area; module items are enough.
      if (err instanceof LmsError && err.status === 401) throw err;
    }
    return out;
  },

  async download(c, fileId) {
    const meta = await call<CanvasFile>(c, `/api/v1/files/${encodeURIComponent(fileId)}`);
    if (meta.size > MAX_DOWNLOAD) throw new LmsError(`"${meta.display_name}" is over the upload limit.`);
    // Canvas file URLs are pre-signed download links (often on a different host).
    const res = await fetch(meta.url, { signal: AbortSignal.timeout(120_000), redirect: "follow" });
    if (!res.ok) throw new LmsError(`Couldn't download "${meta.display_name}" from Canvas.`, 502);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_DOWNLOAD) throw new LmsError(`"${meta.display_name}" is over the upload limit.`);
    return { name: meta.display_name, bytes, contentType: meta["content-type"] };
  },

  async assignments(c, courseId) {
    const list = await paged<{ id: number; name: string; due_at: string | null; html_url: string }>(
      c,
      `/api/v1/courses/${encodeURIComponent(courseId)}/assignments?bucket=upcoming`,
      200,
    );
    return list.map((a) => ({ id: String(a.id), courseId, name: a.name, dueAt: a.due_at, url: a.html_url }));
  },
};
