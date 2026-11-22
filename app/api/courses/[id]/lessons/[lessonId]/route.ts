import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { openLesson, setComplete } from "@/lib/courses/lessons";
import { ownedCourse } from "@/lib/courses/view";

type Ctx = RouteContext<"/api/courses/[id]/lessons/[lessonId]">;

/**
 * POST /api/courses/:id/lessons/:lessonId: open a lesson. The first open generates it (spec 11
 * "lessons are generated lazily"): a whiteboard/PDF session, a reading, a project or a quiz.
 */
export const POST = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  await readJson(req, z.object({}).passthrough());
  await rateLimit(`lessonopen:${user._id.toHexString()}`, 60, 60 * 10);
  const { id, lessonId } = await ctx.params;
  const course = await ownedCourse(user, id);
  if (course.status !== "active" && course.status !== "archived") throw new HttpError(409, "Create the course first.");
  const row = await openLesson(user, course, decodeURIComponent(lessonId));
  return json({
    lesson: {
      status: row.status,
      completedAt: row.completedAt?.toISOString() ?? null,
      sessionId: row.sessionId?.toHexString() ?? null,
      materialId: row.materialId?.toHexString() ?? null,
      markdown: row.markdown,
    },
  });
});

/** PATCH /api/courses/:id/lessons/:lessonId {done}: tick a lesson off (or undo). */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const { done } = await readJson(req, z.object({ done: z.boolean() }));
  const { id, lessonId } = await ctx.params;
  const course = await ownedCourse(user, id);
  await setComplete(user, course, decodeURIComponent(lessonId), done);
  const { courses } = await collections();
  await courses.updateOne({ _id: course._id }, { $set: { updatedAt: new Date() } });
  return json({ ok: true });
});
