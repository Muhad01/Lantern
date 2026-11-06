import { connection } from "next/server";
import { z } from "zod";
import { collections, type UserDoc } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { toMe } from "@/lib/server/profile";
import { LANGUAGE_CODES } from "@/lib/shared/languages";
import { PROVIDER_IDS } from "@/lib/shared/providers";
import { EXPLANATION_MODE_IDS, SLOT_IDS, VOICE_PERSONA_IDS } from "@/lib/shared/settings";
import { HHMM, proactivePrefs, validTimeZone } from "@/lib/shared/feed";

/** GET /api/me: the signed-in user's profile and settings. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  return json(await toMe(user));
});

const SlotChoice = z.object({
  provider: z.union([z.enum(PROVIDER_IDS), z.literal("local"), z.literal("browser")]),
  model: z.string().trim().min(1).max(200),
});

const Patch = z
  .object({
    fullName: z.string().trim().min(1, "Your name can't be empty.").max(80),
    language: z.enum(LANGUAGE_CODES),
    onboardingStep: z.enum(["language", "intro", "connect"]),
    completeOnboarding: z.literal(true),
    /** true marks the Home tour done; false resets it so it plays again ("Replay tour"). */
    tourCompleted: z.boolean(),
    whiteboardTourCompleted: z.boolean(),
    // Spec 02 preferences
    replyLanguage: z.union([z.literal("same"), z.enum(LANGUAGE_CODES)]),
    chatMode: z.enum(["fast", "normal", "deep"]),
    /** Dismiss a right-rail card until its token (version/date) changes. */
    dismissCard: z.object({ id: z.string().max(40), token: z.string().max(80) }),
    changelogSeen: z.string().max(40),
    // Spec 03 settings
    /** Set one task slot; null returns it to the default. */
    modelSlot: z.object({ slot: z.enum(SLOT_IDS), choice: SlotChoice.nullable() }),
    explanationMode: z.enum(EXPLANATION_MODE_IDS),
    accessibility: z
      .object({
        reducedMotion: z.boolean(),
        captionSize: z.enum(["s", "m", "l"]),
        highContrast: z.boolean(),
        dyslexiaFont: z.boolean(),
      })
      .partial(),
    voice: z
      .object({
        persona: z.enum(VOICE_PERSONA_IDS),
        speed: z.number().min(0.5).max(3),
        autoListen: z.boolean(),
      })
      .partial(),
    dailyBudgetUsd: z.number().min(0).max(10_000).nullable(),
    removeAvatar: z.literal(true),
    // Spec 12 proactive settings (any subset)
    proactive: z
      .object({
        enabled: z.boolean(),
        sources: z.partialRecord(z.enum(["syllabus", "canvas", "planner", "flashcards", "quiz", "courses", "inactivity"]), z.boolean()),
        prepare: z.boolean(),
        prepareCapUsd: z.number().min(0).max(100),
        push: z.boolean(),
        email: z.boolean(),
        quietStart: z.string().regex(HHMM),
        quietEnd: z.string().regex(HHMM),
        types: z.partialRecord(z.enum(["briefing", "deadlines", "prepared"]), z.boolean()),
      })
      .partial(),
    timeZone: z.string().max(64).refine(validTimeZone, "Unknown time zone."),
    videoEnabled: z.boolean(),
  })
  .partial()
  .strict();

/** PATCH /api/me: profile, onboarding progress and settings. Users can only change their own row. */
export const PATCH = handler(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req, Patch);

  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  const put = <K extends keyof UserDoc>(k: K, v: UserDoc[K]) => {
    set[k] = v;
  };
  if (body.fullName !== undefined) put("fullName", body.fullName);
  if (body.language !== undefined) put("language", body.language);
  if (body.onboardingStep !== undefined) put("onboardingStep", body.onboardingStep);
  if (body.completeOnboarding) put("onboardingCompletedAt", user.onboardingCompletedAt ?? new Date());
  if (body.tourCompleted !== undefined) put("tourCompletedAt", body.tourCompleted ? new Date() : null);
  if (body.whiteboardTourCompleted !== undefined) {
    put("whiteboardTourCompletedAt", body.whiteboardTourCompleted ? new Date() : null);
  }
  if (body.replyLanguage !== undefined) put("replyLanguage", body.replyLanguage);
  if (body.chatMode !== undefined) put("chatMode", body.chatMode);
  if (body.changelogSeen !== undefined) put("changelogSeen", body.changelogSeen);
  if (body.dismissCard)
    set[`dismissedCards.${body.dismissCard.id.replace(/[.$]/g, "_")}`] = body.dismissCard.token;
  if (body.modelSlot) {
    const path = `modelSlots.${body.modelSlot.slot}`;
    if (body.modelSlot.choice) set[path] = body.modelSlot.choice;
    else unset[path] = "";
  }
  if (body.explanationMode !== undefined) put("explanationMode", body.explanationMode);
  for (const [k, v] of Object.entries(body.accessibility ?? {})) set[`accessibility.${k}`] = v;
  for (const [k, v] of Object.entries(body.voice ?? {})) set[`voice.${k}`] = v;
  if (body.dailyBudgetUsd !== undefined) put("dailyBudgetUsd", body.dailyBudgetUsd);
  if (body.proactive) {
    const cur = proactivePrefs(user.proactive);
    const { sources, types, ...rest } = body.proactive;
    put("proactive", { ...cur, ...rest, sources: { ...cur.sources, ...sources }, types: { ...cur.types, ...types } });
  }
  if (body.timeZone !== undefined) put("timeZone", body.timeZone);
  if (body.videoEnabled !== undefined) put("videoEnabled", body.videoEnabled);

  const { users, avatars } = await collections();
  if (body.removeAvatar) {
    if (user.avatarFileId) await avatars.delete(user.avatarFileId).catch(() => {});
    put("avatarFileId", null);
    put("avatarUrl", null);
  }

  if (!Object.keys(set).length && !Object.keys(unset).length) return json(await toMe(user));
  const update: Record<string, Record<string, unknown>> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  const updated = await users.findOneAndUpdate({ _id: user._id }, update, { returnDocument: "after" });
  return json(await toMe(updated ?? user));
});
