import { connection } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { normalizeUnits } from "@/lib/courses/syllabus";
import { syncCompletion } from "@/lib/courses/lessons";
import { courseView, ownedCourse } from "@/lib/courses/view";

type Ctx = RouteContext<"/api/courses/[id]">;

/** GET /api/courses/:id: the syllabus preview or the course player (spec 11). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const doc = await ownedCourse(user, (await ctx.params).id);
  return json({ course: await courseView(user, doc) });
});

const Patch = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(600),
    /** The edited syllabus tree (preview: reorder, rename, delete). */
    units: z.array(z.unknown()).min(1).max(20),
    /** "active" creates the course from a draft, or restores an archived one. */
    status: z.enum(["active", "archived"]),
  })
  .partial()
  .strict();

export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const doc = await ownedCourse(user, (await ctx.params).id);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (body.title) set.title = body.title;
  if (body.description !== undefined) set.description = body.description;
  if (body.units) {
    const units = normalizeUnits(body.units, { ownedFiles: new Set(doc.fileIds.map(String)) });
    if (!units.length) throw new HttpError(400, "A course needs at least one unit with a lesson.");
    set.units = units;
  }
  if (body.status) {
    if (doc.status === "generating" || doc.status === "failed") throw new HttpError(409, "The syllabus isn't ready yet.");
    set.status = body.status;
  }
  const { courses } = await collections();
  await courses.updateOne({ _id: doc._id }, { $set: set });
  if (body.units) await syncCompletion({ ...doc, units: set.units as typeof doc.units });
  return json({ ok: true });
});

/** DELETE /api/courses/:id: the course and its progress (sessions and quizzes it made stay in History/Materials). */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const doc = await ownedCourse(user, (await ctx.params).id);
  const c = await collections();
  await c.courseLessons.deleteMany({ courseId: doc._id });
  await c.courses.deleteOne({ _id: doc._id });
  return json({ ok: true });
});
