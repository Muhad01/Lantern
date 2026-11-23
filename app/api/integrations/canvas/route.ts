import { z } from "zod";
import { collections } from "@/lib/server/db";
import { assertSameOrigin, handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { canvas, LmsError, normaliseCanvasUrl } from "@/lib/integrations/lms/canvas";
import { saveConnection } from "@/lib/integrations/lms";

const Body = z.object({
  baseUrl: z.string().trim().min(4).max(300),
  token: z.string().trim().min(10, "Paste your Canvas access token.").max(500),
});

/**
 * POST /api/integrations/canvas: connect with the instance URL + a personal access token
 * (Canvas › Account › Settings › New access token). The token is verified, then encrypted.
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { baseUrl, token } = await readJson(req, Body);
  await rateLimit(`canvas:${user._id.toHexString()}`, 10, 60 * 60);
  let url: string;
  let accountName: string;
  try {
    url = normaliseCanvasUrl(baseUrl);
    ({ accountName } = await canvas.verify({ baseUrl: url, token }));
  } catch (err) {
    if (err instanceof LmsError) throw new HttpError(400, err.message);
    throw new HttpError(400, "Couldn't reach that Canvas address. Check it and try again.");
  }
  await saveConnection(user, "canvas", url, token, accountName);
  return json({ ok: true, accountName, baseUrl: url });
});

/** DELETE /api/integrations/canvas: disconnect (imported files stay). */
export const DELETE = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  const { integrations } = await collections();
  await integrations.deleteOne({ userId: user._id, kind: "canvas" });
  return json({ ok: true });
});
