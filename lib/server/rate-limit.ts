import "server-only";
import { collections } from "./db";
import { HttpError } from "./http";

/**
 * Fixed-window rate limit stored in MongoDB, so it holds across server instances.
 * Throws 429 once `limit` hits within `windowSeconds`.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number, message?: string) {
  const { rateLimits } = await collections();
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const id = `${key}:${windowStart}`;
  const doc = await rateLimits.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((windowStart + windowSeconds) * 1000) } },
    { upsert: true, returnDocument: "after" },
  );
  if (doc && doc.count > limit) {
    const retryAfter = windowStart + windowSeconds - Math.floor(Date.now() / 1000);
    throw new HttpError(429, message || "Too many attempts. Please wait a moment and try again.", {
      retryAfter,
    });
  }
}
