import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { collections, type CourseDoc } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { findTemplate, templateStats, toCard } from "@/lib/courses/templates";

type Ctx = RouteContext<"/api/marketplace/[id]">;

/** GET /api/marketplace/:id: the course preview page (cover, syllabus, hours, reviews). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const t = await findTemplate((await ctx.params).id);
  if (!t) throw new HttpError(404, "This course isn't in the marketplace anymore.");
  const c = await collections();
  const [stats, reviews, mine] = await Promise.all([
    templateStats([t.id]),
    c.courseRatings.find({ templateId: t.id, review: { $ne: null } }).sort({ createdAt: -1 }).limit(20).toArray(),
    c.courses.findOne({ userId: user._id, templateId: t.id }, { projection: { _id: 1 } }),
  ]);
  const names = reviews.length
    ? await c.users.find({ _id: { $in: reviews.map((r) => r.userId) } }, { projection: { fullName: 1 } }).toArray()
    : [];
  const first = new Map(names.map((u) => [u._id.toHexString(), u.fullName.split(" ")[0] || "A learner"]));
  return json({
    template: { ...toCard(t, stats(t.id)), units: t.units },
    reviews: reviews.map((r) => ({
      stars: r.stars,
      review: r.review,
      by: first.get(r.userId.toHexString()) ?? "A learner",
      createdAt: r.createdAt.toISOString(),
    })),
    myCourseId: mine?._id.toHexString() ?? null,
  });
});

/**
 * POST /api/marketplace/:id: "Add to my courses". Copies the template's syllabus into a new
 * course; its lessons generate on first open with the learner's own provider.
 */
export const POST = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`courseadd:${user._id.toHexString()}`, 30, 60 * 60);
  const t = await findTemplate((await ctx.params).id);
  if (!t) throw new HttpError(404, "This course isn't in the marketplace anymore.");
  const c = await collections();
  const existing = await c.courses.findOne({ userId: user._id, templateId: t.id });
  if (existing) return json({ id: existing._id.toHexString(), existing: true });
  const now = new Date();
  const doc: CourseDoc = {
    _id: new ObjectId(),
    userId: user._id,
    title: t.title,
    description: t.description,
    topic: t.title,
    level: t.level,
    version: "self-study",
    goal: t.category === "Exam Prep" ? "exam" : "curiosity",
    style: "whiteboard",
    hoursPerWeek: Math.max(1, Math.min(10, Math.round(t.hours / 4))),
    cover: t.cover,
    units: t.units,
    fileIds: [],
    source: "marketplace",
    templateId: t.id,
    status: "active",
    error: null,
    lastOpenedAt: now,
    lastLessonId: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await c.courses.insertOne(doc);
  return json({ id: doc._id.toHexString(), existing: false }, 201);
});
