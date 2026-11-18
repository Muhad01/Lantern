import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, HttpError, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseId } from "@/lib/server/activities";
import { annotatedPdf, transcriptMarkdown, transcriptText } from "@/lib/teach/export";

type Ctx = RouteContext<"/api/sessions/[id]/export">;

const safe = (s: string) =>
  s
    .replace(/[\/:*?"<>|\0]+/g, " ")
    .trim()
    .slice(0, 120) || "session";

/** GET /api/sessions/:id/export?format=pdf|md|txt: annotated PDF (spec 08) or the transcript (spec 08/09). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  await rateLimit(`sessexport:${user._id.toHexString()}`, 20, 60 * 10);
  const c = await collections();
  const a = await c.activities.findOne({ _id: parseId((await ctx.params).id), userId: user._id });
  if (!a || (a.type !== "pdf" && a.type !== "whiteboard")) throw new HttpError(404, "Session not found.");
  const file = a.plan?.fileId ? await c.files.findOne({ _id: a.plan.fileId, userId: user._id }) : null;
  const format = req.nextUrl.searchParams.get("format");

  if (format === "pdf") {
    if (!file) throw new HttpError(400, "Only PDF walkthroughs can be exported as an annotated PDF.");
    const bytes = await annotatedPdf(a, file);
    const name = `${safe(file.name.replace(/\.[^.]+$/, ""))} (annotated).pdf`;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "md") {
    const md = await transcriptMarkdown(a, file);
    const name = `${safe(a.title)} - transcript.md`;
    return new Response(md, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "txt") {
    const txt = await transcriptText(a, file);
    const name = `${safe(a.title)} - transcript.txt`;
    return new Response(txt, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
      },
    });
  }
  throw new HttpError(400, "Pick a format: pdf, md or txt.");
});
