import { connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { json } from "@/lib/server/http";
import { refreshDiscover } from "@/lib/server/discover";

/** GET /api/cron/discover: refresh the discovery feed (spec 04: every 6 h). Bearer $CRON_SECRET. */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (
    !secret ||
    given.length !== secret.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(secret))
  ) {
    return json({ error: "Unauthorized" }, 401);
  }
  return json(await refreshDiscover());
}
