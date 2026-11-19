/**
 * Study tools (spec 10): materials (cheatsheets, decks, quizzes, plans, notes, gap reports),
 * shared by the server, the agent tools and the editors.
 */

export const MATERIAL_KINDS = [
  "cheatsheet",
  "flashcards",
  "quiz",
  "plan",
  "summary",
  "notes",
  "practice_questions",
  "gap_report",
] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const MATERIAL_LABEL: Record<MaterialKind, string> = {
  cheatsheet: "Cheatsheet",
  flashcards: "Flashcards",
  quiz: "Quiz",
  plan: "Study plan",
  summary: "Summary",
  notes: "Study notes",
  practice_questions: "Practice questions",
  gap_report: "Gap report",
};

/** Where a material opens. */
export function materialHref(kind: MaterialKind, id: string): string {
  switch (kind) {
    case "cheatsheet":
      return `/cheatsheet/${id}`;
    case "flashcards":
      return `/flashcards/${id}`;
    case "quiz":
      return `/quiz/${id}`;
    case "plan":
      return `/planner/${id}`;
    case "gap_report":
      return `/gaps/${id}`;
    default:
      return `/notes/${id}`;
  }
}

export interface Citation {
  fileId: string;
  page: number;
  /** Filled in when the material is loaded (files can be renamed). */
  fileName?: string;
}

export interface MaterialSummary {
  id: string;
  kind: MaterialKind;
  title: string;
  description: string;
  sourceFiles: { id: string; name: string }[];
  /** Cards, questions, plan items… */
  count: number | null;
  createdAt: string;
  updatedAt: string;
}

// ---------- Cheatsheet ----------

export type CheatItemKind = "bullet" | "formula" | "example" | "table" | "diagram";

export interface CheatItem {
  id: string;
  kind: CheatItemKind;
  /** Markdown (inline maths allowed). */
  text?: string;
  /** formula */
  latex?: string;
  /** table: first row is the header */
  rows?: string[][];
  /** diagram: Mermaid source */
  mermaid?: string;
  /** Short highlighted keyword at the start of a bullet ("Bayes:"). */
  term?: string;
  citations: Citation[];
}

export interface CheatSection {
  id: string;
  title: string;
  items: CheatItem[];
}

export interface CheatsheetContent {
  sections: CheatSection[];
  mistakes: string[];
}

export type HighlightColor = "yellow" | "green" | "pink" | "blue";

export interface CheatsheetLayout {
  columns: 1 | 2 | 3 | 4;
  fontPt: number;
  highlights: boolean;
  highlightColor: HighlightColor;
  organize: "topic" | "source";
  /** Section ids in the learner's order (topic mode, after drag to reorder). */
  order: string[];
  paper: "a4" | "letter";
  showCitations: boolean;
}

export const DEFAULT_CHEATSHEET_LAYOUT: CheatsheetLayout = {
  columns: 3,
  fontPt: 8,
  highlights: true,
  highlightColor: "yellow",
  organize: "topic",
  order: [],
  paper: "a4",
  showCitations: true,
};

// ---------- Flashcards ----------

export type CardDifficulty = "easy" | "medium" | "hard";

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  tags: string[];
  difficulty: CardDifficulty;
  source: Citation | null;
  due: string;
  /** FSRS state: 0 new, 1 learning, 2 review, 3 relearning. */
  state: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
}

/** FSRS ratings (spec 10: 1–4 = Again/Hard/Good/Easy). */
export const RATINGS = [
  { value: 1, label: "Again", key: "1" },
  { value: 2, label: "Hard", key: "2" },
  { value: 3, label: "Good", key: "3" },
  { value: 4, label: "Easy", key: "4" },
] as const;
export type RatingValue = 1 | 2 | 3 | 4;

// ---------- Quiz ----------

export const QUESTION_TYPES = ["mcq", "multi", "tf", "short", "numeric"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  mcq: "Multiple choice",
  multi: "Multi-select",
  tf: "True / false",
  short: "Short answer",
  numeric: "Numeric",
};

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  /** mcq / multi */
  options?: string[];
  /** mcq: index · multi: indexes · tf: boolean · numeric: number · short: model answer */
  answer: number | number[] | boolean | string;
  /** numeric: accepted absolute error */
  tolerance?: number;
  unit?: string;
  /** short: points the grader looks for (partial credit per point) */
  rubric?: string[];
  explanation: string;
  topic: string;
  citation: Citation | null;
  points: number;
}

/** What the learner sees before submitting: no answers, explanations or rubrics. */
export type PublicQuestion = Pick<QuizQuestion, "id" | "type" | "prompt" | "options" | "unit" | "points" | "topic">;

export type TimerMode = "off" | "quiz" | "question";

export interface QuizSettings {
  difficulty: "easy" | "medium" | "hard" | "mixed";
  timer: TimerMode;
  /** Seconds for the whole quiz ("quiz") or for each question ("question"). */
  seconds: number;
}

export type QuizAnswer = number | number[] | boolean | string | null;

export interface QuestionResult {
  questionId: string;
  earned: number;
  points: number;
  verdict: "correct" | "partial" | "wrong" | "unanswered";
  feedback: string;
  /** short answers: which rubric points were met */
  rubric?: { point: string; met: boolean }[];
}

export interface QuizAttempt {
  id: string;
  answers: Record<string, QuizAnswer>;
  results: QuestionResult[];
  score: number;
  maxScore: number;
  weakTopics: string[];
  timedOut: boolean;
  createdAt: string;
}

