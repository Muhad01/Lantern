import { Readable } from "node:stream";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { toMe } from "@/lib/server/profile";

const MAX_BYTES = 1024 * 1024;
const TYPES: Record<string, number[]> = {
  // Magic numbers, so the stored type matches the real bytes.
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/webp": [0x52, 0x49, 0x46, 0x46],
};

/** POST /api/avatar/upload (multipart, field "file"): stores the avatar in GridFS. PNG/JPEG/WebP, ≤ 1 MB. */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`avatar:${user._id.toHexString()}`, 10, 60 * 60);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image to upload.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "That image is over 1 MB. Try a smaller one.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = Object.entries(TYPES).find(([, sig]) => sig.every((b, i) => bytes[i] === b))?.[0];
  if (!type) throw new HttpError(415, "Use a PNG, JPEG or WebP image.");

  const { users, avatars } = await collections();
  const id = await new Promise<import("mongodb").ObjectId>((resolve, reject) => {
    const upload = avatars.openUploadStream(`avatar-${user._id.toHexString()}`, {
      metadata: { userId: user._id, contentType: type },
    });
    Readable.from(bytes)
      .pipe(upload)
      .on("error", reject)
      .on("finish", () => resolve(upload.id));
  });
  if (user.avatarFileId) await avatars.delete(user.avatarFileId).catch(() => {});
  const updated = await users.findOneAndUpdate(
    { _id: user._id },
    { $set: { avatarFileId: id } },
    { returnDocument: "after" },
  );
  return json(await toMe(updated ?? user));
});
