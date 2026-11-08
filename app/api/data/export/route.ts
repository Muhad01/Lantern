import { after, connection } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { buildExport } from "@/lib/server/export";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** GET /api/data/export: the user's recent exports (newest first). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { exports } = await collections();
  const docs = await exports.find({ userId: user._id }).sort({ createdAt: -1 }).limit(5).toArray();
  return json({
    exports: docs.map((d) => ({
      id: d._id.toHexString(),
      status: d.status,
      sizeBytes: d.sizeBytes,
      createdAt: d.createdAt.toISOString(),
      expiresAt: d.expiresAt.toISOString(),
    })),
  });
});

/** POST /api/data/export: starts "Export all data" as a background job; the inbox says when it's ready. */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`export:${user._id.toHexString()}`, 3, 24 * 60 * 60, "You can export 3 times a day.");
  const { exports } = await collections();
  if (await exports.findOne({ userId: user._id, status: "running" })) {
    throw new HttpError(409, "An export is already being prepared.");
  }
  const now = new Date();
  const doc = {
    _id: new ObjectId(),
    userId: user._id,
    status: "running" as const,
    fileId: null,
    sizeBytes: null,
    createdAt: now,
    finishedAt: null,
    expiresAt: new Date(now.getTime() + WEEK),
  };
  await exports.insertOne(doc);
  after(() => buildExport(user, doc._id));
  return json({ id: doc._id.toHexString(), status: "running" }, 202);
});
