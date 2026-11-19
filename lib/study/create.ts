import "server-only";
import { ObjectId } from "mongodb";
import { collections, type FlashcardDoc, type MaterialDoc, type PlanItemDoc, type UserDoc } from "@/lib/server/db";
import {
  DEFAULT_CHEATSHEET_LAYOUT,
  PLAN_ACTIVITIES,
  type CheatItem,
  type CheatItemKind,
  type CheatsheetContent,
  type CheatsheetLayout,
  type Citation,
  type GapReportContent,
  type MaterialKind,
  type PlanActivity,
  type PlanSettings,
  type QuizQuestion,
  type QuizSettings,
  type ToolConfig,
} from "@/lib/shared/study";
import { cite, citedFiles, nid, ownedFileIds } from "./common";
import { newCardState } from "./fsrs";

type Raw = Record<string, unknown>;
const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const cites = (v: unknown, owned: Set<string>) =>
  arr(v)
    .map((c) => cite(c, owned))
    .filter((c): c is Citation => Boolean(c))
    .slice(0, 6);
/** A single {file_id, page} given as two fields on the item. */
const flatCite = (o: Raw, owned: Set<string>) => cite({ file_id: o.file_id, page: o.page }, owned);

/** All file ids mentioned in a model-written payload (to check ownership once). */
function mentionedFiles(v: unknown): string[] {
  const out = new Set<string>();
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") {
      const o = x as Raw;
      if (typeof o.file_id === "string") out.add(o.file_id);
      Object.values(o).forEach(walk);
    }
  };
  walk(v);
  return [...out];
}

export type Created = { materialId: string; kind: MaterialKind; title: string; description: string; count: number };

async function insertMaterial(
  user: UserDoc,
  m: Omit<MaterialDoc, "_id" | "userId" | "createdAt" | "updatedAt">,
): Promise<MaterialDoc> {
  const now = new Date();
  const doc: MaterialDoc = { _id: new ObjectId(), userId: user._id, createdAt: now, updatedAt: now, ...m };
  const { materials } = await collections();
  await materials.insertOne(doc);
  return doc;
}

const created = (d: MaterialDoc): Created => ({
  materialId: d._id.toHexString(),
  kind: d.kind,
  title: d.title,
  description: d.description,
  count: d.count ?? 0,
});

const sources = (content: unknown, extra: string[] = []) =>
  [...new Set([...citedFiles(content), ...extra])].filter(ObjectId.isValid).map((i) => new ObjectId(i));

// ---------- Cheatsheet ----------

const ITEM_KINDS: CheatItemKind[] = ["bullet", "formula", "example", "table", "diagram"];

export function normalizeCheatsheet(input: Raw, owned: Set<string>): CheatsheetContent {
  const sections = arr(input.sections)
    .slice(0, 60)
    .map((s) => {
      const so = s as Raw;
      const items = arr(so.items)
        .slice(0, 40)
        .map((i): CheatItem | null => {
          const io = i as Raw;
          const kind = ITEM_KINDS.includes(io.kind as CheatItemKind) ? (io.kind as CheatItemKind) : "bullet";
          const item: CheatItem = { id: str(io.id, 20) || nid(), kind, citations: cites(io.citations, owned) };
          const flat = flatCite(io, owned);
          if (flat && !item.citations.length) item.citations = [flat];
          if (str(io.term, 80)) item.term = str(io.term, 80);
          if (str(io.text)) item.text = str(io.text, 1200);
          if (kind === "formula") item.latex = str(io.latex, 600);
          if (kind === "table")
            item.rows = arr(io.rows)
              .slice(0, 12)
              .map((r) =>
                arr(r)
                  .slice(0, 6)
                  .map((c) => str(String(c ?? ""), 200)),
              );
          if (kind === "diagram") item.mermaid = str(io.mermaid, 2000);
          const empty =
            (kind === "formula" && !item.latex) ||
            (kind === "table" && !item.rows?.length) ||
            (kind === "diagram" && !item.mermaid) ||
            ((kind === "bullet" || kind === "example") && !item.text);
          return empty ? null : item;
        })
        .filter((i): i is CheatItem => Boolean(i));
      return { id: str(so.id, 20) || nid(), title: str(so.title, 120) || "Section", items };
    })
    .filter((s) => s.items.length);
  const mistakes = arr(input.mistakes)
    .map((m) => str(m, 300))
    .filter(Boolean)
    .slice(0, 8);
  return { sections, mistakes };
}

