import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";

/** GET /api/data/export/:id: downloads a finished export ZIP (owner only). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/data/export/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  const { exports, exportFiles } = await collections();
  const doc = await exports.findOne({ _id: new ObjectId(id), userId: user._id, status: "ready" });
  if (!doc?.fileId) return new Response("Not found", { status: 404 });
  const chunks: Buffer[] = [];
  for await (const chunk of exportFiles.openDownloadStream(doc.fileId)) chunks.push(chunk as Buffer);
  const day = doc.createdAt.toISOString().slice(0, 10);
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="lantern-export-${day}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
