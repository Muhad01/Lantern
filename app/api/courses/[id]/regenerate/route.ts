import { after } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { generateSyllabus, regenerateUnit } from "@/lib/courses/generate";
import { ownedCourse } from "@/lib/courses/view";

const Body = z.object({
  /** Regenerate one unit; without it, retry the whole syllabus. */
  unitId: z.string().max(80).optional(),
  hint: z.string().trim().max(500).default(""),
});

/** POST /api/courses/:id/regenerate: "regenerate unit" in the preview, or retry a failed syllabus. */
export const POST = handler(async (req, ctx: RouteContext<"/api/courses/[id]/regenerate">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  await rateLimit(`courseregen:${user._id.toHexString()}`, 30, 60 * 60);
  const doc = await ownedCourse(user, (await ctx.params).id);
  const { courses } = await collections();

  if (!body.unitId) {
    if (doc.source !== "generated" || doc.status === "active" || doc.status === "archived")
      throw new HttpError(409, "Only a draft syllabus can be regenerated.");
    await courses.updateOne({ _id: doc._id }, { $set: { status: "generating", error: null, updatedAt: new Date() } });
    after(() => generateSyllabus(user, doc._id));
    return json({ ok: true });
  }

  if (!doc.units.some((u) => u.id === body.unitId)) throw new HttpError(404, "That unit isn't in this course anymore.");
  let unit;
  try {
    unit = await regenerateUnit(user, doc, body.unitId, body.hint);
  } catch (err) {
    throw err instanceof HttpError ? err : new HttpError(502, err instanceof Error ? err.message : "Couldn't regenerate that unit.");
  }
  await courses.updateOne(
    { _id: doc._id },
    { $set: { units: doc.units.map((u) => (u.id === body.unitId ? unit : u)), updatedAt: new Date() } },
  );
  return json({ unit });
});
