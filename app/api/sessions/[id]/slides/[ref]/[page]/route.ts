import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";
import { renderPage } from "@/lib/ingest/pdf";
import { replaySlide } from "@/lib/teach/replay";

/** GET /api/sessions/:id/slides/:ref/:page: a slide shown in the owner's replay (same refs as shared replays). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/slides/[ref]/[page]">) {
  await connection();
  const { id, ref, page } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404 });
  const n = Number(page);
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id) || !Number.isInteger(n) || n < 1) return notFound();
  const c = await collections();
  const a = await c.activities.findOne({ _id: new ObjectId(id), userId: user._id });
  if (!a) return notFound();
  const fid = await replaySlide(a, ref, n);
  if (!fid || !ObjectId.isValid(fid)) return notFound();
  const f = await c.files.findOne({ _id: new ObjectId(fid), userId: user._id });
  const gridId = f?.kind === "pdf" ? f.gridId : f?.pdfGridId;
  if (!f || !gridId || n > (f.pageCount ?? 0)) return notFound();
  const png = await renderPage(await readGrid(c.fileData, gridId), n, 1000);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" } });
}
