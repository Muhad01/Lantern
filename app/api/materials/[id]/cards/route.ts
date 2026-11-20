import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { ownedFileIds, ownedMaterial, parseObjectId } from "@/lib/study/common";
import { insertCards, normalizeCards } from "@/lib/study/create";

type Ctx = RouteContext<"/api/materials/[id]/cards">;

const Card = z.object({
  front: z.string().trim().min(1).max(600),
  back: z.string().trim().min(1).max(1200),
  tags: z.array(z.string().max(40)).max(6).default([]),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  file_id: z.string().length(24).optional(),
  page: z.number().int().positive().optional(),
});

/** POST /api/materials/:id/cards: add a row or import CSV rows into a deck (deck editor). */
export const POST = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const { cards } = await readJson(req, z.object({ cards: z.array(Card).min(1).max(500) }));
  const deck = await ownedMaterial(user, (await ctx.params).id, "flashcards");
  const owned = await ownedFileIds(user, cards.flatMap((c) => (c.file_id ? [c.file_id] : [])));
  const n = await insertCards(user, deck._id, normalizeCards(cards, owned));
  return json({ added: n }, 201);
});

const Patch = z.object({
  id: z.string().length(24),
  front: z.string().trim().min(1).max(600).optional(),
  back: z.string().trim().min(1).max(1200).optional(),
  tags: z.array(z.string().max(40)).max(6).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  /** Source page in the card's file (or the deck's first file); null clears it. */
  page: z.number().int().positive().nullable().optional(),
});

/** PATCH /api/materials/:id/cards: edit one card. */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const deck = await ownedMaterial(user, (await ctx.params).id, "flashcards");
  const c = await collections();
  const card = await c.flashcards.findOne({ _id: parseObjectId(body.id), deckId: deck._id });
  if (!card) throw new HttpError(404, "That card was deleted.");
  const set: Record<string, unknown> = {};
  for (const k of ["front", "back", "tags", "difficulty"] as const) if (body[k] !== undefined) set[k] = body[k];
  if (body.page === null) set.source = null;
  else if (body.page !== undefined) {
    const fileId = card.source?.fileId ?? deck.sourceFileIds[0]?.toHexString();
    if (!fileId) throw new HttpError(400, "This deck has no source file to point to.");
    set.source = { fileId, page: body.page };
  }
  await c.flashcards.updateOne({ _id: card._id }, { $set: set });
  await c.materials.updateOne({ _id: deck._id }, { $set: { updatedAt: new Date() } });
  return json({ ok: true });
});

/** DELETE /api/materials/:id/cards: bulk delete ({ids}). */
export const DELETE = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const { ids } = await readJson(req, z.object({ ids: z.array(z.string().length(24)).min(1).max(1000) }));
  const deck = await ownedMaterial(user, (await ctx.params).id, "flashcards");
  const c = await collections();
  const r = await c.flashcards.deleteMany({ deckId: deck._id, _id: { $in: ids.map(parseObjectId) } });
  const count = await c.flashcards.countDocuments({ deckId: deck._id });
  await c.materials.updateOne({ _id: deck._id }, { $set: { count, updatedAt: new Date() } });
  return json({ deleted: r.deletedCount });
});
