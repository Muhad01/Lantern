import { after, connection } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, type CourseDoc } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId } from "@/lib/server/activities";
import { coverFor, GOALS, LEVELS, STYLES } from "@/lib/shared/courses";
import { generateSyllabus } from "@/lib/courses/generate";
import { completedCounts, toSummary } from "@/lib/courses/view";

/** GET /api/courses: the learner's shelf (spec 11 Your Courses), newest activity first. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { courses } = await collections();
  const docs = await courses.find({ userId: user._id }).sort({ updatedAt: -1 }).limit(200).toArray();
  const done = await completedCounts(docs);
  return json({ courses: docs.map((d) => toSummary(d, done.get(d._id.toHexString()) ?? 0)) });
});

const Create = z.object({
  topic: z.string().trim().min(2, "Enter a topic for your course.").max(300),
  level: z.enum(LEVELS),
  version: z.enum(["self-study", "exam-prep", "semester"]).default("self-study"),
  hoursPerWeek: z.number().int().min(1).max(40),
  goal: z.enum(GOALS),
  style: z.enum(STYLES),
  fileIds: z.array(z.string().length(24)).max(20).default([]),
});

/**
 * POST /api/courses: Craft Courses (spec 11). Saves the request and generates the syllabus
 * after responding; the preview page shows progress until it's ready to edit.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Create);
  await rateLimit(`coursecreate:${user._id.toHexString()}`, 20, 60 * 60, "That's a lot of courses for one hour. Try again later.");
  const { courses, files } = await collections();
  const fileIds = [...new Set(body.fileIds)].map(parseId);
  if (fileIds.length && (await files.countDocuments({ _id: { $in: fileIds }, userId: user._id })) !== fileIds.length)
    throw new HttpError(400, "One of the attached files is no longer available.");
  const now = new Date();
  const title = body.topic.length > 80 ? `${body.topic.slice(0, 77)}…` : body.topic;
  const doc: CourseDoc = {
    _id: new ObjectId(),
    userId: user._id,
    title: title[0].toUpperCase() + title.slice(1),
    description: "",
    topic: body.topic,
    level: body.level,
    version: body.version,
    goal: body.goal,
    style: body.style,
    hoursPerWeek: body.hoursPerWeek,
    cover: coverFor(body.topic),
    units: [],
    fileIds,
    source: "generated",
    templateId: null,
    status: "generating",
    error: null,
    lastOpenedAt: now,
    lastLessonId: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await courses.insertOne(doc);
  after(() => generateSyllabus(user, doc._id));
  return json({ id: doc._id.toHexString() }, 201);
});
