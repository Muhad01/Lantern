import "server-only";
import { ObjectId } from "mongodb";
import { collections, type TokenDoc } from "./db";
import { randomToken, sha256 } from "./crypto";

const TTL = { verify: 24 * 60 * 60 * 1000, reset: 60 * 60 * 1000 };

/** Issues a one-time token (only its hash is stored). Older tokens of the same type are revoked. */
export async function issueToken(userId: ObjectId, type: TokenDoc["type"]): Promise<string> {
  const { tokens } = await collections();
  const token = randomToken();
  const now = new Date();
  await tokens.deleteMany({ userId, type });
  await tokens.insertOne({
    _id: new ObjectId(),
    tokenHash: sha256(token),
    userId,
    type,
    createdAt: now,
    expiresAt: new Date(now.getTime() + TTL[type]),
  });
  return token;
}

/** Atomically consumes a token; returns its user id, or null if invalid/expired/used. */
export async function consumeToken(token: string, type: TokenDoc["type"]): Promise<ObjectId | null> {
  const { tokens } = await collections();
  const doc = await tokens.findOneAndDelete({
    tokenHash: sha256(token),
    type,
    expiresAt: { $gt: new Date() },
  });
  return doc?.userId ?? null;
}

/** Checks a token without consuming it. */
export async function peekToken(token: string, type: TokenDoc["type"]): Promise<boolean> {
  const { tokens } = await collections();
  return Boolean(await tokens.findOne({ tokenHash: sha256(token), type, expiresAt: { $gt: new Date() } }));
}
