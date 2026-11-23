import "server-only";
import { Binary, ObjectId } from "mongodb";
import { collections, type UserDoc } from "@/lib/server/db";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { HttpError } from "@/lib/server/http";
import { canvas, LmsError } from "./canvas";
import type { LmsConnection, LmsProvider } from "./types";

/** Registered LMS plugins. Add new ones here. */
export const LMS_PROVIDERS: Record<string, LmsProvider> = { canvas };

export async function saveConnection(
  user: UserDoc,
  kind: "canvas",
  baseUrl: string,
  token: string,
  accountName: string,
) {
  const { integrations } = await collections();
  const enc = encryptSecret(token);
  await integrations.updateOne(
    { userId: user._id, kind },
    {
      $set: {
        baseUrl,
        ciphertext: new Binary(enc.ciphertext),
        iv: new Binary(enc.iv),
        authTag: new Binary(enc.authTag),
        last4: token.slice(-4),
        accountName,
        status: "connected",
      },
      $setOnInsert: { _id: new ObjectId(), createdAt: new Date(), lastSyncAt: null },
    },
    { upsert: true },
  );
}

/** Decrypted connection for server-side calls only. */
export async function connectionFor(user: UserDoc, kind: "canvas"): Promise<LmsConnection> {
  const { integrations } = await collections();
  const doc = await integrations.findOne({ userId: user._id, kind });
  if (!doc) throw new HttpError(400, "Connect Canvas first in Settings › Integrations.");
  return {
    baseUrl: doc.baseUrl,
    token: decryptSecret({
      ciphertext: Buffer.from(doc.ciphertext.buffer),
      iv: Buffer.from(doc.iv.buffer),
      authTag: Buffer.from(doc.authTag.buffer),
    }),
  };
}

/** Runs an LMS call, turning plugin errors into HTTP errors and marking dead tokens invalid. */
export async function lms<T>(
  user: UserDoc,
  kind: "canvas",
  fn: (p: LmsProvider, c: LmsConnection) => Promise<T>,
): Promise<T> {
  const c = await connectionFor(user, kind);
  try {
    return await fn(LMS_PROVIDERS[kind], c);
  } catch (err) {
    if (err instanceof LmsError) {
      if (err.status === 401) {
        const { integrations } = await collections();
        await integrations.updateOne({ userId: user._id, kind }, { $set: { status: "invalid" } });
      }
      throw new HttpError(err.status === 401 ? 401 : 400, err.message);
    }
    throw err;
  }
}
