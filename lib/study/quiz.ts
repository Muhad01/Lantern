import "server-only";
import { ObjectId } from "mongodb";
import { collections, type MaterialDoc, type UserDoc } from "@/lib/server/db";
import type { PublicQuestion, QuestionResult, QuizAnswer, QuizQuestion, QuizSettings } from "@/lib/shared/study";
import { generateJson } from "./common";

export type QuizContentDoc = { questions: QuizQuestion[]; settings: QuizSettings };

export const quizContent = (m: MaterialDoc) => m.content as unknown as QuizContentDoc;

export function publicQuestion(q: QuizQuestion): PublicQuestion {
  return { id: q.id, type: q.type, prompt: q.prompt, options: q.options, unit: q.unit, points: q.points, topic: q.topic };
}

const round = (n: number) => Math.round(n * 2) / 2;

/** Grades every question; short answers go to the model with their rubric (partial credit). */
export async function gradeQuiz(
  user: UserDoc,
  questions: QuizQuestion[],
  answers: Record<string, QuizAnswer>,
): Promise<QuestionResult[]> {
  const results = new Map<string, QuestionResult>();
  const shorts: QuizQuestion[] = [];

  for (const q of questions) {
    const a = answers[q.id];
    const blank =
      a === null || a === undefined || (typeof a === "string" && !a.trim()) || (Array.isArray(a) && !a.length);
    if (blank) {
      results.set(q.id, { questionId: q.id, earned: 0, points: q.points, verdict: "unanswered", feedback: "Not answered." });
      continue;
    }
    switch (q.type) {
      case "mcq":
      case "tf": {
        // The API also accepts strings: "false" must not read as true.
        const ok = q.type === "tf" ? (a === true || a === "true") === q.answer : Number(a) === q.answer;
        results.set(q.id, {
          questionId: q.id,
          earned: ok ? q.points : 0,
          points: q.points,
          verdict: ok ? "correct" : "wrong",
          feedback: ok ? "Correct." : "Not quite.",
        });
        break;
      }
      case "multi": {
        const right = new Set(q.answer as number[]);
        const picked = new Set((Array.isArray(a) ? a : []).map(Number));
        const hits = [...picked].filter((i) => right.has(i)).length;
        const wrong = picked.size - hits;
        const frac = Math.max(0, (hits - wrong) / right.size);
        const earned = round(q.points * frac);
        results.set(q.id, {
          questionId: q.id,
          earned,
          points: q.points,
          verdict: frac === 1 && wrong === 0 ? "correct" : earned > 0 ? "partial" : "wrong",
          feedback:
            frac === 1 && wrong === 0
              ? "All the right options."
              : `${hits} of ${right.size} right option${right.size === 1 ? "" : "s"}${wrong ? `, ${wrong} wrong pick${wrong === 1 ? "" : "s"}` : ""}.`,
        });
        break;
      }
      case "numeric": {
        const n = Number(String(a).replace(",", "."));
        const ok = Number.isFinite(n) && Math.abs(n - Number(q.answer)) <= (q.tolerance ?? 0);
        results.set(q.id, {
          questionId: q.id,
          earned: ok ? q.points : 0,
          points: q.points,
          verdict: ok ? "correct" : "wrong",
          feedback: ok ? "Correct." : `Expected ${q.answer}${q.unit ? ` ${q.unit}` : ""}.`,
        });
        break;
      }
      case "short":
        shorts.push(q);
        break;
    }
  }

  if (shorts.length) {
    const graded = await gradeShort(user, shorts, answers);
    for (const q of shorts) results.set(q.id, graded.get(q.id)!);
  }
  return questions.map((q) => results.get(q.id)!);
}

