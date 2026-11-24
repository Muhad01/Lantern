import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { extractDeadlines } from "@/lib/feed/deadlines";

/**
 * POST /api/deadlines/scan {fileId}: find exam/assignment/reading dates in a file (a syllabus).
 * Ready files are read now; files still processing are read as soon as they're ready.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { fileId } = await readJson(req, z.object({ fileId: z.string().length(24) }));
  if (!ObjectId.isValid(fileId)) throw new HttpError(404, "That file doesn't exist.");
  const { files } = await collections();
  const file = await files.findOne({ _id: new ObjectId(fileId), userId: user._id });
  if (!file) throw new HttpError(404, "That file doesn't exist.");
  if (file.status === "failed") throw new HttpError(400, "That file couldn't be read. Retry it on the Files page first.");
  if (file.status !== "ready") {
    await files.updateOne({ _id: file._id }, { $set: { scanDeadlines: true } });
    return json({ queued: true, added: 0 });
  }
  await rateLimit(`deadline-scan:${user._id.toHexString()}`, 10, 3600);
  return json({ queued: false, added: await extractDeadlines(user, file) });
});
