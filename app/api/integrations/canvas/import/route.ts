import { z } from "zod";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { toFileSummary } from "@/lib/server/files";
import { lms } from "@/lib/integrations/lms";
import { storeFile } from "@/lib/ingest/store";
import { MAX_FILES_PER_MESSAGE } from "@/lib/shared/composer";

const Body = z.object({
  courseId: z.string().regex(/^\d{1,20}$/),
  fileIds: z
    .array(z.string().regex(/^\d{1,20}$/))
    .min(1)
    .max(MAX_FILES_PER_MESSAGE),
  subjectId: z.string().length(24).nullable().optional(),
});

/**
 * POST /api/integrations/canvas/import: downloads the chosen Canvas files into the knowledge
 * base and queues them for processing (spec 06 multi-select import).
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { courseId, fileIds, subjectId } = await readJson(req, Body);
  await rateLimit(`canvasimport:${user._id.toHexString()}`, 60, 60 * 60);
  const { subjects, integrations } = await collections();
  const sid = subjectId ? new ObjectId(subjectId) : null;
  if (sid && !(await subjects.findOne({ _id: sid, userId: user._id })))
    throw new HttpError(400, "That subject doesn't exist.");

  const imported = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of fileIds) {
    try {
      const f = await lms(user, "canvas", (p, c) => p.download(c, id));
      const doc = await storeFile(user, f.name, f.bytes, {
        subjectId: sid,
        source: { kind: "canvas", courseId, fileId: id },
      });
      imported.push(toFileSummary(doc));
    } catch (err) {
      failed.push({ id, error: err instanceof Error ? err.message : "Import failed." });
    }
  }
  await integrations.updateOne({ userId: user._id, kind: "canvas" }, { $set: { lastSyncAt: new Date() } });
  return json({ imported, failed });
});
