import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";
import { LESSON_KIND_LABEL, unitQuizKey } from "@/lib/shared/courses";
import { completedCounts } from "@/lib/courses/view";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, n: number) => {
  const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
};

/**
 * GET /api/courses/overview?week=YYYY-MM-DD (a Monday): the Your Courses right column (spec 11):
 * study days of that week and "pick up where you left off".
 */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const q = req.nextUrl.searchParams.get("week");
  const start = q && DATE.test(q) ? q : addDays(new Date().toISOString().slice(0, 10), -((new Date().getUTCDay() + 6) % 7));
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const c = await collections();
  const rows = await c.studyDays.find({ userId: user._id, date: { $in: dates } }).toArray();
  const by = new Map(rows.map((r) => [r.date, r]));
  const days = dates.map((date) => ({ date, minutes: by.get(date)?.minutes ?? 0, sessions: by.get(date)?.sessions ?? 0 }));

  // Last lesson opened in an active course that isn't finished.
  const course = await c.courses.findOne(
    { userId: user._id, status: "active", completedAt: null, lastOpenedAt: { $ne: null } },
    { sort: { lastOpenedAt: -1 } },
  );
  let resume = null;
  if (course) {
    const done = new Set(
      (await c.courseLessons.find({ courseId: course._id, completedAt: { $ne: null } }, { projection: { lessonId: 1 } }).toArray()).map(
        (r) => r.lessonId,
      ),
    );
    const all = course.units.flatMap((u) => u.lessons.map((l) => ({ u, l })));
    const last = course.lastLessonId ? all.find((x) => x.l.id === course.lastLessonId || unitQuizKey(x.u.id) === course.lastLessonId) : null;
    // The last opened lesson if unfinished, else the next unfinished one.
    const pick = last && !done.has(last.l.id) ? last : (all.find((x) => !done.has(x.l.id)) ?? null);
    const progress = (await completedCounts([course])).get(course._id.toHexString()) ?? 0;
    if (pick)
      resume = {
        courseId: course._id.toHexString(),
        courseTitle: course.title,
        cover: course.cover,
        unitTitle: pick.u.title,
        lessonId: pick.l.id,
        lessonTitle: pick.l.title,
        kind: LESSON_KIND_LABEL[pick.l.kind],
        minutes: pick.l.minutes,
        progress: all.length ? Math.round((progress / all.length) * 100) : 0,
      };
  }
  return json({
    week: { start, days, sessions: days.reduce((s, d) => s + d.sessions, 0), minutes: days.reduce((s, d) => s + d.minutes, 0) },
    resume,
  });
});
