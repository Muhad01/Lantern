import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { ownedMaterial, parseObjectId } from "@/lib/study/common";
import { previewIntervals, review, toFlashcard } from "@/lib/study/fsrs";

const Body = z.object({
  cardId: z.string().length(24),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});

/** POST /api/materials/:id/review: rate a card Again/Hard/Good/Easy (FSRS, spec 10). */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/review">) => {
  const user = await requireUser(req);
  const { cardId, rating } = await readJson(req, Body);
  const deck = await ownedMaterial(user, (await ctx.params).id, "flashcards");
  const c = await collections();
  const card = await c.flashcards.findOne({ _id: parseObjectId(cardId), deckId: deck._id });
  if (!card) throw new HttpError(404, "That card was deleted.");
  const next = review(card.fsrs, rating);
  await c.flashcards.updateOne({ _id: card._id }, { $set: next });
  const updated = { ...card, ...next };
  return json({
    card: toFlashcard(updated),
    // Learning steps (Again → a few minutes) come back in this session with fresh intervals.
    intervals: previewIntervals(next.fsrs, updated.dueAt),
  });
});
