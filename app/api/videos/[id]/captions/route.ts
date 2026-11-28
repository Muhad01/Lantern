import { connection, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { currentUser } from "@/lib/server/http";
import { serveCaptions } from "@/lib/video/view";

/** GET /api/videos/:id/captions: WebVTT captions for the owner's player. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/videos/[id]/captions">) {
  await connection();
  const { id } = await ctx.params;
  const user = await currentUser(req);
  if (!user || !ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  const v = await (await collections()).videos.findOne({ _id: new ObjectId(id), userId: user._id });
  if (!v) return new Response("Not found", { status: 404 });
  return serveCaptions(v);
}
