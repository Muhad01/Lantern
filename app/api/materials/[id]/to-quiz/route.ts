import { assertSameOrigin, handler, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { generateJson, ownedMaterial } from "@/lib/study/common";
import { createQuiz } from "@/lib/study/create";

/** POST /api/materials/:id/to-quiz: practice questions → an interactive quiz (spec 10 §9). */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/to-quiz">) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`toquiz:${user._id.toHexString()}`, 10, 60 * 10);
  const doc = await ownedMaterial(user, (await ctx.params).id, ["practice_questions", "notes", "summary"]);
  const md = String((doc.content as { markdown?: string }).markdown ?? "").slice(0, 30_000);
  const out = (await generateJson({
    user,
    task: "quiz_convert",
    instructions: [
      "Turn practice questions into quiz JSON:",
      '{"title","description","questions":[{"type":"mcq|multi|tf|short|numeric","prompt","options"?,"answer","tolerance"?,"unit"?,"rubric"?,"explanation","topic"}]}.',
      "mcq answer = option index; multi = array of indexes; tf = true/false; numeric = number; short = model answer with a 1-4 point rubric.",
      "Keep the original questions and answers; write answers yourself only when missing.",
    ].join("\n"),
    prompt: md,
    maxOutputTokens: 6000,
  })) as Record<string, unknown>;
  const r = await createQuiz(user, { ...out, title: `${doc.title} (quiz)` }, doc.activityId);
  if ("error" in r) return json({ error: r.error }, 502);
  return json({ id: r.materialId }, 201);
});
