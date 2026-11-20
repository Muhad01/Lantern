import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { citedText, generateJson, ownedFileIds, ownedMaterial } from "@/lib/study/common";
import { insertCards, normalizeCards } from "@/lib/study/create";

/** POST /api/materials/:id/cards/generate: "Generate 10 more" in the deck editor. */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/cards/generate">) => {
  const user = await requireUser(req);
  const { count } = await readJson(req, z.object({ count: z.number().int().min(1).max(30).default(10) }));
  await rateLimit(`cardgen:${user._id.toHexString()}`, 10, 60 * 10);
  const deck = await ownedMaterial(user, (await ctx.params).id, "flashcards");
  const c = await collections();
  const existing = await c.flashcards.find({ deckId: deck._id }).sort({ position: 1 }).toArray();
  // Ground new cards in the pages the deck already uses, plus the page after each.
  const cites = existing.flatMap((k) => (k.source ? [k.source, { ...k.source, page: k.source.page + 1 }] : []));
  const fallback = deck.sourceFileIds.flatMap((f) => [1, 2, 3, 4].map((page) => ({ fileId: f.toHexString(), page })));
  const sources = await citedText(user, cites.length ? cites : fallback, 14_000);
  const out = await generateJson({
    user,
    task: "flashcards_more",
    instructions: [
      "You write flashcards. Return a JSON array of NEW cards:",
      '[{"front","back","tags":[],"difficulty":"easy|medium|hard","file_id"?,"page"?}]',
      "One idea per card, answers under 25 words, no duplicates of the existing cards, no yes/no cards.",
    ].join("\n"),
    prompt: [
      `DECK: ${deck.title}`,
      "",
      "EXISTING CARDS (don't repeat):",
      ...existing.slice(0, 150).map((k) => `- ${k.front}`),
      "",
      "SOURCE PAGES:",
      sources || "(none: use general knowledge of the deck's topic)",
      "",
      `Write ${count} new cards.`,
    ].join("\n"),
    maxOutputTokens: 4000,
  });
  const raw = Array.isArray(out) ? out : ((out as { cards?: unknown[] }).cards ?? []);
  const ids = JSON.stringify(raw).match(/"file_id":"([0-9a-f]{24})"/g)?.map((m) => m.slice(11, 35)) ?? [];
  const seen = new Set(existing.map((k) => k.front.toLowerCase()));
  const cards = normalizeCards(raw, await ownedFileIds(user, ids))
    .filter((k) => !seen.has(k.front.toLowerCase()))
    .slice(0, count);
  const n = await insertCards(user, deck._id, cards);
  return json({ added: n });
});
