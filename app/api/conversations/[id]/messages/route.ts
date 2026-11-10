import { ObjectId } from "mongodb";
import { z } from "zod";
import { ToolConfigSchema } from "@/lib/study/config";
import { collections, type MessageDoc } from "@/lib/server/db";
import { handler, HttpError, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId } from "@/lib/server/activities";
import { getRun } from "@/lib/server/conversations";
import { startTurn, streamRun } from "@/lib/server/chat-turn";
import { TOOL_IDS } from "@/lib/shared/composer";
import { EXPLANATION_MODE_IDS } from "@/lib/shared/settings";
import type { FilesPart, MessagePart } from "@/lib/shared/chat";

const Body = z.object({
  /** First turn of a conversation started from Home: use the stored prompt and files. */
  initial: z.boolean().optional(),
  text: z.string().trim().max(8000).default(""),
  fileIds: z.array(z.string().length(24)).max(20).default([]),
  tool: z.enum(TOOL_IDS).nullable().default(null),
  mode: z.enum(["fast", "normal", "deep"]).optional(),
  explanationMode: z.enum(EXPLANATION_MODE_IDS).optional(),
  kbEnabled: z.boolean().default(false),
  /** Limit "search all my files" to one subject (spec 06). */
  kbSubjectId: z.string().length(24).nullable().default(null),
  /** Spec 10: the tool setup form's choices. */
  toolConfig: ToolConfigSchema.nullable().default(null),
  /** Answer to a clarifying-question card (spec 05 ask_user). */
  answer: z
    .object({
      messageId: z.string().length(24),
      askId: z.string().min(1).max(200),
      choices: z.array(z.string().max(500)).max(10).default([]),
      other: z.string().trim().max(2000).nullable().default(null),
      skipped: z.boolean().default(false),
    })
    .optional(),
});

/**
 * POST /api/conversations/:id/messages: adds the learner's message (or answer) and streams
 * Lumi's reply as server-sent events.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/messages">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  await rateLimit(`chat:${user._id.toHexString()}`, 30, 60, "That's a lot of messages. Give Lumi a minute.");
  const id = parseId((await ctx.params).id);
  const { activities, messages, files } = await collections();
  const activity = await activities.findOne({ _id: id, userId: user._id });
  if (!activity) throw new HttpError(404, "This conversation doesn't exist or was deleted.");
  if (getRun(id)) throw new HttpError(409, "Lumi is still answering. Stop it first or wait a moment.");

  const now = new Date();
  const parts: MessagePart[] = [];
  let meta: MessageDoc["meta"] = null;

  if (body.answer) {
    // Record the answer on the question card, then send it as the learner's next message.
    const target = await messages.findOne({ _id: parseId(body.answer.messageId), activityId: id });
    const ask = target?.parts.find((p) => p.type === "ask_user" && p.id === body.answer!.askId);
    if (!target || !ask || ask.type !== "ask_user")
      throw new HttpError(404, "That question is no longer open.");
    if (ask.answer) throw new HttpError(409, "You already answered that question.");
    const answer = { choices: body.answer.choices, other: body.answer.other, skipped: body.answer.skipped };
    await messages.updateOne(
      { _id: target._id, "parts.id": body.answer.askId },
      { $set: { "parts.$.answer": answer, status: "done", updatedAt: now } },
    );
    const chosen = [...answer.choices, ...(answer.other ? [answer.other] : [])];
    parts.push({
      type: "text",
      text: answer.skipped ? "(Skipped the question. Use your best judgement.)" : chosen.join("; "),
    });
    const prevUser = await messages
      .find({ activityId: id, role: "user" })
      .sort({ createdAt: -1 })
      .limit(1)
      .next();
    meta = prevUser?.meta ?? null;
  } else if (body.initial) {
    if (await messages.countDocuments({ activityId: id }))
      throw new HttpError(409, "This conversation already started.");
    if (activity.prompt) parts.push({ type: "text", text: activity.prompt });
    const attached = activity.fileIds?.length
      ? await files.find({ _id: { $in: activity.fileIds }, userId: user._id }).toArray()
      : [];
    if (attached.length) parts.unshift(filesPart(attached));
    meta = {
      tool: activity.tool ?? null,
      mode: activity.mode ?? null,
      explanationMode: activity.explanationMode ?? null,
      kbEnabled: activity.kbEnabled ?? false,
      kbSubjectId: activity.kbSubjectId ?? null,
      toolConfig: activity.toolConfig ?? null,
    };
  } else {
    if (!body.text && !body.fileIds.length)
      throw new HttpError(400, "Type a message or attach a file first.");
    const fileIds = [...new Set(body.fileIds)].map(parseId);
    const owned = fileIds.length
      ? await files.find({ _id: { $in: fileIds }, userId: user._id }).toArray()
      : [];
    if (owned.length !== fileIds.length)
      throw new HttpError(400, "One of the attached files is no longer available.");
    if (owned.length) {
      parts.push(filesPart(owned));
      await activities.updateOne({ _id: id }, { $addToSet: { fileIds: { $each: owned.map((f) => f._id) } } });
    }
    if (body.text) parts.push({ type: "text", text: body.text });
    meta = {
      tool: body.tool,
      mode: body.mode ?? null,
      explanationMode: body.explanationMode ?? null,
      kbEnabled: body.kbEnabled,
      kbSubjectId: body.kbSubjectId,
      toolConfig: body.toolConfig,
    };
  }

  await messages.insertOne({
    _id: new ObjectId(),
    activityId: id,
    userId: user._id,
    role: "user",
    parts,
    status: "done",
    model: null,
    meta,
    createdAt: now,
    updatedAt: now,
  });

  const mode =
    (meta?.mode as "fast" | "normal" | "deep" | null) ?? activity.mode ?? user.chatMode ?? "normal";
  const live = await startTurn(user, activity, mode);
  return streamRun(live);
});

function filesPart(files: { _id: ObjectId; name: string; kind: string; sizeBytes: number }[]): FilesPart {
  return {
    type: "files",
    files: files.map((f) => ({
      id: f._id.toHexString(),
      name: f.name,
      kind: f.kind,
      sizeBytes: f.sizeBytes,
    })),
  };
}
