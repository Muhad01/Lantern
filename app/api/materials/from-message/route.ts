import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { messageText } from "@/lib/shared/chat";
import { createNote } from "@/lib/study/create";

const Body = z.object({
  messageId: z.string().length(24),
  kind: z.enum(["summary", "notes", "practice_questions"]),
  title: z.string().trim().max(120).optional(),
});

const LABEL = { summary: "Summary", notes: "Study notes", practice_questions: "Practice questions" };

/** POST /api/materials/from-message: "Save as… Summary / Study notes / Practice questions" (spec 10 §9). */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  if (!ObjectId.isValid(body.messageId)) throw new HttpError(404, "That message no longer exists.");
  const { messages, activities } = await collections();
  const m = await messages.findOne({ _id: new ObjectId(body.messageId), userId: user._id, role: "assistant" });
  if (!m) throw new HttpError(404, "That message no longer exists.");
  const text = messageText(m);
  if (!text) throw new HttpError(400, "That answer has no text to save.");
  const a = await activities.findOne({ _id: m.activityId, userId: user._id }, { projection: { title: 1, fileIds: 1 } });
  const title = body.title || `${LABEL[body.kind]}: ${a?.title ?? "Lumi's answer"}`;
  const r = await createNote(user, body.kind, title, text, m.activityId, (a?.fileIds ?? []).map(String));
  return json({ id: r.materialId, kind: r.kind }, 201);
});
