import { after } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, type QuizAttemptDoc } from "@/lib/server/db";
import { handler, json, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { ownedMaterial } from "@/lib/study/common";
import { gradeQuiz, quizContent, updateWeakSpots } from "@/lib/study/quiz";
import { attemptReview } from "@/lib/study/review";
import { recordStudy } from "@/lib/study/days";
import { updatePersona } from "@/lib/memory";

const Answer = z.union([z.number(), z.array(z.number()), z.boolean(), z.string().max(4000), z.null()]);
const Body = z.object({
  answers: z.record(z.string().max(20), Answer),
  timedOut: z.boolean().default(false),
});

/**
 * POST /api/materials/:id/attempts: submit a quiz. Grades it (short answers by the AI, with
 * partial credit), records weak topics, and returns the full review with explanations.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/materials/[id]/attempts">) => {
  const user = await requireUser(req);
  const body = await readJson(req, Body);
  await rateLimit(`quizsubmit:${user._id.toHexString()}`, 20, 60 * 10);
  const quiz = await ownedMaterial(user, (await ctx.params).id, "quiz");
  const { questions } = quizContent(quiz);
  const answers = Object.fromEntries(questions.map((q) => [q.id, body.answers[q.id] ?? null]));
  const results = await gradeQuiz(user, questions, answers);
  const weakTopics = await updateWeakSpots(user, quiz, questions, results);
  const doc: QuizAttemptDoc = {
    _id: new ObjectId(),
    quizId: quiz._id,
    userId: user._id,
    answers,
    results,
    score: results.reduce((s, r) => s + r.earned, 0),
    maxScore: results.reduce((s, r) => s + r.points, 0),
    weakTopics,
    timedOut: body.timedOut,
    createdAt: new Date(),
  };
  const c = await collections();
  await c.quizAttempts.insertOne(doc);
  await c.materials.updateOne({ _id: quiz._id }, { $set: { updatedAt: new Date() } });
  await recordStudy(user._id, { minutes: Math.max(5, questions.length * 1.5), sessions: 1 });
  // Spec 13: the persona learns from the result (merged delta, in the background).
  after(() =>
    updatePersona(
      user,
      `Quiz "${quiz.title}": scored ${doc.score}/${doc.maxScore}. Per topic: ${questions
        .map((q, i) => `${q.topic} ${results[i].earned}/${results[i].points}`)
        .join("; ")}. Weak topics: ${weakTopics.join(", ") || "none"}.`,
    ),
  );
  return json(await attemptReview(user, quiz, doc), 201);
});
