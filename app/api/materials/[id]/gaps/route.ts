import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, type UserDoc } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import type { GapReportContent, GapStatus } from "@/lib/shared/study";
import { ownedMaterial } from "@/lib/study/common";
import { insertCards } from "@/lib/study/create";

const Body = z.object({
  itemId: z.string().min(1).max(20),
  action: z.enum(["open", "known", "reviewed", "carded"]),
});

/** The learner's "Blind spots" deck, made on first use. */
async function blindSpotDeck(user: UserDoc, report: { _id: ObjectId; sourceFileIds: ObjectId[] }) {
  const { materials } = await collections();
  const existing = await materials.findOne({ userId: user._id, kind: "flashcards", "content.blindSpots": true });
  if (existing) return existing._id;
  const now = new Date();
  const _id = new ObjectId();
  await materials.insertOne({
    _id,
    userId: user._id,
    kind: "flashcards",
    title: "Blind spots",
    description: "Cards added from your gap reports.",
    sourceFileIds: report.sourceFileIds,
    content: { blindSpots: true },
    layout: null,
    activityId: null,
    count: 0,
    createdAt: now,
    updatedAt: now,
  });
  return _id;
}

/**
 * POST /api/materials/:id/gaps: a gap-report row's buttons (spec 10 §8). Mark known / reviewed
 * resolves its weak spot; "Add to flashcards" adds a card to the Blind spots deck.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/gaps">) => {
  const user = await requireUser(req);
  const { itemId, action } = await readJson(req, Body);
  const report = await ownedMaterial(user, (await ctx.params).id, "gap_report");
  const g = report.content as unknown as GapReportContent;
  const missed = g.missed.find((m) => m.id === itemId);
  const shaky = g.shaky.find((m) => m.id === itemId);
  const contra = g.contradictions.find((m) => m.id === itemId);
  if (!missed && !shaky && !contra) throw new HttpError(404, "That row no longer exists.");
  const c = await collections();
  let deckId: string | null = null;

  if (action === "carded") {
    const deck = await blindSpotDeck(user, report);
    const card = missed
      ? { front: `${missed.topic}: what do you need to know?`, back: missed.why || missed.topic, source: missed.citations[0] ?? null }
      : shaky
        ? { front: `${shaky.topic}: what's the correct version?`, back: shaky.correction || shaky.issue, source: shaky.citations[0] ?? null }
        : {
            front: `${contra!.topic}: which is right?`,
            back: contra!.note || `${contra!.a.text} / ${contra!.b.text}`,
            source: contra!.a.citation,
          };
    await insertCards(user, deck, [
      {
        front: card.front.slice(0, 600),
        back: card.back.slice(0, 1200),
        tags: ["blind-spot"],
        difficulty: "medium",
        source: card.source ? { fileId: card.source.fileId, page: card.source.page } : null,
      },
    ]);
    deckId = deck.toHexString();
  }

  const status: GapStatus = action;
  await c.materials.updateOne(
    { _id: report._id },
    { $set: { [`content.status.${itemId}`]: status, updatedAt: new Date() } },
  );
  await c.weakSpots.updateMany(
    { userId: user._id, "source.materialId": report._id, "source.itemId": itemId },
    { $set: { resolvedAt: action === "open" ? null : new Date() } },
  );
  return json({ ok: true, deckId });
});
