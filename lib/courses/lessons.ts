import "server-only";
import { ObjectId } from "mongodb";
import { collections, type ActivityDoc, type CourseDoc, type CourseLessonDoc, type UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { runText } from "@/lib/ai/generate";
import { citedText, generateJson } from "@/lib/study/common";
import { createQuiz } from "@/lib/study/create";
import { recordStudy } from "@/lib/study/days";
import { LEVEL_LABEL, unitQuizKey, type SyllabusLesson, type SyllabusUnit } from "@/lib/shared/courses";

type Target = { unit: SyllabusUnit; lesson: SyllabusLesson | null; key: string };

/** A syllabus lesson, or a unit's end-of-unit quiz (`unitquiz:<unitId>`). */
export function findTarget(course: CourseDoc, key: string): Target {
  if (key.startsWith("unitquiz:")) {
    const unit = course.units.find((u) => unitQuizKey(u.id) === key);
    if (unit) return { unit, lesson: null, key };
  } else
    for (const unit of course.units) {
      const lesson = unit.lessons.find((l) => l.id === key);
      if (lesson) return { unit, lesson, key };
    }
  throw new HttpError(404, "That lesson isn't in this course anymore.");
}

async function sourceText(user: UserDoc, lesson: SyllabusLesson) {
  const cites = lesson.sources.flatMap((s) => (s.fileId ? (s.pages?.length ? s.pages : [1, 2, 3]).map((page) => ({ fileId: s.fileId!, page })) : []));
  const text = cites.length ? await citedText(user, cites, 12_000) : "";
  const web = lesson.sources.flatMap((s) => (s.web ? [s.web] : []));
  return { text, web };
}

/** Creates the whiteboard or PDF session a lesson opens into (spec 07/08/09). */
async function createLessonSession(user: UserDoc, course: CourseDoc, unit: SyllabusUnit, lesson: SyllabusLesson): Promise<ObjectId> {
  const c = await collections();
  const pdfSource = lesson.kind === "pdf" ? lesson.sources.find((s) => s.fileId) : undefined;
  const file = pdfSource ? await c.files.findOne({ _id: new ObjectId(pdfSource.fileId!), userId: user._id, status: "ready" }) : null;
  const kind: ActivityDoc["type"] = file && (file.kind === "pdf" || file.pdfGridId) ? "pdf" : "whiteboard";
  const keypoints = lesson.objectives.length >= 2 ? lesson.objectives : [...lesson.objectives, `${lesson.title}: worked example and recap`].slice(0, 8);
  const now = new Date();
  const doc: ActivityDoc = {
    _id: new ObjectId(),
    userId: user._id,
    type: kind,
    title: lesson.title.slice(0, 120),
    titleSource: "agent",
    prompt: null,
    fileIds: kind === "pdf" && file ? [file._id] : course.fileIds,
    tool: kind === "whiteboard" ? "whiteboard" : null,
    explanationMode: user.explanationMode ?? "intuitive",
    plan: {
      title: lesson.title,
      description: `${course.title} · ${unit.title}. A ${LEVEL_LABEL[course.level].toLowerCase()} lesson. Objectives: ${lesson.objectives.join("; ")}`,
      tags: [course.title.slice(0, 30), LEVEL_LABEL[course.level], `${lesson.minutes} min`],
      keypoints,
      fileId: kind === "pdf" && file ? file._id : null,
    },
    parentActivityId: null,
    courseId: course._id,
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
  await c.activities.insertOne(doc);
  // Build the full lesson plan now so the session starts quickly.
  void import("@/lib/teach/plan").then((m) => m.ensurePlan(user, doc)).catch(() => {});
  return doc._id;
}

async function writeMarkdown(user: UserDoc, course: CourseDoc, unit: SyllabusUnit, lesson: SyllabusLesson): Promise<string> {
  const src = await sourceText(user, lesson);
  const project = lesson.kind === "project";
  const r = await runText({
    user,
    slot: "main",
    task: project ? "course_project" : "course_reading",
    instructions: [
      `You write ${project ? "a hands-on project brief" : "a short course reading"} for a ${LEVEL_LABEL[course.level].toLowerCase()} learner. Markdown with ## headings; maths in LaTeX ($...$).`,
      project
        ? "Sections: Goal, What you'll build, Steps (numbered, concrete), Deliverables, Self-check rubric (bullets), Stretch ideas."
        : "About 600–1000 words: intuition first, then the precise version, one worked example, a short summary and 3 self-check questions (answers in a collapsed <details> block).",
      src.text ? "Ground it in the source pages and cite them as [filename · p.N]." : "",
      src.web.length ? `Point to these resources for further reading: ${src.web.join("; ")}.` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    prompt: [
      `COURSE: ${course.title} · UNIT: ${unit.title}`,
      `LESSON: ${lesson.title}`,
      `OBJECTIVES: ${lesson.objectives.join("; ")}`,
      `TIME: about ${lesson.minutes} minutes`,
      src.text ? `\nSOURCE PAGES:\n${src.text}` : "",
    ].join("\n"),
    maxOutputTokens: 3500,
  });
  return r.text.trim();
}

async function makeQuiz(user: UserDoc, course: CourseDoc, unit: SyllabusUnit, lesson: SyllabusLesson | null): Promise<ObjectId> {
  const lessons = lesson ? [lesson] : unit.lessons;
  const src = lesson ? await sourceText(user, lesson) : { text: "", web: [] };
  const n = lesson ? 6 : Math.min(15, Math.max(8, unit.lessons.length * 2));
  const out = (await generateJson({
    user,
    task: lesson ? "course_quiz" : "course_unit_quiz",
    instructions: [
      `Write a ${n}-question quiz for a ${LEVEL_LABEL[course.level].toLowerCase()} learner.`,
      'JSON: {"title","description","questions":[{"type":"mcq|multi|tf|short|numeric","prompt","options"?,"answer","tolerance"?,"unit"?,"rubric"?,"explanation","topic"}]}',
      "mcq answer = option index; multi = array of indexes; tf = true/false; numeric = number; short = model answer with a 1–4 point rubric. Mostly mcq, with one or two short answers. Topics = lesson titles.",
    ].join("\n"),
    prompt: [
      `COURSE: ${course.title} · UNIT: ${unit.title}`,
      `COVERS: ${lessons.map((l) => `${l.title} (${l.objectives.join("; ")})`).join(" | ")}`,
      src.text ? `\nSOURCE PAGES:\n${src.text}` : "",
    ].join("\n"),
    maxOutputTokens: 5000,
  })) as Record<string, unknown>;
  const title = lesson ? lesson.title : `${unit.title}: end-of-unit quiz`;
  const r = await createQuiz(user, { ...out, title, description: `${course.title} · ${unit.title}` }, null);
  if ("error" in r) throw new Error(r.error);
  return new ObjectId(r.materialId);
}

/**
 * Spec 11 step 4: lessons are generated on first open. Whiteboard/PDF lessons become a session,
 * readings and projects become Markdown, quizzes become a quiz material.
 */
export async function openLesson(user: UserDoc, course: CourseDoc, key: string): Promise<CourseLessonDoc> {
  const c = await collections();
  const { unit, lesson } = findTarget(course, key);
  const now = new Date();
  await c.courseLessons.updateOne(
    { courseId: course._id, lessonId: key },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        userId: user._id,
        status: "pending",
        sessionId: null,
        materialId: null,
        markdown: null,
        error: null,
        completedAt: null,
        createdAt: now,
      },
      $set: { openedAt: now },
    },
    { upsert: true },
  );
  await c.courses.updateOne({ _id: course._id }, { $set: { lastOpenedAt: now, lastLessonId: key, updatedAt: now } });
  const row = (await c.courseLessons.findOne({ courseId: course._id, lessonId: key }))!;
  if (row.status === "ready") return row;

  try {
    const set: Partial<CourseLessonDoc> = { status: "ready", error: null };
    if (!lesson || lesson.kind === "quiz") set.materialId = await makeQuiz(user, course, unit, lesson);
    else if (lesson.kind === "whiteboard" || lesson.kind === "pdf") set.sessionId = await createLessonSession(user, course, unit, lesson);
    else set.markdown = await writeMarkdown(user, course, unit, lesson);
    await c.courseLessons.updateOne({ _id: row._id }, { $set: set });
    return { ...row, ...set };
  } catch (err) {
    const error = err instanceof Error ? err.message : "This lesson couldn't be prepared.";
    await c.courseLessons.updateOne({ _id: row._id }, { $set: { status: "failed", error } });
    throw new HttpError(502, `${error} Try again.`);
  }
}

/** Marks a lesson done (or not); the course is complete when every lesson is. */
export async function setComplete(user: UserDoc, course: CourseDoc, key: string, done: boolean) {
  const c = await collections();
  const { lesson } = findTarget(course, key);
  const now = new Date();
  const prev = await c.courseLessons.findOneAndUpdate(
    { courseId: course._id, lessonId: key },
    {
      $set: { completedAt: done ? now : null },
      $setOnInsert: {
        _id: new ObjectId(),
        userId: user._id,
        status: "pending",
        sessionId: null,
        materialId: null,
        markdown: null,
        error: null,
        openedAt: null,
        createdAt: now,
      },
    },
    { upsert: true, returnDocument: "before" },
  );
  if (done && !prev?.completedAt) await recordStudy(user._id, { minutes: lesson?.minutes ?? 15, sessions: 1 });
  await syncCompletion(course);
}

/** Sets or clears the course's completedAt from its lessons. */
export async function syncCompletion(course: CourseDoc) {
  const c = await collections();
  const ids = course.units.flatMap((u) => u.lessons.map((l) => l.id));
  const done = await c.courseLessons.countDocuments({ courseId: course._id, lessonId: { $in: ids }, completedAt: { $ne: null } });
  const complete = ids.length > 0 && done === ids.length;
  if (complete !== Boolean(course.completedAt))
    await c.courses.updateOne({ _id: course._id }, { $set: { completedAt: complete ? new Date() : null } });
}

/** Quiz lessons count as done once the learner has submitted the quiz. */
export async function autoCompleteQuizzes(course: CourseDoc) {
  const c = await collections();
  const open = await c.courseLessons.find({ courseId: course._id, materialId: { $ne: null }, completedAt: null }).toArray();
  if (!open.length) return false;
  const attempted = await c.quizAttempts.distinct("quizId", { quizId: { $in: open.map((o) => o.materialId!) } });
  const set = new Set(attempted.map(String));
  const finished = open.filter((o) => set.has(String(o.materialId)));
  if (!finished.length) return false;
  await c.courseLessons.updateMany({ _id: { $in: finished.map((f) => f._id) } }, { $set: { completedAt: new Date() } });
  await syncCompletion(course);
  return true;
}
