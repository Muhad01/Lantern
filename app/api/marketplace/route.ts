import { connection } from "next/server";
import { handler, json, requireUser } from "@/lib/server/http";
import { allTemplates, templateStats, toCard } from "@/lib/courses/templates";

/** GET /api/marketplace: every course template (official + community) with live stats (spec 11). */
export const GET = handler(async (req) => {
  await connection();
  await requireUser(req);
  const templates = await allTemplates();
  const stats = await templateStats(templates.map((t) => t.id));
  return json({ templates: templates.map((t) => toCard(t, stats(t.id))) });
});
