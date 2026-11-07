import { z } from "zod";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { collections } from "@/lib/server/db";
import { forgetModels } from "@/lib/server/providers";
import { providerIdOrThrow, summary } from "@/lib/server/keys";

type Ctx = RouteContext<"/api/keys/[provider]">;

const Patch = z.object({ plan: z.enum(["free", "paid"]) }).strict();

/** PATCH /api/keys/:provider: free/paid plan (free-tier calls cost $0 in the usage meter). */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const provider = providerIdOrThrow((await ctx.params).provider);
  const { plan } = await readJson(req, Patch);
  const { apiKeys } = await collections();
  const doc = await apiKeys.findOneAndUpdate(
    { userId: user._id, provider },
    { $set: { plan } },
    { returnDocument: "after" },
  );
  if (!doc) throw new HttpError(404, "No saved key for this provider.");
  return json({ key: summary(doc) });
});

/** DELETE /api/keys/:provider: removes the user's stored key for that provider. */
export const DELETE = handler(async (req, ctx: Ctx) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const provider = providerIdOrThrow((await ctx.params).provider);
  const { apiKeys } = await collections();
  await apiKeys.deleteOne({ userId: user._id, provider });
  forgetModels(user._id, provider);
  return json({ ok: true });
});