// ---------- Study plan ----------

export const PLAN_ACTIVITIES = ["whiteboard", "flashcards", "quiz", "reading", "practice", "review"] as const;
export type PlanActivity = (typeof PLAN_ACTIVITIES)[number];
export const PLAN_ACTIVITY_LABEL: Record<PlanActivity, string> = {
  whiteboard: "Whiteboard session",
  flashcards: "Flashcards",
  quiz: "Quiz",
  reading: "Reading",
  practice: "Practice problems",
  review: "Review",
};

export interface PlanSettings {
  exams: { name: string; date: string }[];
  /** Hours available per weekday, Sunday = 0. */
  hoursPerDay: number[];
  restDays: number[];
  startDate: string;
}

export interface PlanItem {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  topic: string;
  activity: PlanActivity;
  minutes: number;
  details: string;
  status: "todo" | "done";
  /** Set when a missed item was moved to a later day. */
  rescheduledFrom: string | null;
  linkedSessionId: string | null;
}

// ---------- Notes & gap report ----------

export interface NotesContent {
  markdown: string;
}

export type GapStatus = "open" | "known" | "reviewed" | "carded";

export interface GapReportContent {
  files: { fileId: string; name: string; role: string }[];
  missed: { id: string; topic: string; importance: number; why: string; citations: Citation[] }[];
  contradictions: {
    id: string;
    topic: string;
    a: { text: string; citation: Citation | null };
    b: { text: string; citation: Citation | null };
    note: string;
  }[];
  shaky: { id: string; topic: string; issue: string; correction: string; citations: Citation[] }[];
  status: Record<string, GapStatus>;
}

export interface WeakSpot {
  id: string;
  topic: string;
  detail: string;
  source: { kind: "quiz" | "gap_report"; materialId: string; title: string };
  createdAt: string;
}

// ---------- Tool setup forms (spec 10 §10) ----------

export interface ToolConfig {
  // Cheatsheet
  pages?: 1 | 2 | 4 | 12;
  density?: "compact" | "normal";
  formulas?: boolean;
  examples?: boolean;
  // Flashcards / quiz
  count?: number;
  // Quiz
  types?: QuestionType[];
  difficulty?: QuizSettings["difficulty"];
  scope?: string;
  timer?: TimerMode;
  timerMinutes?: number;
  // Planner
  exams?: { name: string; date: string }[];
  hoursPerDay?: number[];
  restDays?: number[];
  startDate?: string;
  topics?: string;
}

/** The setup choices as a sentence for the agent. */
export function describeToolConfig(tool: string, c: ToolConfig | null | undefined): string {
  if (!c) return "";
  const bits: string[] = [];
  if (tool === "cheatsheet") {
    if (c.pages) bits.push(c.pages >= 10 ? "length: 10–15 pages (semester review)" : `length: ${c.pages} page(s)`);
    if (c.density) bits.push(`density: ${c.density}`);
    if (c.formulas !== undefined) bits.push(c.formulas ? "include formulas" : "no formulas");
    if (c.examples !== undefined) bits.push(c.examples ? "include worked examples" : "no examples");
  }
  if (tool === "flashcards" && c.count) bits.push(`${c.count} cards`);
  if (tool === "quiz") {
    if (c.count) bits.push(`${c.count} questions`);
    if (c.types?.length) bits.push(`types: ${c.types.join(", ")}`);
    if (c.difficulty) bits.push(`difficulty: ${c.difficulty}`);
    if (c.scope) bits.push(`scope: ${c.scope}`);
    if (c.timer && c.timer !== "off")
      bits.push(`timer: ${c.timerMinutes ?? 10} min ${c.timer === "question" ? "per question" : "for the quiz"}`);
  }
  if (tool === "planner") {
    if (c.exams?.length) bits.push(`exams: ${c.exams.map((e) => `${e.name} on ${e.date}`).join("; ")}`);
    if (c.hoursPerDay) {
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      bits.push(`hours per day: ${c.hoursPerDay.map((h, i) => `${days[i]} ${h}h`).join(", ")}`);
    }
    if (c.restDays?.length) bits.push(`rest days: ${c.restDays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}`);
    if (c.startDate) bits.push(`start on ${c.startDate}`);
    if (c.topics) bits.push(`topics: ${c.topics}`);
  }
  return bits.length ? `Setup the learner chose: ${bits.join("; ")}.` : "";
}

/** Everything an editor/player needs, per material kind (spec 10). */
export type MaterialView =
  | { kind: "cheatsheet"; summary: MaterialSummary; content: CheatsheetContent; layout: CheatsheetLayout }
  | {
      kind: "flashcards";
      summary: MaterialSummary;
      cards: Flashcard[];
      /** Next intervals for each rating, for cards due now. */
      intervals: Record<string, Record<RatingValue, string>>;
    }
  | {
      kind: "quiz";
      summary: MaterialSummary;
      questions: PublicQuestion[];
      settings: QuizSettings;
      attempts: Pick<QuizAttempt, "id" | "score" | "maxScore" | "weakTopics" | "createdAt">[];
    }
  | { kind: "plan"; summary: MaterialSummary; settings: PlanSettings; items: PlanItem[]; moved: number }
  | { kind: "notes"; summary: MaterialSummary; markdown: string }
  | { kind: "gap_report"; summary: MaterialSummary; content: GapReportContent };
