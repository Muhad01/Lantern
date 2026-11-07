import { collections } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { forgetModels, probeProvider } from "@/lib/server/providers";
import { credentialsToTest, KeyInput } from "@/lib/server/keys";

/**
 * POST /api/keys/test: "Test connection" (spec 03). Tests a key the user is typing, or, with no
 * key in the body, the saved one (updating its Connected / Invalid status). 5 tests a minute.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const input = await readJson(req, KeyInput);
  await rateLimit(
    `keytest:${user._id.toHexString()}`,
    5,
    60,
    "That's 5 tests this minute. Give it a moment and try again.",
  );

  const { creds, fromSaved } = await credentialsToTest(user, input);
  const result = await probeProvider(input.provider, creds);

  if (fromSaved) {
    const { apiKeys } = await collections();
    await apiKeys.updateOne(
      { userId: user._id, provider: input.provider },
      { $set: { status: result.ok ? "connected" : "invalid", lastTestedAt: new Date() } },
    );
    forgetModels(user._id, input.provider);
  }
  return result.ok
    ? json({
        ok: true,
        latencyMs: result.latencyMs,
        models: result.models.length ? result.models : result.allModels,
      })
    : json({ ok: false, message: result.message, rateLimited: result.rateLimited });
});
