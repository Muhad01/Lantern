import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";
import { MATERIAL_KINDS, type MaterialKind } from "@/lib/shared/study";
import { fileNames, toSummary } from "@/lib/study/common";

/** GET /api/materials?kind=quiz: the materials library (spec 10 §10), newest first. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const kind = req.nextUrl.searchParams.get("kind");
  const { materials } = await collections();
  const docs = await materials
    .find(
      { userId: user._id, ...(kind && MATERIAL_KINDS.includes(kind as MaterialKind) ? { kind: kind as MaterialKind } : {}) },
      { projection: { content: 0, layout: 0 } },
    )
    .sort({ updatedAt: -1 })
    .limit(500)
    .toArray();
  const names = await fileNames(user, docs.flatMap((d) => d.sourceFileIds));
  return json({ materials: docs.map((d) => toSummary(d, names)) });
});
