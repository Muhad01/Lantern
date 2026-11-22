import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, requireUser } from "@/lib/server/http";
import { ownedCourse } from "@/lib/courses/view";

/** POST /api/courses/:id/reset: "Reset progress" (lessons already generated are kept). */
export const POST = handler(async (req, ctx: RouteContext<"/api/courses/[id]/reset">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const doc = await ownedCourse(user, (await ctx.params).id);
  const c = await collections();
  await c.courseLessons.updateMany({ courseId: doc._id }, { $set: { completedAt: null } });
  await c.courses.updateOne({ _id: doc._id }, { $set: { completedAt: null, lastLessonId: null, updatedAt: new Date() } });
  return json({ ok: true });
});
