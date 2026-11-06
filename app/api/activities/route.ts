import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { ToolConfigSchema } from "@/lib/study/config";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId, titleFromPrompt, toActivity } from "@/lib/server/activities";
import { HttpError } from "@/lib/server/http";
import type { ActivityDoc } from "@/lib/server/db";
import { TOOL_IDS } from "@/lib/shared/composer";
import { EXPLANATION_MODE_IDS } from "@/lib/shared/settings";

/** GET /api/activities?limit=8: the user's conversations and sessions, pinned first, newest first. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit")) || 8, 1), 100);
  const { activities } = await collections();
  const docs = await activities
    .find({ userId: user._id })
    .sort({ pinned: -1, updatedAt: -1 })
    .limit(limit)
    .toArray();
  return json({ activities: docs.map((d) => toActivity(d)) });
});

const Create = z
  .object({
    prompt: z.string().trim().max(8000).default(""),
    fileIds: z.array(z.string().length(24)).max(20).default([]),
    tool: z.enum(TOOL_IDS).nullable().default(null),
    mode: z.enum(["fast", "normal", "deep"]).optional(),
    explanationMode: z.enum(EXPLANATION_MODE_IDS).optional(),
    kbEnabled: z.boolean().default(false),
    kbSubjectId: z.string().length(24).nullable().default(null),
    toolConfig: ToolConfigSchema.nullable().default(null),
  })
  .refine((b) => b.prompt.length > 0 || b.fileIds.length > 0, {
    message: "Type a message or attach a file first.",
  });

/**
 * POST /api/activities: the composer's Send (spec 04). Creates a conversation, or a whiteboard
 * session when that tool chip is set, storing {text, files, tool, mode, explanation mode, kb}
 * for the agent (spec 05).
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Create);
  await rateLimit(`activity:${user._id.toHexString()}`, 30, 60);

  const { activities, files } = await collections();
  const fileIds = [...new Set(body.fileIds)].map(parseId);
  const owned = fileIds.length ? await files.find({ _id: { $in: fileIds }, userId: user._id }).toArray() : [];
  if (owned.length !== fileIds.length)
    throw new HttpError(400, "One of the attached files is no longer available.");

  const now = new Date();
  const doc: ActivityDoc = {
    _id: new ObjectId(),
    userId: user._id,
    type: body.tool === "whiteboard" ? "whiteboard" : "chat",
    title: body.prompt ? titleFromPrompt(body.prompt) : `Study: ${owned[0].name}`.slice(0, 80),
    prompt: body.prompt || null,
    fileIds,
    tool: body.tool,
    mode: body.mode ?? user.chatMode ?? "normal",
    explanationMode: body.explanationMode ?? user.explanationMode ?? "intuitive",
    kbEnabled: body.kbEnabled,
    kbSubjectId: body.kbSubjectId,
    toolConfig: body.toolConfig,
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
  await activities.insertOne(doc);
  return json({ activity: toActivity(doc, owned) }, 201);
});
