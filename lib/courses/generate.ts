import "server-only";
import { collections, type CourseDoc, type UserDoc } from "@/lib/server/db";
import { generateJson } from "@/lib/study/common";
import { GOAL_LABEL, LEVEL_LABEL, STYLE_LABEL, type SyllabusUnit } from "@/lib/shared/courses";
import { normalizeUnits } from "./syllabus";

const SHAPE = `{"title","description","units":[{"title","summary","lessons":[{"title","kind":"whiteboard|pdf|reading|quiz|project","objectives":["..."],"minutes":20,"sources":[{"file_id":"…","pages":[3,4]} or {"web":"a well-known free resource"}]}]}]}`;

const KIND_RULES = [
  "Lesson kinds: whiteboard = a spoken lesson drawn on a board (explaining ideas); pdf = a walkthrough of pages of one of the learner's files (only when a file covers it; give file_id and pages); reading = a short written reading; quiz = a practice quiz on the unit so far; project = a hands-on task.",
  "Each lesson: 1–3 concrete objectives starting with a verb, realistic minutes (10–40; projects up to 90).",
];

async function fileContext(user: UserDoc, course: CourseDoc): Promise<string> {
  if (!course.fileIds.length) return "";
  const { files } = await collections();
  const docs = await files.find({ _id: { $in: course.fileIds }, userId: user._id, status: "ready" }).toArray();
  return docs
    .map((f) => {
      const outline = (f.summary?.outline ?? []).slice(0, 40).map((o) => `  - p.${o.page} ${o.title}`).join("\n");
      return `FILE ${f.name} (file_id ${f._id.toHexString()}, ${f.pageCount ?? "?"} pages)\n${(f.summary?.doc ?? "").slice(0, 1200)}\n${outline}`;
    })
    .join("\n\n");
}

function learnerLine(c: CourseDoc) {
  const weeks = c.version === "semester" ? 12 : c.version === "exam-prep" ? 3 : 6;
  return [
    `Level: ${LEVEL_LABEL[c.level]}. Goal: ${GOAL_LABEL[c.goal]}. Preferred style: ${STYLE_LABEL[c.style]}.`,
    `Time: about ${c.hoursPerWeek} h/week for roughly ${weeks} weeks, so aim for about ${Math.round(c.hoursPerWeek * weeks)} hours of lessons in total.`,
  ].join(" ");
}

/**
 * Spec 11 step 2: topic (+ files, level, goal, time, style) → a syllabus of units and lessons.
 * Runs after the "create" request returns; the preview polls until it's ready.
 */
export async function generateSyllabus(user: UserDoc, courseId: CourseDoc["_id"]): Promise<void> {
  const c = await collections();
  const course = await c.courses.findOne({ _id: courseId, userId: user._id });
  if (!course) return;
  try {
    const files = await fileContext(user, course);
    const out = (await generateJson({
      user,
      task: "course_syllabus",
      instructions: [
        "You design structured courses for one learner. Order units from foundations to applications; each unit has 3–6 lessons and ends with a quiz lesson.",
        ...KIND_RULES,
        "Follow the preferred style: more whiteboard lessons, more readings, or more quizzes and projects.",
        "When the learner's files cover a lesson, cite them in sources with file_id and pages; otherwise suggest one well-known free web resource.",
        `Return JSON: ${SHAPE}`,
      ].join("\n"),
      prompt: [`TOPIC: ${course.topic}`, learnerLine(course), files ? `\nTHE LEARNER'S FILES:\n${files}` : ""].join("\n"),
      maxOutputTokens: 8000,
    })) as { title?: string; description?: string; units?: unknown };
    const owned = new Set(course.fileIds.map((f) => f.toHexString()));
    const units = normalizeUnits(out.units, { ownedFiles: owned });
    if (!units.length) throw new Error("The syllabus came back empty.");
    await c.courses.updateOne(
      { _id: course._id },
      {
        $set: {
          title: (typeof out.title === "string" && out.title.trim().slice(0, 120)) || course.title,
          description: typeof out.description === "string" ? out.description.trim().slice(0, 600) : "",
          units,
          status: "draft",
          error: null,
          updatedAt: new Date(),
        },
      },
    );
  } catch (err) {
    console.error("[courses] syllabus generation failed", err);
    await c.courses.updateOne(
      { _id: course._id },
      {
        $set: {
          status: "failed",
          error: err instanceof Error ? err.message : "The syllabus couldn't be generated.",
          updatedAt: new Date(),
        },
      },
    );
  }
}

/** "Regenerate unit" in the preview: a fresh take on one unit, keeping the rest. */
export async function regenerateUnit(user: UserDoc, course: CourseDoc, unitId: string, hint: string): Promise<SyllabusUnit> {
  const idx = course.units.findIndex((u) => u.id === unitId);
  const unit = course.units[idx];
  const files = await fileContext(user, course);
  const out = (await generateJson({
    user,
    task: "course_unit",
    instructions: [
      "You redesign one unit of a course. Keep it consistent with the other units (no overlap), 3–6 lessons, ending with a quiz lesson.",
      ...KIND_RULES,
      `Return JSON for ONE unit: {"title","summary","lessons":[...]} with lessons shaped as in ${SHAPE}`,
    ].join("\n"),
    prompt: [
      `COURSE: ${course.title} (topic: ${course.topic})`,
      learnerLine(course),
      `OTHER UNITS: ${course.units.filter((u) => u.id !== unitId).map((u) => u.title).join("; ")}`,
      `UNIT TO REDO (#${idx + 1}): ${unit.title}: ${unit.lessons.map((l) => l.title).join("; ")}`,
      hint ? `LEARNER'S REQUEST: ${hint}` : "",
      files ? `\nFILES:\n${files}` : "",
    ].join("\n"),
    maxOutputTokens: 3000,
  })) as Record<string, unknown>;
  const owned = new Set(course.fileIds.map((f) => f.toHexString()));
  const [fresh] = normalizeUnits([{ ...out, id: unit.id }], { ownedFiles: owned, idPrefix: `${unit.id}-r` });
  if (!fresh) throw new Error("The new unit came back empty. Try again.");
  return fresh;
}
