import "server-only";
import type { ObjectId } from "mongodb";
import { collections, type ActivityDoc, type SessionStateDoc, type UserDoc } from "@/lib/server/db";
import { hybridSearch } from "@/lib/ingest/search";
import { runText } from "@/lib/ai/generate";
import { DEFAULT_SESSION_SETTINGS, type Keypoint, type LessonPlan } from "@/lib/shared/teach";

/** The structured plan, if the session has one already. */
export function planOf(a: ActivityDoc): LessonPlan {
  const p = a.plan;
  return {
    title: p?.title ?? a.title,
    description: p?.description ?? "",
    tags: p?.tags ?? [],
    keypoints:
      p?.points ?? (p?.keypoints ?? []).map((t, i) => ({ id: `k${i + 1}`, title: t, goal: "", sources: [] })),
    learnerContext: p?.learnerContext ?? "",
    thinPages: p?.thinPages ?? [],
    scope: p?.scope ?? null,
  };
}

export function initialState(plan: LessonPlan, kind: ActivityDoc["type"]): SessionStateDoc {
  const first = plan.keypoints[0];
  return {
    status: "planned",
    cursor: { keypoint: 0, page: kind === "pdf" ? (first?.sources[0]?.pages[0] ?? 1) : null },
    keypoints: Object.fromEntries(plan.keypoints.map((k, i) => [k.id, i === 0 ? "active" : "pending"])),
    settings: DEFAULT_SESSION_SETTINGS,
    turn: 0,
    seq: 0,
    pendingCheck: null,
    startedAt: null,
    lastActiveAt: null,
  };
}

/**
 * Fills in the lesson plan (spec 07 "generated at session creation"): keypoint ids, the pages
 * each keypoint is taught from (hybrid search over the file), goals and the learner context.
 * Runs once, the first time the session is opened; later calls return the stored plan.
 */
export async function ensurePlan(user: UserDoc, a: ActivityDoc): Promise<ActivityDoc> {
  if (a.plan?.points && a.session) return a;
  const c = await collections();
  const base = planOf(a);
  const fileId = a.plan?.fileId ?? null;
  const file = fileId ? await c.files.findOne({ _id: fileId, userId: user._id }) : null;
  const parent = a.parentActivityId
    ? await c.activities.findOne({ _id: a.parentActivityId, userId: user._id })
    : null;
  // Whiteboard lessons draw on the conversation's files, or (course lessons) their own.
  const contextFiles: ObjectId[] = file ? [file._id] : (parent?.fileIds ?? a.fileIds ?? []);

  const [paged, extras] = await Promise.all([
    file && a.type === "pdf"
      ? pdfPagePlan(user, base.keypoints, file._id, file.pageCount ?? 0)
      : findSources(user, base.keypoints, contextFiles, file?.pageCount ?? null, Boolean(file)).then(
          (sources) => ({ order: base.keypoints.map((_, i) => i), sources, thin: [] as number[] }),
        ),
    goalsAndContext(user, a, base, parent),
  ]);

  // PDF keypoints follow the document's order; ids are renumbered to match.
  const points: Keypoint[] = paged.order.map((orig, i) => ({
    ...base.keypoints[orig],
    id: `k${i + 1}`,
    goal: base.keypoints[orig].goal || extras?.goals[orig] || "",
    sources: paged.sources[i] ?? [],
  }));
  const plan = { ...base, keypoints: points, learnerContext: extras?.learnerContext ?? "" };
  const session = a.session ?? initialState(plan, a.type);
  if (a.type === "pdf" && !a.session) session.cursor.page = points[0]?.sources[0]?.pages[0] ?? 1;

  // Two openers can race (pre-generation and the first visit): only the first one sets the state.
  await c.activities.updateOne(
    { _id: a._id, userId: user._id, "plan.points": { $exists: false } },
    {
      $set: {
        "plan.points": points,
        "plan.learnerContext": plan.learnerContext,
        "plan.thinPages": paged.thin,
        "plan.scope": null,
      },
    },
  );
  await c.activities.updateOne(
    { _id: a._id, userId: user._id, session: { $exists: false } },
    { $set: { session } },
  );
  return (await c.activities.findOne({ _id: a._id, userId: user._id })) ?? a;
}

/**
 * Spec 08 page plan: every page of the PDF in order, grouped into the keypoints. Each keypoint
 * is anchored at the page that best matches it (hybrid search); keypoints are put in document
 * order and own the pages from their anchor up to the next one. Thin pages (title, blank,
 * references) are left out of the walk and covered in a sentence if the learner lands on them.
 */
