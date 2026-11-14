import { after, connection } from "next/server";
import { z } from "zod";
import { collections } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { parseId } from "@/lib/server/activities";
import { loadSession } from "@/lib/teach/view";
import { updatePersona } from "@/lib/memory";

type Ctx = RouteContext<"/api/sessions/[id]">;

/** GET /api/sessions/:id: plan, cursor, settings and every event, to start or resume (spec 07). */
export const GET = handler(async (req, ctx: Ctx) => {
  await connection();
  const user = await requireUser(req);
  const { activities } = await collections();
  const doc = await activities.findOne({ _id: parseId((await ctx.params).id), userId: user._id });
  if (!doc) throw new HttpError(404, "This session doesn't exist or was deleted.");
  return json({ session: await loadSession(user, doc) });
});

const Patch = z
  .object({
    status: z.enum(["active", "paused", "ended"]),
    settings: z
      .object({
        micMode: z.enum(["ptt", "vad"]),
        muted: z.boolean(),
        volume: z.number().min(0).max(1),
        annotationFont: z.enum(["hand", "standard"]),
        autoAdvance: z.boolean(),
        checkFrequency: z.enum(["off", "sometimes", "every"]),
        captions: z.boolean(),
        dots: z.boolean(),
      })
      .partial(),
  })
  .partial()
  .strict();

/** PATCH /api/sessions/:id: pause / leave / end, and session settings (mic mode, mute). */
export const PATCH = handler(async (req, ctx: Ctx) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);
  const { id } = await ctx.params;
  const { activities } = await collections();
  const set: Record<string, unknown> = {};
  if (body.status) set["session.status"] = body.status;
  for (const [k, v] of Object.entries(body.settings ?? {})) set[`session.settings.${k}`] = v;
  if (!Object.keys(set).length) return json({ ok: true });
  const r = await activities.updateOne(
    { _id: parseId(id), userId: user._id, session: { $exists: true } },
    // Leaving stops whatever turn is still streaming.
    {
      $set: set,
      ...(body.status === "ended" || body.status === "paused" ? { $inc: { "session.turn": 1 } } : {}),
    },
  );
  if (!r.matchedCount) throw new HttpError(404, "This session doesn't exist or was deleted.");
  if (body.status === "ended") {
    // Spec 13: summarise how the lesson went into the persona (in the background).
    after(async () => {
      const a = await activities.findOne({ _id: parseId(id) });
      if (!a?.session) return;
      const pts = a.plan?.points ?? [];
      const status = pts.map((p) => `${p.title}: ${a.session!.keypoints[p.id] ?? "not reached"}`).join("; ");
      await updatePersona(user, `Finished a ${a.type} lesson "${a.title}". Keypoints: ${status || a.plan?.keypoints.join("; ")}.`);
    });
  }
  return json({ ok: true });
});
