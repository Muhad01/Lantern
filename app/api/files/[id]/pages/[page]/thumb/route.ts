import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";

/** GET /api/files/:id/pages/:page/thumb: the page thumbnail rendered during ingestion. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/files/[id]/pages/[page]/thumb">) {
  await connection();
  const { id, page } = await ctx.params;
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  const { pages, thumbs } = await collections();
  const p = await pages.findOne(
    { fileId: new ObjectId(id), userId: user._id, page: Number(page) },
    { projection: { thumbId: 1 } },
  );
  if (!p?.thumbId) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(await readGrid(thumbs, p.thumbId)), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" },
  });
}
