import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";

/** GET /api/files/:id/raw: the original upload (inline for PDFs, images, audio and video). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/files/[id]/raw">) {
  await connection();
  const { id } = await ctx.params;
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  const { files, fileData } = await collections();
  const f = await files.findOne({ _id: new ObjectId(id), userId: user._id });
  if (!f) return new Response("Not found", { status: 404 });
  const inline = ["image", "audio", "video", "pdf"].includes(f.kind);
  return new Response(new Uint8Array(await readGrid(fileData, f.gridId)), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(f.name)}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
