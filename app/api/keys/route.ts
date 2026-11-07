import { connection } from "next/server";
import { Binary, ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { encryptSecret } from "@/lib/server/crypto";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import {
  forgetModels,
  FREE_TIER_DEFAULT,
  probeProvider,
  serverConfiguredProviders,
} from "@/lib/server/providers";
import { credentialsToTest, KeyInput, summary } from "@/lib/server/keys";

/** GET /api/keys: the user's providers. Only last4 + status, never the key (spec 03). */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { apiKeys } = await collections();
  const docs = await apiKeys.find({ userId: user._id }).toArray();
  return json({ keys: docs.map(summary), serverProviders: serverConfiguredProviders() });
});

/**
 * POST /api/keys: Save. Tests the key first and stores it only if it works, encrypted with
 * AES-256-GCM. The plaintext key is never returned or logged.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const input = await readJson(req, KeyInput);
  await rateLimit(
    `keysave:${user._id.toHexString()}`,
    10,
    60,
    "Too many saves this minute. Try again shortly.",
  );

  const { creds } = await credentialsToTest(user, input);
  const result = await probeProvider(input.provider, creds);
  if (!result.ok) return json({ ok: false, message: result.message });

  const { apiKeys } = await collections();
  const enc = creds.key ? encryptSecret(creds.key) : null;
  const now = new Date();
  const saved = await apiKeys.findOneAndUpdate(
    { userId: user._id, provider: input.provider },
    {
      $set: {
        ciphertext: enc ? new Binary(enc.ciphertext) : null,
        iv: enc ? new Binary(enc.iv) : null,
        authTag: enc ? new Binary(enc.authTag) : null,
        last4: creds.key ? creds.key.slice(-4) : null,
        baseUrl: creds.baseUrl,
        modelId: creds.modelId,
        plan: input.plan ?? (FREE_TIER_DEFAULT.has(input.provider) ? "free" : "paid"),
        status: "connected",
        lastTestedAt: now,
      },
      $setOnInsert: { _id: new ObjectId(), createdAt: now },
    },
    { upsert: true, returnDocument: "after" },
  );
  forgetModels(user._id, input.provider);
  return json({ ok: true, models: result.models.length, key: saved ? summary(saved) : null });
});
