import "server-only";
import { ObjectId } from "mongodb";
import { collections, type CourseDoc, type UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { lessonCount, type CourseSummary, type CourseView, type LessonState } from "@/lib/shared/courses";
import { autoCompleteQuizzes } from "./lessons";

export async function ownedCourse(user: UserDoc, id: string): Promise<CourseDoc> {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "This course doesn't exist or was deleted.");
  const { courses } = await collections();
  const doc = await courses.findOne({ _id: new ObjectId(id), userId: user._id });
  if (!doc) throw new HttpError(404, "This course doesn't exist or was deleted.");
  return doc;
}

export function toSummary(d: CourseDoc, completed: number): CourseSummary {
  const total = lessonCount(d.units);
  return {
    id: d._id.toHexString(),
    title: d.title,
    description: d.description,
    level: d.level,
    cover: d.cover,
    status: d.status,
    source: d.source,
    lessons: total,
    completed: Math.min(completed, total),
    progress: total ? Math.round((Math.min(completed, total) / total) * 100) : 0,
    lastOpenedAt: d.lastOpenedAt?.toISOString() ?? null,
    createdAt: d.createdAt.toISOString(),
    completedAt: d.completedAt?.toISOString() ?? null,
  };
}

/** Completed syllabus lessons per course (end-of-unit quizzes don't count toward progress). */
export async function completedCounts(docs: CourseDoc[]): Promise<Map<string, number>> {
  if (!docs.length) return new Map();
  const { courseLessons } = await collections();
  const rows = await courseLessons
    .find({ courseId: { $in: docs.map((d) => d._id) }, completedAt: { $ne: null } }, { projection: { courseId: 1, lessonId: 1 } })
    .toArray();
  const valid = new Map(docs.map((d) => [d._id.toHexString(), new Set(d.units.flatMap((u) => u.lessons.map((l) => l.id)))]));
  const out = new Map<string, number>();
  for (const r of rows) {
    const id = r.courseId.toHexString();
    if (valid.get(id)?.has(r.lessonId)) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export async function courseView(user: UserDoc, doc: CourseDoc): Promise<CourseView> {
  const c = await collections();
  if (doc.status === "active" && (await autoCompleteQuizzes(doc)))
    doc = (await c.courses.findOne({ _id: doc._id })) ?? doc;
  const rows = await c.courseLessons.find({ courseId: doc._id }).toArray();
  const lessons_: Record<string, LessonState> = {};
  for (const r of rows)
    lessons_[r.lessonId] = {
      status: r.status,
      completedAt: r.completedAt?.toISOString() ?? null,
      sessionId: r.sessionId?.toHexString() ?? null,
      materialId: r.materialId?.toHexString() ?? null,
      markdown: r.markdown,
    };
  const ids = new Set(doc.units.flatMap((u) => u.lessons.map((l) => l.id)));
  const completed = rows.filter((r) => r.completedAt && ids.has(r.lessonId)).length;
  const files = doc.fileIds.length
    ? await c.files.find({ _id: { $in: doc.fileIds }, userId: user._id }, { projection: { name: 1 } }).toArray()
    : [];

  let rating: CourseView["rating"] = null;
  if (doc.templateId) {
    const unitDone = doc.units.some((u) => u.lessons.every((l) => lessons_[l.id]?.completedAt));
    const mine = await c.courseRatings.findOne({ templateId: doc.templateId, userId: user._id });
    rating = { canRate: unitDone, mine: mine ? { stars: mine.stars, review: mine.review } : null };
  }

  return {
    ...toSummary(doc, completed),
    goal: doc.goal,
    style: doc.style,
    hoursPerWeek: doc.hoursPerWeek,
    error: doc.error,
    templateId: doc.templateId,
    units: doc.units,
    lessons_,
    lastLessonId: doc.lastLessonId,
    files: files.map((f) => ({ id: f._id.toHexString(), name: f.name })),
    rating,
  };
}
