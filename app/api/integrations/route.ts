import { connection } from "next/server";
import { collections } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";

/** GET /api/integrations: connection status per integration (never the token). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { integrations } = await collections();
  const docs = await integrations.find({ userId: user._id }).toArray();
  return json({
    integrations: docs.map((d) => ({
      kind: d.kind,
      baseUrl: d.baseUrl,
      accountName: d.accountName,
      last4: d.last4,
      status: d.status,
      lastSyncAt: d.lastSyncAt?.toISOString() ?? null,
    })),
  });
});
