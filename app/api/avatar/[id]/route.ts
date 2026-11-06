import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";

/** GET /api/avatar/:id: serves an uploaded avatar to signed-in users. Ids change on every upload. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/avatar/[id]">) {
  await connection();
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id) || !(await currentUser(req))) return new Response("Not found", { status: 404 });
  const { avatars } = await collections();
  const [file] = await avatars
    .find({ _id: new ObjectId(id) })
    .limit(1)
    .toArray();
  if (!file) return new Response("Not found", { status: 404 });
  const chunks: Buffer[] = [];
  for await (const chunk of avatars.openDownloadStream(file._id)) chunks.push(chunk as Buffer);
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: {
      "Content-Type": String(file.metadata?.contentType ?? "application/octet-stream"),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
