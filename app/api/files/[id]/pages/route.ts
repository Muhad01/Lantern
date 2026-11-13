import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";

/** GET /api/files/:id/pages?page=N: one page's text, label and word boxes (viewer, spec 08). */
export const GET = handler(async (req, ctx: RouteContext<"/api/files/[id]/pages">) => {
  await connection();
  const user = await requireUser(req);
  const id = parseId((await ctx.params).id);
  const n = Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1);
  const { pages } = await collections();
  const p = await pages.findOne({ fileId: id, userId: user._id, page: n });
  if (!p) throw new HttpError(404, "Page not found.");
  return json({
    page: {
      page: p.page,
      label: p.label,
      text: p.text,
      words: p.words,
      width: p.width,
      height: p.height,
      via: p.via,
      hasThumb: Boolean(p.thumbId),
    },
  });
});
