import { after, connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";
import { discoverIsStale, refreshDiscover } from "@/lib/server/discover";

const PAGE = 5;
let refreshing = false;

/**
 * GET /api/discover?page=N: five headlines per page for "Latest stuff to learn" (spec 04).
 * When the cache is older than 6 hours it refreshes from RSS after responding (or right away
 * when there's nothing to show yet). /api/cron/discover can also refresh on a schedule.
 */
export const GET = handler(async (req) => {
  await connection();
  await requireUser(req);
  const page = Math.max(0, Number(req.nextUrl.searchParams.get("page")) || 0);
  const { discover } = await collections();

  const total = await discover.countDocuments();
  if (total === 0 && !refreshing) {
    refreshing = true;
    await refreshDiscover().finally(() => (refreshing = false));
  } else if (!refreshing && (await discoverIsStale())) {
    refreshing = true;
    after(() => refreshDiscover().finally(() => (refreshing = false)));
  }

  const count = await discover.countDocuments();
  const pages = Math.max(1, Math.ceil(Math.min(count, 50) / PAGE));
  const p = page % pages;
  const items = await discover
    .find({})
    .sort({ publishedAt: -1 })
    .skip(p * PAGE)
    .limit(PAGE)
    .toArray();
  return json({
    page: p,
    pages,
    items: items.map((i) => ({
      title: i.title,
      url: i.url,
      source: i.source,
      publishedAt: i.publishedAt?.toISOString() ?? null,
    })),
  });
});
