import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import type { CheatsheetContent } from "@/lib/shared/study";
import { citedText, generateJson, ownedFileIds, ownedMaterial } from "@/lib/study/common";
import { normalizeCheatsheet } from "@/lib/study/create";

const Body = z.object({ instruction: z.string().trim().min(2).max(2000) });

/**
 * POST /api/materials/:id/revise: the cheatsheet's side chat ("make the probability section
 * shorter"). The main model rewrites the cheatsheet JSON, grounded in the cited pages.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/revise">) => {
  const user = await requireUser(req);
  const { instruction } = await readJson(req, Body);
  await rateLimit(`revise:${user._id.toHexString()}`, 20, 60 * 10);
  const doc = await ownedMaterial(user, (await ctx.params).id, "cheatsheet");
  const current = doc.content as unknown as CheatsheetContent;
  const wire = {
    sections: current.sections.map((s) => ({
      id: s.id,
      title: s.title,
      items: s.items.map(({ citations, ...it }) => ({ ...it, citations: citations.map((c) => ({ file_id: c.fileId, page: c.page })) })),
    })),
    mistakes: current.mistakes,
  };
  const sources = await citedText(user, current.sections.flatMap((s) => s.items.flatMap((i) => i.citations)), 10_000);
  const out = (await generateJson({
    user,
    task: "cheatsheet_revise",
    instructions:
      "You edit a study cheatsheet stored as JSON. Apply the learner's request and return the whole updated JSON with the same shape: {sections:[{id,title,items:[{id,kind,term?,text?,latex?,rows?,mermaid?,citations:[{file_id,page}]}]}],mistakes:[...]}. Keep ids and citations of items you keep; new items from the sources get citations. Keep it dense: bullets under 25 words.",
    prompt: `REQUEST: ${instruction}\n\nCHEATSHEET:\n${JSON.stringify(wire)}\n\nSOURCE PAGES:\n${sources || "(none)"}`,
    maxOutputTokens: 8000,
  })) as Record<string, unknown>;
  const ids = JSON.stringify(out).match(/"file_id":"([0-9a-f]{24})"/g)?.map((m) => m.slice(11, 35)) ?? [];
  const content = normalizeCheatsheet(out, await ownedFileIds(user, ids));
  if (!content.sections.length) return json({ error: "The revision came back empty. Try rephrasing." }, 502);
  const { materials } = await collections();
  await materials.updateOne({ _id: doc._id }, { $set: { content: content as unknown as Record<string, unknown>, count: content.sections.length, updatedAt: new Date() } });
  return json({ ok: true });
});
