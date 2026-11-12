import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { enqueue } from "@/lib/ingest/pipeline";

/** POST /api/files/:id/retry: re-run processing for a failed (or stuck) file. */
export const POST = handler(async (req, ctx: RouteContext<"/api/files/[id]/retry">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const { files } = await collections();
  const r = await files.updateOne(
    { _id: id, userId: user._id },
    { $set: { status: "uploaded", stage: "Queued", error: null, progress: null } },
  );
  if (!r.matchedCount) throw new HttpError(404, "File not found.");
  enqueue(id);
  return json({ ok: true });
});