export async function createCheatsheet(user: UserDoc, input: Raw, activityId: ObjectId | null, cfg?: ToolConfig | null) {
  const owned = await ownedFileIds(user, mentionedFiles(input));
  const content = normalizeCheatsheet(input, owned);
  if (!content.sections.length) return { error: "The cheatsheet had no sections. Write at least one section with items." };
  const compact = cfg?.density === "compact";
  const layout: CheatsheetLayout = {
    ...DEFAULT_CHEATSHEET_LAYOUT,
    columns: compact ? 4 : (cfg?.pages ?? 1) >= 4 ? 2 : 3,
    fontPt: compact ? 7 : (cfg?.pages ?? 1) >= 4 ? 10 : 8,
  };
  const doc = await insertMaterial(user, {
    kind: "cheatsheet",
    title: str(input.title, 120) || "Cheatsheet",
    description: str(input.description, 400),
    sourceFileIds: sources(content),
    content: content as unknown as Raw,
    layout: layout as unknown as Raw,
    activityId,
    count: content.sections.length,
  });
  return created(doc);
}

// ---------- Flashcards ----------

export function normalizeCards(input: unknown, owned: Set<string>) {
  return arr(input)
    .slice(0, 200)
    .map((c) => {
      const o = c as Raw;
      const front = str(o.front, 600);
      const back = str(o.back, 1200);
      if (!front || !back) return null;
      const difficulty = o.difficulty === "easy" || o.difficulty === "hard" ? o.difficulty : "medium";
      return {
        front,
        back,
        tags: arr(o.tags)
          .map((t) => str(t, 40))
          .filter(Boolean)
          .slice(0, 6),
        difficulty: difficulty as FlashcardDoc["difficulty"],
        source: (flatCite(o, owned) ?? cites(o.citations, owned)[0] ?? null) as Citation | null,
      };
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
}

export async function insertCards(
  user: UserDoc,
  deckId: ObjectId,
  cards: ReturnType<typeof normalizeCards>,
): Promise<number> {
  if (!cards.length) return 0;
  const c = await collections();
  const last = await c.flashcards.find({ deckId }).sort({ position: -1 }).limit(1).next();
  const now = new Date();
  const state = newCardState(now);
  const docs: FlashcardDoc[] = cards.map((card, i) => ({
    _id: new ObjectId(),
    deckId,
    userId: user._id,
    ...card,
    source: card.source ? { fileId: card.source.fileId, page: card.source.page } : null,
    fsrs: state,
    dueAt: now,
    position: (last?.position ?? -1) + 1 + i,
    createdAt: now,
  }));
  await c.flashcards.insertMany(docs);
  const count = await c.flashcards.countDocuments({ deckId });
  await c.materials.updateOne({ _id: deckId }, { $set: { count, updatedAt: now } });
  return docs.length;
}

export async function createDeck(user: UserDoc, input: Raw, activityId: ObjectId | null) {
  const owned = await ownedFileIds(user, mentionedFiles(input));
  const cards = normalizeCards(input.cards, owned);
  if (!cards.length) return { error: "No valid cards (each needs a front and a back)." };
  const doc = await insertMaterial(user, {
    kind: "flashcards",
    title: str(input.title, 120) || "Flashcards",
    description: str(input.description, 400),
    sourceFileIds: sources(cards.map((c) => c.source)),
    content: {},
    layout: null,
    activityId,
    count: 0,
  });
  await insertCards(user, doc._id, cards);
  return { ...created(doc), count: cards.length };
}

// ---------- Quiz ----------

export function normalizeQuestions(input: unknown, owned: Set<string>): QuizQuestion[] {
  return arr(input)
    .slice(0, 50)
    .map((q): QuizQuestion | null => {
      const o = q as Raw;
      const type = String(o.type ?? "mcq") as QuizQuestion["type"];
      const prompt = str(o.prompt ?? o.question, 1500);
      if (!prompt) return null;
      const base = {
        id: nid(),
        prompt,
        explanation: str(o.explanation, 1500),
        topic: str(o.topic, 80) || "General",
        citation: flatCite(o, owned) ?? cites(o.citations, owned)[0] ?? null,
        points: Math.min(10, Math.max(1, Number(o.points) || 1)),
      };
      const options = arr(o.options)
        .map((x) => str(String(x ?? ""), 400))
        .filter(Boolean)
        .slice(0, 8);
      const a = o.answer;
      switch (type) {
        case "mcq": {
          const idx = Number(a);
          if (options.length < 2 || !Number.isInteger(idx) || idx < 0 || idx >= options.length) return null;
          return { ...base, type, options, answer: idx };
        }
        case "multi": {
          const idxs = [...new Set(arr(a).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < options.length);
          if (options.length < 2 || !idxs.length) return null;
          return { ...base, type, options, answer: idxs.sort((x, y) => x - y) };
        }
        case "tf": {
          const b = a === true || a === "true" || a === "True" ? true : a === false || a === "false" || a === "False" ? false : null;
          return b === null ? null : { ...base, type, answer: b };
        }
        case "numeric": {
          const n = Number(a);
          if (!Number.isFinite(n)) return null;
          const tol = Number(o.tolerance);
          return {
            ...base,
            type,
            answer: n,
            tolerance: Number.isFinite(tol) && tol >= 0 ? tol : Math.abs(n) * 0.01,
            unit: str(o.unit, 20) || undefined,
          };
        }
        case "short": {
          const model = str(a, 1500);
          if (!model) return null;
          const rubric = arr(o.rubric)
            .map((r) => str(r, 200))
            .filter(Boolean)
            .slice(0, 6);
          return {
            ...base,
            type,
            answer: model,
            rubric: rubric.length ? rubric : [model],
            points: Math.max(base.points, rubric.length || 1),
          };
        }
        default:
          return null;
      }
    })
    .filter((q): q is QuizQuestion => Boolean(q));
}

export async function createQuiz(user: UserDoc, input: Raw, activityId: ObjectId | null, cfg?: ToolConfig | null) {
  const owned = await ownedFileIds(user, mentionedFiles(input));
  const questions = normalizeQuestions(input.questions, owned);
  if (!questions.length) return { error: "No valid questions. Check each question's type, options and answer." };
  const timer = cfg?.timer ?? "off";
  const settings: QuizSettings = {
    difficulty: (["easy", "medium", "hard", "mixed"] as const).includes(input.difficulty as never)
      ? (input.difficulty as QuizSettings["difficulty"])
      : (cfg?.difficulty ?? "mixed"),
    timer,
    seconds: timer === "off" ? 0 : Math.round((cfg?.timerMinutes ?? (timer === "question" ? 1 : 10)) * 60),
  };
  const doc = await insertMaterial(user, {
    kind: "quiz",
    title: str(input.title, 120) || "Quiz",
    description: str(input.description, 400),
    sourceFileIds: sources(questions.map((q) => q.citation)),
    content: { questions, settings } as unknown as Raw,
    layout: null,
    activityId,
    count: questions.length,
  });
  return created(doc);
}

// ---------- Study plan ----------

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function createPlan(user: UserDoc, input: Raw, activityId: ObjectId | null, cfg?: ToolConfig | null) {
  const exams = arr(input.exams ?? cfg?.exams)
    .map((e) => ({ name: str((e as Raw).name, 120) || "Exam", date: str((e as Raw).date, 10) }))
    .filter((e) => DATE.test(e.date))
    .slice(0, 10);
  const hours = arr(input.hours_per_day ?? cfg?.hoursPerDay).map(Number);
  const settings: PlanSettings = {
    exams,
    hoursPerDay: hours.length === 7 && hours.every((h) => h >= 0 && h <= 16) ? hours : [2, 2, 2, 2, 2, 2, 2],
    restDays: arr(input.rest_days ?? cfg?.restDays)
      .map(Number)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    startDate: DATE.test(str(input.start_date)) ? str(input.start_date) : (cfg?.startDate ?? new Date().toISOString().slice(0, 10)),
  };
  const items = arr(input.items)
    .slice(0, 300)
    .map((i) => {
      const o = i as Raw;
      const date = str(o.date, 10);
      const topic = str(o.topic, 200);
      if (!DATE.test(date) || !topic) return null;
      return {
        date,
        topic,
        activity: (PLAN_ACTIVITIES.includes(o.activity as PlanActivity) ? o.activity : "review") as PlanActivity,
        minutes: Math.min(480, Math.max(5, Math.round(Number(o.minutes) || 30))),
        details: str(o.details, 400),
      };
    })
    .filter((i): i is NonNullable<typeof i> => Boolean(i))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!items.length) return { error: "The plan had no valid items (each needs a YYYY-MM-DD date and a topic)." };
  const fileIds = arr(input.file_ids).map(String);
  const owned = await ownedFileIds(user, fileIds);
  const doc = await insertMaterial(user, {
    kind: "plan",
    title: str(input.title, 120) || "Study plan",
    description: str(input.description, 400),
    sourceFileIds: [...owned].map((i) => new ObjectId(i)),
    content: settings as unknown as Raw,
    layout: null,
    activityId,
    count: items.length,
  });
  const c = await collections();
  await c.planItems.insertMany(
    items.map(
      (it, i): PlanItemDoc => ({
        _id: new ObjectId(),
        planId: doc._id,
        userId: user._id,
        ...it,
        status: "todo",
        rescheduledFrom: null,
        linkedSessionId: null,
        position: i,
      }),
    ),
  );
  return created(doc);
}

// ---------- Gap report (blind-spot finder) ----------

export async function createGapReport(user: UserDoc, input: Raw, activityId: ObjectId | null) {
  const owned = await ownedFileIds(user, mentionedFiles(input));
  const files = arr(input.files)
    .map((f) => ({ fileId: str((f as Raw).file_id, 24), role: str((f as Raw).role, 40) || "material" }))
    .filter((f) => owned.has(f.fileId));
  const one = (v: unknown) => {
    const o = (v ?? {}) as Raw;
    return { text: str(o.text, 800), citation: flatCite(o, owned) ?? cites(o.citations, owned)[0] ?? null };
  };
  const content: GapReportContent = {
    files: files.map((f) => ({ ...f, name: "" })),
    missed: arr(input.missed)
      .slice(0, 40)
      .map((m) => {
        const o = m as Raw;
        return {
          id: nid(),
          topic: str(o.topic, 160),
          importance: Math.min(5, Math.max(1, Math.round(Number(o.importance) || 3))),
          why: str(o.why, 600),
          citations: cites(o.citations, owned),
        };
      })
      .filter((m) => m.topic)
      .sort((a, b) => b.importance - a.importance),
    contradictions: arr(input.contradictions)
      .slice(0, 20)
      .map((x) => {
        const o = x as Raw;
        return { id: nid(), topic: str(o.topic, 160), a: one(o.a), b: one(o.b), note: str(o.note, 600) };
      })
      .filter((x) => x.topic && x.a.text && x.b.text),
    shaky: arr(input.shaky)
      .slice(0, 30)
      .map((x) => {
        const o = x as Raw;
        return {
          id: nid(),
          topic: str(o.topic, 160),
          issue: str(o.issue, 600),
          correction: str(o.correction, 600),
          citations: cites(o.citations, owned),
        };
      })
      .filter((x) => x.topic && x.issue),
    status: {},
  };
  const total = content.missed.length + content.contradictions.length + content.shaky.length;
  if (!total) return { error: "The report was empty. List at least one missed topic, contradiction or shaky spot." };
  const doc = await insertMaterial(user, {
    kind: "gap_report",
    title: str(input.title, 120) || "Blind spots",
    description: str(input.description, 400),
    sourceFileIds: sources(content, files.map((f) => f.fileId)),
    content: content as unknown as Raw,
    layout: null,
    activityId,
    count: total,
  });
  // Unreviewed items feed Weak spots in the Learning Feed (spec 12).
  const c = await collections();
  const now = new Date();
  const spots = [
    ...content.missed.map((m) => ({ itemId: m.id, topic: m.topic, detail: m.why || "Missing from your notes" })),
    ...content.shaky.map((s) => ({ itemId: s.id, topic: s.topic, detail: s.issue })),
    ...content.contradictions.map((x) => ({ itemId: x.id, topic: x.topic, detail: x.note || "Your sources disagree" })),
  ];
  if (spots.length)
    await c.weakSpots.insertMany(
      spots.map((s) => ({
        _id: new ObjectId(),
        userId: user._id,
        topic: s.topic,
        detail: s.detail,
        source: { kind: "gap_report" as const, materialId: doc._id, itemId: s.itemId },
        createdAt: now,
        resolvedAt: null,
      })),
    );
  return created(doc);
}

// ---------- Notes ----------

export async function createNote(
  user: UserDoc,
  kind: "summary" | "notes" | "practice_questions",
  title: string,
  markdown: string,
  activityId: ObjectId | null,
  fileIds: string[] = [],
) {
  const owned = await ownedFileIds(user, fileIds);
  const doc = await insertMaterial(user, {
    kind,
    title: title.slice(0, 120) || "Notes",
    description: markdown.replace(/[#*_>`$]/g, "").replace(/\s+/g, " ").trim().slice(0, 200),
    sourceFileIds: [...owned].map((i) => new ObjectId(i)),
    content: { markdown: markdown.slice(0, 100_000) },
    layout: null,
    activityId,
    count: null,
  });
  return created(doc);
}
