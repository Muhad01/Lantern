import { connection } from "next/server";
import { handler, HttpError, requireUser } from "@/lib/server/http";
import { ownedCourse } from "@/lib/courses/view";
import { courseMinutes } from "@/lib/shared/courses";

/**
 * GET /api/courses/:id/template: "Export template" / "Publish to Community" (spec 11). The
 * syllabus only, in the marketplace template format, with no user files: file sources are
 * dropped (web sources stay).
 */
export const GET = handler(async (req, ctx: RouteContext<"/api/courses/[id]/template">) => {
  await connection();
  const user = await requireUser(req);
  const doc = await ownedCourse(user, (await ctx.params).id);
  if (!doc.units.length) throw new HttpError(409, "This course has no syllabus yet.");
  const slug =
    doc.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "course";
  const category = req.nextUrl.searchParams.get("category") ?? "";
  const template = {
    id: slug,
    title: doc.title,
    description: doc.description,
    category: category || "Exam Prep",
    level: doc.level,
    publisher: req.nextUrl.searchParams.get("publisher")?.slice(0, 80) || "Community",
    cover: doc.cover,
    hours: Math.max(1, Math.round(courseMinutes(doc.units) / 60)),
    units: doc.units.map((u) => ({
      title: u.title,
      summary: u.summary,
      lessons: u.lessons.map((l) => ({
        title: l.title,
        // A PDF walkthrough needs the author's file, which isn't shared: teach it on the board.
        kind: l.kind === "pdf" ? "whiteboard" : l.kind,
        minutes: l.minutes,
        objectives: l.objectives,
        ...(l.sources.some((s) => s.web) ? { sources: l.sources.filter((s) => s.web).map((s) => ({ web: s.web })) } : {}),
      })),
    })),
  };
  const name = `${slug}.json`;
  return new Response(JSON.stringify(template, null, 2) + "\n", {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
});