async function pdfPagePlan(
  user: UserDoc,
  keypoints: Keypoint[],
  fileId: ObjectId,
  pageCount: number,
): Promise<{ order: number[]; sources: Keypoint["sources"][]; thin: number[] }> {
  const c = await collections();
  const n = keypoints.length;
  const total = Math.max(pageCount, 1);
  const docs = await c.pages
    .find({ fileId }, { projection: { page: 1, text: 1 } })
    .sort({ page: 1 })
    .toArray();
  const words = new Map(docs.map((d) => [d.page, (d.text.match(/\S+/g) ?? []).length]));
  const thin = docs.filter((d) => (words.get(d.page) ?? 0) < 12).map((d) => d.page);
  const thinSet = new Set(thin);

  const evenStart = (i: number) => Math.floor((i * total) / n) + 1;
  const anchors = await Promise.all(
    keypoints.map(async (k, i) => {
      try {
        const hits = await hybridSearch(user, k.title, { fileIds: [fileId] }, 5);
        const best = hits.find((h) => !thinSet.has(h.page)) ?? hits[0];
        if (best) return best.page;
      } catch {
        // not indexed: use the even split below
      }
      return evenStart(i);
    }),
  );
  // Document order; ties keep the agent's order.
  const order = keypoints.map((_, i) => i).sort((a, b) => anchors[a] - anchors[b] || a - b);
  const fileKey = fileId.toHexString();
  const sources = order.map((orig, j) => {
    const from = j === 0 ? 1 : anchors[orig];
    const nextAnchor = j + 1 < order.length ? anchors[order[j + 1]] : total + 1;
    const to = Math.max(from, nextAnchor - 1);
    const range = Array.from({ length: to - from + 1 }, (_, k) => from + k);
    const pages = range.filter((p) => !thinSet.has(p));
    return [{ fileId: fileKey, pages: pages.length ? pages : range.slice(0, 1) }];
  });
  return { order, sources, thin };
}

async function findSources(
  user: UserDoc,
  keypoints: Keypoint[],
  fileIds: ObjectId[],
  pageCount: number | null,
  isPdf: boolean,
): Promise<Keypoint["sources"][]> {
  const n = keypoints.length;
  // Even split of the document as a fallback: keypoint i covers its share of the pages.
  const even = (i: number) => {
    if (!pageCount) return [];
    const from = Math.floor((i * pageCount) / n) + 1;
    const to = Math.max(from, Math.floor(((i + 1) * pageCount) / n));
    return Array.from({ length: Math.min(to - from + 1, 6) }, (_, k) => from + k);
  };
  if (!fileIds.length) return keypoints.map(() => []);
  return Promise.all(
    keypoints.map(async (k, i) => {
      try {
        const hits = await hybridSearch(user, k.title, { fileIds }, 6);
        const byFile = new Map<string, number[]>();
        for (const h of hits) {
          const pages = byFile.get(h.fileId) ?? [];
          if (!pages.includes(h.page) && pages.length < 4) pages.push(h.page);
          byFile.set(h.fileId, pages);
        }
        const out = [...byFile].map(([fileId, pages]) => ({ fileId, pages: pages.sort((a, b) => a - b) }));
        if (out.length) return out.slice(0, 2);
      } catch {
        // Not indexed yet / no embeddings: fall through to the even split.
      }
      return isPdf ? [{ fileId: fileIds[0].toHexString(), pages: even(i) }] : [];
    }),
  );
}

async function goalsAndContext(
  user: UserDoc,
  a: ActivityDoc,
  plan: LessonPlan,
  parent: ActivityDoc | null,
): Promise<{ goals: string[]; learnerContext: string } | null> {
  const c = await collections();
  const recent = parent
    ? await c.messages
        .find({ activityId: parent._id, role: "user" })
        .sort({ createdAt: -1 })
        .limit(4)
        .toArray()
    : [];
  const said = recent
    .reverse()
    .map((m) =>
      m.parts
        .filter((p) => p.type === "text")
        .map((p) => (p as { text: string }).text)
        .join(" "),
    )
    .filter(Boolean)
    .join("\n");
  try {
    const r = await runText({
      user,
      slot: "fast",
      task: "lesson-plan",
      activityId: a._id,
      maxOutputTokens: 600,
      instructions:
        'You plan tutoring sessions. Reply with JSON only: {"goals": string[], "learnerContext": string}. One goal per keypoint, in order: what the learner should be able to do afterwards, max 12 words. learnerContext: one sentence about the learner\'s situation from what they said (empty string if nothing is known).',
      prompt: `Lesson: ${plan.title}\n${plan.description}\nKeypoints:\n${plan.keypoints
        .map((k, i) => `${i + 1}. ${k.title}`)
        .join("\n")}\n\nWhat the learner said before:\n${said || "(nothing)"}`,
    });
    const m = /\{[\s\S]*\}/.exec(r.text);
    if (!m) return null;
    const j = JSON.parse(m[0]) as { goals?: unknown; learnerContext?: unknown };
    return {
      goals: Array.isArray(j.goals) ? j.goals.map((g) => String(g).slice(0, 160)) : [],
      learnerContext: typeof j.learnerContext === "string" ? j.learnerContext.slice(0, 300) : "",
    };
  } catch {
    return null;
  }
}
