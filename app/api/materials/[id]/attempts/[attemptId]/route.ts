import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, requireUser } from "@/lib/server/http";
import { ownedMaterial, parseObjectId } from "@/lib/study/common";
import { attemptReview } from "@/lib/study/review";

/** GET /api/materials/:id/attempts/:attemptId: review a past attempt. */
export const GET = handler(async (req, ctx: RouteContext<"/api/materials/[id]/attempts/[attemptId]">) => {
  await connection();
  const user = await requireUser(req);
  const { id, attemptId } = await ctx.params;
  const quiz = await ownedMaterial(user, id, "quiz");
  const { quizAttempts } = await collections();
  const a = await quizAttempts.findOne({ _id: parseObjectId(attemptId), quizId: quiz._id, userId: user._id });
  if (!a) throw new HttpError(404, "That attempt doesn't exist.");
  return json(await attemptReview(user, quiz, a));
});
