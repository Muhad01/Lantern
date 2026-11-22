import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { courseView, ownedCourse } from "@/lib/courses/view";

const Body = z.object({
  stars: z.number().int().min(1).max(5),
  review: z.string().trim().max(200).nullable().default(null),
});

/** POST /api/courses/:id/rating: rate a marketplace course after finishing a unit (spec 11 ratings). */
export const POST = handler(async (req, ctx: RouteContext<"/api/courses/[id]/rating">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  const doc = await ownedCourse(user, (await ctx.params).id);
  if (!doc.templateId) throw new HttpError(400, "Only marketplace courses can be rated.");
  const view = await courseView(user, doc);
  if (!view.rating?.canRate) throw new HttpError(403, "Finish a unit first, then rate the course.");
  const { courseRatings } = await collections();
  await courseRatings.updateOne(
    { templateId: doc.templateId, userId: user._id },
    {
      $set: { stars: body.stars, review: body.review || null, createdAt: new Date() },
      $setOnInsert: { _id: new ObjectId() },
    },
    { upsert: true },
  );
  return json({ ok: true });
});
