import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, json, requireUser } from "@/lib/server/http";
import { ownedMaterial } from "@/lib/study/common";
import { newCardState } from "@/lib/study/fsrs";

/** POST /api/materials/:id/duplicate: a copy ("… (copy)"), with fresh cards / plan items. */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/duplicate">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const doc = await ownedMaterial(user, (await ctx.params).id);
  const c = await collections();
  const now = new Date();
  const copy = { ...doc, _id: new ObjectId(), title: `${doc.title} (copy)`.slice(0, 120), createdAt: now, updatedAt: now };
  if (copy.kind === "gap_report") copy.content = { ...copy.content, status: {} };
  await c.materials.insertOne(copy);
  if (doc.kind === "flashcards") {
    const cards = await c.flashcards.find({ deckId: doc._id }).toArray();
    if (cards.length)
      await c.flashcards.insertMany(
        cards.map((k) => ({ ...k, _id: new ObjectId(), deckId: copy._id, fsrs: newCardState(now), dueAt: now, createdAt: now })),
      );
  }
  if (doc.kind === "plan") {
    const items = await c.planItems.find({ planId: doc._id }).toArray();
    if (items.length)
      await c.planItems.insertMany(items.map((i) => ({ ...i, _id: new ObjectId(), planId: copy._id, status: "todo" as const })));
  }
  return json({ id: copy._id.toHexString(), kind: copy.kind }, 201);
});
