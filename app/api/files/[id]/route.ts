import { connection } from "next/server";
import { z } from "zod";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { toFileSummary } from "@/lib/server/files";
import { deleteFile } from "@/lib/ingest/manage";
import type { FileDetail } from "@/lib/shared/me";

type Ctx = RouteContext<"/api/files/[id]">;

/** GET /api/files/:id: status, summary/outline/key terms and the page list (spec 06). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const { files, pages } = await collections();
  const f = await files.findOne({ _id: parseId((await ctx.params).id), userId: user._id });
  if (!f) throw new HttpError(404, "File not found.");
  const list = await pages
    .find({ fileId: f._id }, { projection: { page: 1, label: 1, thumbId: 1 } })
    .sort({ page: 1 })
    .toArray();
  const detail: FileDetail = {
    ...toFileSummary(f),
    summary: f.summary ?? null,
    embeddingModel: f.embeddingModel ?? null,
    pages: list.map((p) => ({ page: p.page, label: p.label, hasThumb: Boolean(p.thumbId) })),
  };
  return json({ file: detail });
});

const Patch = z
  .object({
    name: z.string().trim().min(1, "Give the file a name.").max(200),
    subjectId: z.string().length(24).nullable(),
  })
  .partial()
  .strict();

/** PATCH /api/files/:id: rename or move to a subject. */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const { files, subjects, chunks } = await collections();
  const id = parseId((await ctx.params).id);
  const set: Record<string, unknown> = {};
  if (body.name) set.name = body.name;
  if (body.subjectId !== undefined) {
    const sid = body.subjectId ? new ObjectId(body.subjectId) : null;
    if (sid && !(await subjects.findOne({ _id: sid, userId: user._id })))
      throw new HttpError(400, "That subject doesn't exist.");
    set.subjectId = sid;
    // Chunks carry the subject so subject-scoped search stays a simple filter.
    await chunks.updateMany({ fileId: id, userId: user._id }, { $set: { subjectId: sid } });
  }
  const f = await files.findOneAndUpdate(
    { _id: id, userId: user._id },
    { $set: set },
    { returnDocument: "after" },
  );
  if (!f) throw new HttpError(404, "File not found.");
  return json({ file: toFileSummary(f) });
});

/**
 * DELETE /api/files/:id[?force=1]: removes a file and everything derived from it. Without
 * `force` (a composer chip being removed), files already used in a conversation are kept.
 */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const force = req.nextUrl.searchParams.get("force") === "1";
  const deleted = await deleteFile(user._id, id, force);
  return json({ ok: true, kept: !deleted });
});