async function gradeShort(
  user: UserDoc,
  qs: QuizQuestion[],
  answers: Record<string, QuizAnswer>,
): Promise<Map<string, QuestionResult>> {
  const out = new Map<string, QuestionResult>();
  let ai: { id: string; met: boolean[]; feedback: string }[] = [];
  try {
    const json = (await generateJson({
      user,
      task: "quiz_grading",
      slot: "main",
      instructions:
        "You grade short answers fairly. For each question, decide for every rubric point whether the learner's answer covers it (meaning matters, not wording; be lenient with spelling). Give one or two sentences of feedback addressed to the learner.",
      prompt: JSON.stringify(
        qs.map((q) => ({
          id: q.id,
          question: q.prompt,
          model_answer: q.answer,
          rubric: q.rubric,
          learner_answer: String(answers[q.id] ?? "").slice(0, 2000),
        })),
      ) + '\n\nReply as [{"id":"…","met":[true,false,…one per rubric point],"feedback":"…"}].',
      maxOutputTokens: 1500,
    })) as typeof ai;
    if (Array.isArray(json)) ai = json;
  } catch {
    ai = [];
  }
  for (const q of qs) {
    const rubric = q.rubric ?? [String(q.answer)];
    const g = ai.find((x) => x?.id === q.id);
    const met =
      g && Array.isArray(g.met) && g.met.length === rubric.length
        ? g.met.map(Boolean)
        : rubric.map((r) => overlap(String(answers[q.id] ?? ""), r) >= 0.5);
    const frac = met.filter(Boolean).length / rubric.length;
    const earned = round(q.points * frac);
    out.set(q.id, {
      questionId: q.id,
      earned,
      points: q.points,
      verdict: frac === 1 ? "correct" : earned > 0 ? "partial" : "wrong",
      feedback: g?.feedback ? String(g.feedback).slice(0, 600) : "Graded against the rubric (the AI grader was unavailable).",
      rubric: rubric.map((point, i) => ({ point, met: met[i] })),
    });
  }
  return out;
}

/** Share of a rubric point's key words that appear in the answer (fallback grading). */
function overlap(answer: string, point: string) {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
  const p = words(point);
  if (!p.size) return 0;
  const a = words(answer);
  return [...p].filter((w) => a.has(w)).length / p.size;
}

/** Topics scored under 60%: the weak topics of this attempt. */
export function weakTopicsOf(questions: QuizQuestion[], results: QuestionResult[]): string[] {
  const by = new Map<string, { earned: number; points: number }>();
  questions.forEach((q, i) => {
    const t = by.get(q.topic) ?? { earned: 0, points: 0 };
    t.earned += results[i].earned;
    t.points += results[i].points;
    by.set(q.topic, t);
  });
  return [...by.entries()].filter(([, t]) => t.points && t.earned / t.points < 0.6).map(([topic]) => topic);
}

/**
 * Feeds quiz results into Weak spots (and the learner persona via recall_memory): new weak topics
 * are added, topics from this quiz that are now solid (≥ 80%) are resolved.
 */
export async function updateWeakSpots(user: UserDoc, quiz: MaterialDoc, questions: QuizQuestion[], results: QuestionResult[]) {
  const c = await collections();
  const weak = weakTopicsOf(questions, results);
  const solid = new Set<string>();
  const by = new Map<string, { e: number; p: number }>();
  questions.forEach((q, i) => {
    const t = by.get(q.topic) ?? { e: 0, p: 0 };
    t.e += results[i].earned;
    t.p += results[i].points;
    by.set(q.topic, t);
  });
  for (const [topic, t] of by) if (t.p && t.e / t.p >= 0.8) solid.add(topic);
  const now = new Date();
  // Spec 12 topic_mastery: a running score per topic (half old, half this attempt).
  for (const [topic, t] of by) {
    if (!t.p) continue;
    const r = t.e / t.p;
    await c.topicMastery.updateOne(
      { userId: user._id, topic },
      [
        {
          $set: {
            mastery: { $cond: [{ $eq: [{ $type: "$mastery" }, "missing"] }, r, { $add: [{ $multiply: ["$mastery", 0.5] }, r * 0.5] }] },
            lastSeen: now,
          },
        },
      ],
      { upsert: true },
    );
  }
  if (solid.size)
    await c.weakSpots.updateMany(
      { userId: user._id, "source.materialId": quiz._id, topic: { $in: [...solid] }, resolvedAt: null },
      { $set: { resolvedAt: now } },
    );
  for (const topic of weak) {
    const t = by.get(topic)!;
    await c.weakSpots.updateOne(
      { userId: user._id, "source.materialId": quiz._id, topic, resolvedAt: null },
      {
        $set: { detail: `Scored ${Math.round((t.e / t.p) * 100)}% in "${quiz.title}"` },
        // userId, topic, source.materialId and resolvedAt are seeded from the filter.
        $setOnInsert: { _id: new ObjectId(), "source.kind": "quiz", createdAt: now },
      },
      { upsert: true },
    );
  }
  return weak;
}
