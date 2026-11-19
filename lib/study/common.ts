import "server-only";
import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, type MaterialDoc, type UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { runText } from "@/lib/ai/generate";
import type { Citation, MaterialKind, MaterialSummary } from "@/lib/shared/study";

/** Short ids for items inside a material (sections, questions, gap rows). */
export const nid = () => randomBytes(5).toString("base64url");

export function parseObjectId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Not found.");
  return new ObjectId(id);
}

/** A material the user owns, optionally of one kind; 404 otherwise. */
export async function ownedMaterial(user: UserDoc, id: string, kind?: MaterialKind | MaterialKind[]) {
  const { materials } = await collections();
  const doc = await materials.findOne({ _id: parseObjectId(id), userId: user._id });
  const kinds = kind ? (Array.isArray(kind) ? kind : [kind]) : null;
  if (!doc || (kinds && !kinds.includes(doc.kind))) throw new HttpError(404, "This material doesn't exist or was deleted.");
  return doc;
}

/** File id → current name, for citations and source chips. */
export async function fileNames(user: UserDoc, ids: (string | ObjectId)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.map(String))].filter((i) => ObjectId.isValid(i));
  if (!uniq.length) return new Map();
  const { files } = await collections();
  const docs = await files
    .find({ _id: { $in: uniq.map((i) => new ObjectId(i)) }, userId: user._id }, { projection: { name: 1 } })
    .toArray();
  return new Map(docs.map((d) => [d._id.toHexString(), d.name]));
}

export function toSummary(doc: MaterialDoc, names: Map<string, string>): MaterialSummary {
  return {
    id: doc._id.toHexString(),
    kind: doc.kind,
    title: doc.title,
    description: doc.description,
    sourceFiles: doc.sourceFileIds
      .map((f) => ({ id: f.toHexString(), name: names.get(f.toHexString()) ?? "" }))
      .filter((f) => f.name),
    count: doc.count,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/** Normalises a model-written citation ({file_id, page}) against the files the user owns. */
export function cite(raw: unknown, owned: Set<string>): Citation | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { file_id?: unknown; fileId?: unknown; page?: unknown };
  const fileId = String(r.file_id ?? r.fileId ?? "");
  const page = Number(r.page);
  if (!owned.has(fileId) || !Number.isInteger(page) || page < 1) return null;
  return { fileId, page };
}

/** Fills `fileName` on every citation found in a JSON value (deep), for display. */
export function nameCitations<T>(value: T, names: Map<string, string>): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.fileId === "string" && typeof o.page === "number" && Object.keys(o).length <= 3)
        return { ...o, fileName: names.get(o.fileId) ?? "file" };
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return walk(value) as T;
}

/** Every file id cited anywhere in a JSON value. */
export function citedFiles(value: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.fileId === "string") out.add(o.fileId);
      Object.values(o).forEach(walk);
    }
  };
  walk(value);
  return [...out];
}

/** The file ids a user owns among `ids`. */
export async function ownedFileIds(user: UserDoc, ids: string[]): Promise<Set<string>> {
  return new Set((await fileNames(user, ids)).keys());
}

/** Pulls the first JSON object/array out of model text (tolerates code fences and prose). */
export function extractJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error("no JSON");
  const open = t[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error("unterminated JSON");
}

/** One model call that must answer with JSON. Retries once on unparsable output. */
export async function generateJson(opts: {
  user: UserDoc;
  task: string;
  instructions: string;
  prompt: string;
  slot?: "main" | "fast";
  maxOutputTokens?: number;
}): Promise<unknown> {
  let last: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await runText({
      user: opts.user,
      slot: opts.slot ?? "main",
      task: opts.task,
      instructions: `${opts.instructions}\nAnswer with JSON only: no prose, no code fences.`,
      prompt: attempt ? `${opts.prompt}\n\nYour last answer wasn't valid JSON. Reply with the JSON only.` : opts.prompt,
      maxOutputTokens: opts.maxOutputTokens ?? 4000,
    });
    try {
      return extractJson(r.text);
    } catch (err) {
      last = err;
    }
  }
  throw new HttpError(502, `The model's answer couldn't be read (${String(last)}). Try again.`);
}

/** Page text of the given citations, to ground a follow-up generation. */
export async function citedText(user: UserDoc, citations: Citation[], max = 12_000): Promise<string> {
  const { pages } = await collections();
  const byFile = new Map<string, Set<number>>();
  for (const c of citations) byFile.set(c.fileId, (byFile.get(c.fileId) ?? new Set()).add(c.page));
  const names = await fileNames(user, [...byFile.keys()]);
  const out: string[] = [];
  let budget = max;
  for (const [fileId, set] of byFile) {
    if (!names.has(fileId)) continue;
    const docs = await pages
      .find({ fileId: new ObjectId(fileId), page: { $in: [...set].slice(0, 8) } }, { projection: { page: 1, text: 1 } })
      .toArray();
    for (const d of docs) {
      if (budget <= 0) break;
      const chunk = d.text.slice(0, Math.min(2500, budget));
      out.push(`[file_id ${fileId} "${names.get(fileId)}" page ${d.page}]\n${chunk}`);
      budget -= chunk.length;
    }
  }
  return out.join("\n\n");
}
