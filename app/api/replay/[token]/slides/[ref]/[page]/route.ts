import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";
import { renderPage } from "@/lib/ingest/pdf";
import { rateLimit } from "@/lib/server/rate-limit";
import { replayActivity, replaySlide } from "@/lib/teach/replay";

/**
 * GET /api/replay/:token/slides/:ref/:page: a slide snippet shown in a shared replay (spec 09).
 * Public, but only for pages the tutor actually put on the board; never the whole file.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/replay/[token]/slides/[ref]/[page]">) {
  await connection();
  const { token, ref, page } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404 });
  const n = Number(page);
  if (!Number.isInteger(n) || n < 1) return notFound();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  try {
    await rateLimit(`replayslide:${ip}`, 120, 60);
  } catch (err) {
    if (err instanceof HttpError && err.status === 429) return new Response("Too many requests", { status: 429 });
    throw err;
  }
  const a = await replayActivity(token);
  if (!a) return notFound();
  const fid = await replaySlide(a, ref, n);
  if (!fid) return notFound();
  const { files, fileData } = await collections();
  if (!ObjectId.isValid(fid)) return notFound();
  const f = await files.findOne({ _id: new ObjectId(fid), userId: a.userId });
  const gridId = f?.kind === "pdf" ? f.gridId : f?.pdfGridId;
  if (!f || !gridId || n > (f.pageCount ?? 0)) return notFound();
  const png = await renderPage(await readGrid(fileData, gridId), n, 1000);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
