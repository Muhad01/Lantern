import { connection, type NextRequest } from "next/server";
import { collections } from "@/lib/server/db";
import { serveCaptions } from "@/lib/video/view";

/** GET /api/v/:token/captions: a shared video's WebVTT captions. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/v/[token]/captions">) {
  await connection();
  const { token } = await ctx.params;
  const v = token.length >= 20 ? await (await collections()).videos.findOne({ shareToken: token }) : null;
  if (!v) return new Response("Not found", { status: 404 });
  return serveCaptions(v);
}
