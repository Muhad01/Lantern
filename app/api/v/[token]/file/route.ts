import { connection, type NextRequest } from "next/server";
import { collections } from "@/lib/server/db";
import { serveVideo } from "@/lib/video/view";

/** GET /api/v/:token/file[?download=1]: a shared video's MP4 (public while the link is on). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/v/[token]/file">) {
  await connection();
  const { token } = await ctx.params;
  const v = token.length >= 20 ? await (await collections()).videos.findOne({ shareToken: token }) : null;
  if (!v) return new Response("Not found", { status: 404 });
  return serveVideo(req, v, req.nextUrl.searchParams.has("download"));
}
