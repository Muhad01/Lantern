import { connection } from "next/server";
import { handler, HttpError, json, requireUser } from "@/lib/server/http";
import { lms } from "@/lib/integrations/lms";

/** GET /api/integrations/canvas/courses/:id: files in a course, grouped by module (step 2). */
export const GET = handler(async (req, ctx: RouteContext<"/api/integrations/canvas/courses/[id]">) => {
  await connection();
  const user = await requireUser(req);
  const { id } = await ctx.params;
  if (!/^\d{1,20}$/.test(id)) throw new HttpError(404, "Course not found.");
  return json({ files: await lms(user, "canvas", (p, c) => p.files(c, id)) });
});
