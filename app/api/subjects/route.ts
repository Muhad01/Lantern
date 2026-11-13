import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";

/** GET /api/subjects: the user's subjects (folders) with file counts. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { subjects, files } = await collections();
  const list = await subjects.find({ userId: user._id }).sort({ name: 1 }).toArray();
  const counts = await files
    .aggregate<{
      _id: ObjectId | null;
      n: number;
    }>([{ $match: { userId: user._id } }, { $group: { _id: "$subjectId", n: { $sum: 1 } } }])
    .toArray();
  const byId = new Map(counts.map((c) => [c._id?.toHexString() ?? "none", c.n]));
  return json({
    subjects: list.map((s) => ({
      id: s._id.toHexString(),
      name: s.name,
      fileCount: byId.get(s._id.toHexString()) ?? 0,
    })),
    total: counts.reduce((a, c) => a + c.n, 0),
    unfiled: byId.get("none") ?? 0,
  });
});

/** POST /api/subjects { name }: "+ New subject". */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { name } = await readJson(
    req,
    z.object({ name: z.string().trim().min(1, "Name the subject.").max(60) }),
  );
  const { subjects } = await collections();
  if ((await subjects.countDocuments({ userId: user._id })) >= 100) {
    throw new HttpError(400, "That's a lot of subjects already.");
  }
  const doc = { _id: new ObjectId(), userId: user._id, name, createdAt: new Date() };
  try {
    await subjects.insertOne(doc);
  } catch {
    throw new HttpError(409, "You already have a subject with that name.");
  }
  return json({ subject: { id: doc._id.toHexString(), name, fileCount: 0 } }, 201);
});
