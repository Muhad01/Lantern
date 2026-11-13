import { z } from "zod";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { enqueueReindex } from "@/lib/ingest/pipeline";

const Body = z.object({ ids: z.array(z.string().length(24)).max(500).optional() });

/**
 * POST /api/files/reindex: re-embed files with the current embedding model (spec 06, after
 * changing Settings › Models › Embeddings). No ids means every ready file.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { ids } = await readJson(req, Body);
  await rateLimit(`reindex:${user._id.toHexString()}`, 10, 60 * 60);
  const { files } = await collections();
  const docs = await files
    .find(
      {
        userId: user._id,
        status: "ready",
        ...(ids?.length ? { _id: { $in: ids.map((i) => new ObjectId(i)) } } : {}),
      },
      { projection: { _id: 1 } },
    )
    .toArray();
  for (const d of docs) enqueueReindex(d._id);
  return json({ queued: docs.length });
});
