import { connection } from "next/server";
import { handler, json, requireUser } from "@/lib/server/http";
import { lms } from "@/lib/integrations/lms";

/** GET /api/integrations/canvas/courses: active Canvas courses ("Add from Canvas" step 1). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  return json({ courses: await lms(user, "canvas", (p, c) => p.courses(c)) });
});
