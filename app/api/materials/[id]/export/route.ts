import { connection } from "next/server";
import { handler, HttpError, requireUser } from "@/lib/server/http";
import { ownedMaterial } from "@/lib/study/common";
import { exportMaterial, type ExportFormat } from "@/lib/study/export";

const FORMATS: ExportFormat[] = ["md", "csv", "anki", "ics"];

/** GET /api/materials/:id/export?format=md|csv|anki|ics (spec 10 exports). */
export const GET = handler(async (req, ctx: RouteContext<"/api/materials/[id]/export">) => {
  await connection();
  const user = await requireUser(req);
  const doc = await ownedMaterial(user, (await ctx.params).id);
  const format = (req.nextUrl.searchParams.get("format") ?? "md") as ExportFormat;
  if (!FORMATS.includes(format)) throw new HttpError(400, "Unknown export format.");
  const out = await exportMaterial(user, doc, format);
  const base = doc.title.replace(/[\/\\:*?"<>|\0]+/g, " ").trim().slice(0, 100) || "material";
  const name = `${base}.${out.ext}`;
  return new Response(out.body, {
    headers: {
      "Content-Type": `${out.type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
});
