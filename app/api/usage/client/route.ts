import { z } from "zod";
import { ObjectId } from "mongodb";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { recordUsage } from "@/lib/ai/usage";

const Body = z.object({
  kind: z.enum(["tts", "stt"]),
  engine: z.string().trim().min(1).max(80),
  audioSeconds: z.number().min(0).max(3600),
  activityId: z.string().length(24).optional(),
});

/**
 * POST /api/usage/client: the browser reports on-device voice calls (Kokoro, Whisper, Web
 * Speech) so the usage meter sees every TTS/STT call, even free ones (spec 03).
 */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  await rateLimit(`usageclient:${user._id.toHexString()}`, 120, 60);
  await recordUsage({
    user,
    provider: "browser",
    model: body.engine,
    task: body.kind,
    slot: body.kind,
    audioSeconds: body.audioSeconds,
    activityId: body.activityId && ObjectId.isValid(body.activityId) ? new ObjectId(body.activityId) : null,
  });
  return json({ ok: true });
});
