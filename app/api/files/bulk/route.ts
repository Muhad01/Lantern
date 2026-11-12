import { z } from "zod";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { enqueueReindex } from "@/lib/ingest/pipeline";
import { deleteFile } from "@/lib/ingest/manage";

const Body = z.object({
  ids: z.array(z.string().length(24)).min(1).max(200),
  action: z.enum(["move", "reindex", "delete"]),
  subjectId: z.string().length(24).nullable().optional(),
});

/** POST /api/files/bulk: multi-select on the Knowledge Base page → move / re-index / delete. */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { ids, action, subjectId } = await readJson(req, Body);
  const oids = ids.map((i) => new ObjectId(i));
  const { files, subjects, chunks } = await collections();
  if (action === "move") {
    const sid = subjectId ? new ObjectId(subjectId) : null;
    if (sid && !(await subjects.findOne({ _id: sid, userId: user._id }))) {
      throw new HttpError(400, "That subject doesn't exist.");
    }
    await files.updateMany({ _id: { $in: oids }, userId: user._id }, { $set: { subjectId: sid } });
    await chunks.updateMany({ fileId: { $in: oids }, userId: user._id }, { $set: { subjectId: sid } });
  } else if (action === "reindex") {
    const ready = await files
      .find({ _id: { $in: oids }, userId: user._id, status: "ready" }, { projection: { _id: 1 } })
      .toArray();
    ready.forEach((f) => enqueueReindex(f._id));
  } else {
    for (const id of oids) await deleteFile(user._id, id, true).catch(() => {});
  }
  return json({ ok: true });
});
