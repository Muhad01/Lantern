import "server-only";
import type { MaterialDoc, QuizAttemptDoc, UserDoc } from "@/lib/server/db";
import type { QuizAnswer, QuizAttempt, QuizQuestion } from "@/lib/shared/study";
import { fileNames, nameCitations } from "./common";
import { quizContent } from "./quiz";

export type AttemptReview = { attempt: QuizAttempt; questions: QuizQuestion[] };

/** A graded attempt with the full questions (answers, explanations, source pages) for review. */
export async function attemptReview(user: UserDoc, quiz: MaterialDoc, a: QuizAttemptDoc): Promise<AttemptReview> {
  const { questions } = quizContent(quiz);
  const names = await fileNames(user, questions.flatMap((q) => (q.citation ? [q.citation.fileId] : [])));
  return {
    attempt: {
      id: a._id.toHexString(),
      answers: a.answers as Record<string, QuizAnswer>,
      results: a.results,
      score: a.score,
      maxScore: a.maxScore,
      weakTopics: a.weakTopics,
      timedOut: a.timedOut,
      createdAt: a.createdAt.toISOString(),
    },
    questions: nameCitations(questions, names),
  };
}
