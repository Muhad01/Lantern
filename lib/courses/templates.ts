import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { collections } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import {
  CATEGORIES,
  COVER_COLORS,
  COVER_MOTIFS,
  coverFor,
  LEVELS,
  courseMinutes,
  lessonCount,
  type Category,
  type CourseTemplate,
  type Level,
  type TemplateCard,
} from "@/lib/shared/courses";
import { normalizeUnits } from "./syllabus";

type Raw = Record<string, unknown>;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Validates one template JSON (bundled or from a registry). Returns null when unusable. */
export function parseTemplate(raw: unknown, official: boolean): CourseTemplate | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Raw;
  const id = str(o.id, 80)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-");
  const title = str(o.title, 120);
  const units = normalizeUnits(o.units, { idPrefix: `${id}-` });
  if (!id || !title || !units.length) return null;
  const c = (o.cover ?? {}) as Raw;
  const cover =
    COVER_COLORS.includes(c.color as never) && COVER_MOTIFS.includes(c.motif as never)
      ? { color: c.color as (typeof COVER_COLORS)[number], motif: c.motif as (typeof COVER_MOTIFS)[number] }
      : coverFor(title);
  return {
    id: official ? id : `community-${id.replace(/^community-/, "")}`,
    title,
    description: str(o.description, 400),
    category: (CATEGORIES.includes(o.category as Category) ? o.category : "Exam Prep") as Category,
    level: (LEVELS.includes(o.level as Level) ? o.level : "beginner") as Level,
    publisher: str(o.publisher, 80) || (official ? "Lantern" : "Community"),
    // Only the bundled catalog can claim to be verified.
    verified: official && o.verified !== false,
    official,
    featured: official && o.featured === true,
    cover,
    hours: Math.max(1, Math.round(Number(o.hours) || courseMinutes(units) / 60)),
    units,
  };
}

let bundled: Promise<CourseTemplate[]> | null = null;
let remote: { at: number; items: CourseTemplate[] } | null = null;

async function readCatalog(file: string, official: boolean): Promise<CourseTemplate[]> {
  try {
    const raw = JSON.parse(await readFile(path.join(process.cwd(), "config", "courses", file), "utf8"));
    return (Array.isArray(raw) ? raw : []).map((t) => parseTemplate(t, official)).filter((t): t is CourseTemplate => Boolean(t));
  } catch (err) {
    console.warn(`[courses] couldn't read config/courses/${file}`, err);
    return [];
  }
}

/** Community templates from COURSE_REGISTRY_URL, cached for an hour; failures fall back to the cache. */
async function registry(): Promise<CourseTemplate[]> {
  const url = env.courseRegistryUrl;
  if (!url) return [];
  if (remote && Date.now() - remote.at < 3_600_000) return remote.items;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as unknown;
    const items = (Array.isArray(raw) ? raw : [])
      .slice(0, 500)
      .map((t) => parseTemplate(t, false))
      .filter((t): t is CourseTemplate => Boolean(t));
    remote = { at: Date.now(), items };
  } catch (err) {
    console.warn("[courses] community registry unavailable", err);
    remote = { at: Date.now() - 3_000_000, items: remote?.items ?? [] }; // retry in ~10 min
  }
  return remote.items;
}

/** Every template: the bundled official + community JSON, then the remote registry. */
export async function allTemplates(): Promise<CourseTemplate[]> {
  if (!bundled || process.env.NODE_ENV !== "production")
    bundled = Promise.all([readCatalog("official.json", true), readCatalog("community.json", false)]).then((x) => x.flat());
  const seen = new Set<string>();
  return [...(await bundled), ...(await registry())].filter((t) => !seen.has(t.id) && Boolean(seen.add(t.id)));
}

export async function findTemplate(id: string): Promise<CourseTemplate | null> {
  return (await allTemplates()).find((t) => t.id === id) ?? null;
}

/** Live stats from this instance: learners who added it, and ratings. No invented numbers. */
export async function templateStats(ids: string[]) {
  const c = await collections();
  const [enrolled, ratings] = await Promise.all([
    c.courses
      .aggregate<{ _id: string; n: number }>([{ $match: { templateId: { $in: ids } } }, { $group: { _id: "$templateId", n: { $sum: 1 } } }])
      .toArray(),
    c.courseRatings
      .aggregate<{ _id: string; avg: number; n: number }>([
        { $match: { templateId: { $in: ids } } },
        { $group: { _id: "$templateId", avg: { $avg: "$stars" }, n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const e = new Map(enrolled.map((x) => [x._id, x.n]));
  const r = new Map(ratings.map((x) => [x._id, x]));
  return (id: string) => ({
    enrolled: e.get(id) ?? 0,
    rating: r.get(id) ? Math.round(r.get(id)!.avg * 10) / 10 : null,
    ratings: r.get(id)?.n ?? 0,
  });
}

export function toCard(t: CourseTemplate, stats: ReturnType<Awaited<ReturnType<typeof templateStats>>>): TemplateCard {
  const { units, ...rest } = t;
  return { ...rest, lessonCount: lessonCount(units), ...stats };
}
