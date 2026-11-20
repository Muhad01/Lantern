import { connection } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { DEFAULT_CHEATSHEET_LAYOUT } from "@/lib/shared/study";
import { ownedFileIds, ownedMaterial } from "@/lib/study/common";
import { normalizeCheatsheet } from "@/lib/study/create";
import { materialView } from "@/lib/study/view";

type Ctx = RouteContext<"/api/materials/[id]">;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** GET /api/materials/:id?today=YYYY-MM-DD: a material for its editor or player (spec 10). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const doc = await ownedMaterial(user, (await ctx.params).id);
  const today = req.nextUrl.searchParams.get("today");
  return json({ material: await materialView(user, doc, { today: today && DATE.test(today) ? today : undefined }) });
});

const Layout = z
  .object({
    columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    fontPt: z.number().min(7).max(12),
    highlights: z.boolean(),
    highlightColor: z.enum(["yellow", "green", "pink", "blue"]),
    organize: z.enum(["topic", "source"]),
    order: z.array(z.string().max(40)).max(200),
    paper: z.enum(["a4", "letter"]),
    showCitations: z.boolean(),
  })
  .partial();

const Patch = z
  .object({
    title: z.string().trim().min(1).max(120),
    /** Cheatsheet content (edited in place) or notes Markdown. */
    content: z.record(z.string(), z.unknown()),
    markdown: z.string().max(100_000),
    layout: Layout,
  })
  .partial()
  .strict();

/** PATCH /api/materials/:id: rename, save edits, or change the cheatsheet layout. */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const doc = await ownedMaterial(user, (await ctx.params).id);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (body.title) set.title = body.title;
  if (body.markdown !== undefined) {
    if (!["summary", "notes", "practice_questions"].includes(doc.kind)) throw new HttpError(400, "Only notes have Markdown.");
    set["content.markdown"] = body.markdown;
  }
  if (body.content) {
    if (doc.kind !== "cheatsheet") throw new HttpError(400, "Only cheatsheets are edited this way.");
    const raw = body.content as { sections?: unknown; mistakes?: unknown };
    // Citations come back named ({fileId, page, fileName}); re-validate them against owned files.
    const ids = JSON.stringify(raw).match(/"fileId":"([0-9a-f]{24})"/g)?.map((m) => m.slice(10, 34)) ?? [];
    const owned = await ownedFileIds(user, ids);
    const toWire = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(toWire)
        : v && typeof v === "object"
          ? Object.fromEntries(
              Object.entries(v as Record<string, unknown>).map(([k, x]) =>
                k === "citations" && Array.isArray(x)
                  ? [k, x.map((c) => ({ file_id: (c as { fileId?: string }).fileId, page: (c as { page?: number }).page }))]
                  : [k, toWire(x)],
              ),
            )
          : v;
    const content = normalizeCheatsheet(toWire(raw) as Record<string, unknown>, owned);
    set.content = content;
    set.count = content.sections.length;
  }
  if (body.layout) {
    if (doc.kind !== "cheatsheet") throw new HttpError(400, "Only cheatsheets have a layout.");
    if (doc.layout) for (const [k, v] of Object.entries(body.layout)) set[`layout.${k}`] = v;
    else set.layout = { ...DEFAULT_CHEATSHEET_LAYOUT, ...body.layout };
  }
  const { materials } = await collections();
  await materials.updateOne({ _id: doc._id }, { $set: set });
  return json({ ok: true });
});

/** DELETE /api/materials/:id: removes it with its cards, attempts, plan items and weak spots. */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const doc = await ownedMaterial(user, (await ctx.params).id);
  const c = await collections();
  await Promise.all([
    c.flashcards.deleteMany({ deckId: doc._id }),
    c.quizAttempts.deleteMany({ quizId: doc._id }),
    c.planItems.deleteMany({ planId: doc._id }),
    c.weakSpots.deleteMany({ userId: user._id, "source.materialId": doc._id }),
  ]);
  await c.materials.deleteOne({ _id: doc._id });
  return json({ ok: true });
});
