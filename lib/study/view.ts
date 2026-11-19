import "server-only";
import { collections, type MaterialDoc, type UserDoc } from "@/lib/server/db";
import {
  DEFAULT_CHEATSHEET_LAYOUT,
  type CheatsheetContent,
  type CheatsheetLayout,
  type GapReportContent,
  type MaterialView,
  type RatingValue,
} from "@/lib/shared/study";
import { citedFiles, fileNames, nameCitations, toSummary } from "./common";
import { previewIntervals, toFlashcard } from "./fsrs";
import { planSettings, rescheduleMissed, toPlanItem } from "./plan";
import { publicQuestion, quizContent } from "./quiz";

export async function materialView(
  user: UserDoc,
  doc: MaterialDoc,
  opts: { today?: string } = {},
): Promise<MaterialView> {
  const c = await collections();
  const names = await fileNames(user, [...doc.sourceFileIds, ...citedFiles(doc.content)]);
  const summary = toSummary(doc, names);

  switch (doc.kind) {
    case "cheatsheet":
      return {
        kind: "cheatsheet",
        summary,
        content: nameCitations(doc.content as unknown as CheatsheetContent, names),
        layout: { ...DEFAULT_CHEATSHEET_LAYOUT, ...(doc.layout as Partial<CheatsheetLayout> | null) },
      };
    case "flashcards": {
      const docs = await c.flashcards.find({ deckId: doc._id }).sort({ position: 1 }).limit(2000).toArray();
      const now = new Date();
      const intervals: Record<string, Record<RatingValue, string>> = {};
      for (const d of docs) if (d.dueAt <= now) intervals[d._id.toHexString()] = previewIntervals(d.fsrs, now);
      const cardNames = await fileNames(user, docs.flatMap((d) => (d.source ? [d.source.fileId] : [])));
      return {
        kind: "flashcards",
        summary,
        cards: docs.map(toFlashcard).map((card) => nameCitations(card, cardNames)),
        intervals,
      };
    }
    case "quiz": {
      const q = quizContent(doc);
      const attempts = await c.quizAttempts.find({ quizId: doc._id }).sort({ createdAt: -1 }).limit(20).toArray();
      return {
        kind: "quiz",
        summary,
        questions: q.questions.map(publicQuestion),
        settings: q.settings,
        attempts: attempts.map((a) => ({
          id: a._id.toHexString(),
          score: a.score,
          maxScore: a.maxScore,
          weakTopics: a.weakTopics,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    }
    case "plan": {
      const moved = opts.today ? await rescheduleMissed(doc, opts.today) : 0;
      const items = await c.planItems.find({ planId: doc._id }).sort({ date: 1, position: 1 }).toArray();
      return { kind: "plan", summary, settings: planSettings(doc), items: items.map(toPlanItem), moved };
    }
    case "gap_report": {
      const content = nameCitations(doc.content as unknown as GapReportContent, names);
      return {
        kind: "gap_report",
        summary,
        content: { ...content, files: content.files.map((f) => ({ ...f, name: names.get(f.fileId) ?? "file" })) },
      };
    }
    default:
      return { kind: "notes", summary, markdown: String((doc.content as { markdown?: string }).markdown ?? "") };
  }
}
