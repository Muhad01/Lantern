import { connection } from "next/server";
import { handler, json, requireUser } from "@/lib/server/http";
import { historyRows } from "@/lib/server/history";
import { HISTORY_FILTERS, type HistoryFilter } from "@/lib/shared/memory";

const date = (v: string | null, end = false) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T${end ? "23:59:59.999" : "00:00:00"}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** GET /api/history?q=&type=all|chat|pdf|whiteboard|course|material&from=&to=: the History page (spec 13). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const p = req.nextUrl.searchParams;
  const t = p.get("type") as HistoryFilter | null;
  const rows = await historyRows(user, {
    q: p.get("q")?.trim() || undefined,
    type: t && HISTORY_FILTERS.some((f) => f.id === t) ? t : "all",
    from: date(p.get("from")),
    to: date(p.get("to"), true),
  });
  return json({ rows });
});
