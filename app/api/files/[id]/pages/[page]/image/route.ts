import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";
import { renderPage } from "@/lib/ingest/pdf";

// The last rendered PDF stays in memory so flipping pages doesn't re-read it from the database.
let lastPdf: { gridId: string; bytes: Buffer } | null = null;

/** GET /api/files/:id/pages/:page/image?w=1200: a large page render for the viewer, on demand. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/files/[id]/pages/[page]/image">) {
  await connection();
  const { id, page } = await ctx.params;
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  const { files, fileData } = await collections();
  const f = await files.findOne({ _id: new ObjectId(id), userId: user._id });
  const gridId = f?.kind === "pdf" ? f.gridId : f?.pdfGridId;
  const n = Number(page);
  if (!f || !gridId || !Number.isInteger(n) || n < 1 || n > (f.pageCount ?? 0)) {
    return new Response("Not found", { status: 404 });
  }
  const width = Math.min(2000, Math.max(200, Number(req.nextUrl.searchParams.get("w")) || 1200));
  if (lastPdf?.gridId !== gridId.toHexString()) {
    lastPdf = { gridId: gridId.toHexString(), bytes: await readGrid(fileData, gridId) };
  }
  const png = await renderPage(lastPdf.bytes, n, width);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" },
  });
}
