/**
 * Teaching engine types (spec 07), shared by the server (turn generation, persistence) and the
 * browser (scheduler, board, captions).
 */

export type SessionKind = "pdf" | "whiteboard";

export interface Keypoint {
  id: string;
  title: string;
  goal: string;
  /** Where this keypoint is taught from (PDF pages, or slides inserted on the whiteboard). */
  sources: { fileId: string; pages: number[] }[];
}

export interface LessonPlan {
  title: string;
  description: string;
  tags: string[];
  keypoints: Keypoint[];
  learnerContext: string;
  /** PDF: pages with almost no content (title, blank, references), covered in a sentence. */
  thinPages?: number[];
  /** PDF: the page range the learner asked to focus on (long decks). */
  scope?: { from: number; to: number } | null;
}

export type KeypointStatus = "pending" | "active" | "done";

export interface Cursor {
  /** Index into plan.keypoints. */
  keypoint: number;
  /** PDF page (1-based) the lesson is on; null on the whiteboard. */
  page: number | null;
}

export type MicMode = "ptt" | "vad";

export type CheckFrequency = "off" | "sometimes" | "every";

export interface SessionSettings {
  micMode: MicMode;
  muted: boolean;
  volume: number;
  // ---- Spec 08 session settings (⚙) ----
  /** Margin notes in handwriting or a standard font. */
  annotationFont: "hand" | "standard";
  /** Move to the next page on its own, or wait for the learner's go-ahead. */
  autoAdvance: boolean;
  checkFrequency: CheckFrequency;
  captions: boolean;
  dots: boolean;
}

export const DEFAULT_SESSION_SETTINGS: SessionSettings = {
  micMode: "ptt",
  muted: false,
  volume: 1,
  annotationFont: "hand",
  autoAdvance: false,
  checkFrequency: "sometimes",
  captions: true,
  dots: true,
};

export type SessionStatus = "planned" | "active" | "paused" | "ended";

// ---------- Board commands ----------

export const PDF_COMMANDS = [
  "highlight",
  "underline",
  "circle",
  "margin_note",
  "go_to_page",
  "zoom",
  "set_scope",
] as const;
export const WB_COMMANDS = [
  "write",
  "highlight",
  "underline",
  "bullet_list",
  "insert_slide",
  "diagram",
  "equation",
  "arrow",
  "circle",
  "zoom",
  "clear_region",
  "new_page",
] as const;
/** `quiz` is client-only: a quick check written onto the whiteboard (spec 09). */
export type CommandName =
  | (typeof PDF_COMMANDS)[number]
  | (typeof WB_COMMANDS)[number]
  | "mark_keypoint"
  | "quiz";

/** A normalised (0–1) rectangle on a PDF page. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardCommand {
  cmd: CommandName;
  page?: number;
  phrase?: string;
  color?: "yellow" | "green" | "blue";
  text?: string;
  style?: "title" | "heading" | "body";
  items?: string[];
  /** `quiz` blocks: the quick check's options. */
  options?: string[];
  fileId?: string;
  crop?: Rect | null;
  /** Mermaid source, or a JSON node/edge spec. */
  spec?:
    | string
    | { nodes: { id: string; label: string }[]; edges: { from: string; to: string; label?: string }[] };
  latex?: string;
  /** Whiteboard element ids for `arrow` / `circle` / `highlight` / `underline`. */
  from?: string;
  to?: string;
  label?: string;
  element?: string;
  /** Element id the tutor gives a board item so it can point at it later. */
  id?: string;
  region?: Rect | "fit";
  /** `set_scope`: the page range a long deck is narrowed to (spec 08). */
  scopeFrom?: number;
  scopeTo?: number;
  keypointId?: string;
  status?: KeypointStatus;
  // ---- Resolved on the server ----
  /** Word boxes the phrase matched, one rect per line (PDF). */
  rects?: Rect[];
  /** Short caption for inserted slides ("Source: file · page N"). */
  caption?: string;
}

export type Segment =
  | { type: "say"; text: string }
  | ({ type: "cmd" } & BoardCommand)
  | { type: "quick_check"; question: string; options: string[] }
  | { type: "end_turn"; next: "await_user" | "continue" | "next_page" };

/** One streamed line from POST /api/sessions/:id/turn. */
export type TurnLine =
  | { kind: "turn"; turn: number }
  | { kind: "seg"; seq: number; turn: number; seg: Segment }
  | { kind: "cursor"; cursor: Cursor; keypoints: Record<string, KeypointStatus> }
  | { kind: "check"; correct: boolean | null; answerIndex: number | null }
  | { kind: "error"; error: string }
  | { kind: "done" };

export type TurnAction =
  | { action: "start" }
  | { action: "continue" }
  | { action: "next" }
  | { action: "back" }
  | { action: "skip" }
  | { action: "goto"; keypoint: number }
  /** The learner turned to a page themselves (spec 08 manual navigation). */
  | { action: "page"; page: number }
  | { action: "user"; text: string; interruptedSeq?: number | null; fileIds?: string[] }
  | { action: "answer"; text?: string; optionIndex?: number | null };

/** A persisted event, as the browser gets it when resuming. */
export interface SessionEvent {
  seq: number;
  turn: number;
  type: "say" | "cmd" | "quick_check" | "end_turn" | "user" | "system";
  payload: Segment | { text: string } | { note: string };
  skipped?: boolean;
  at: string;
}

export interface TutorSession {
  id: string;
  kind: SessionKind;
  title: string;
  plan: LessonPlan;
  status: SessionStatus;
  cursor: Cursor;
  keypoints: Record<string, KeypointStatus>;
  settings: SessionSettings;
  /** PDF sessions: the walked-through file. */
  file: { id: string; name: string; pageCount: number; status: string } | null;
  conversationId: string | null;
  /** Spec 11: course lessons return to their course. */
  courseId: string | null;
  events: SessionEvent[];
  pendingCheck: { question: string; options: string[] } | null;
  /** Spec 09: public replay link token, once the owner shares it. */
  replayToken: string | null;
}

/** Spec 09 replay (`/replay/[token]`): what a viewer of a shared lesson gets. */
export interface ReplayData {
  title: string;
  kind: SessionKind;
  keypoints: { id: string; title: string }[];
  events: { seq: number; type: SessionEvent["type"]; payload: Record<string, unknown> }[];
  annotationFont: "hand" | "standard";
}

/** A lesson is over when every keypoint is done, or the learner ended it. */
export const lessonEnded = (status: SessionStatus, plan: LessonPlan, kp: Record<string, KeypointStatus>) =>
  status === "ended" || (plan.keypoints.length > 0 && plan.keypoints.every((k) => kp[k.id] === "done"));

// ---------- Navigation intents (spec 07 "regex shortcuts") ----------

export type Intent = "next" | "back" | "skip" | "repeat" | "slower" | "faster" | "pause" | "resume" | "stop";

const INTENTS: [Intent, RegExp][] = [
  [
    "next",
    /^(?:ok(?:ay)?[, ]+)?(?:next(?: (?:slide|page|one|part|point))?|go (?:on|ahead)|continue|move on|keep going)[.!]?$/i,
  ],
  [
    "back",
    /^(?:go back|back|previous(?: (?:slide|page))?|last (?:slide|page)|go to the previous (?:slide|page))[.!]?$/i,
  ],
  ["skip", /^(?:skip(?: (?:this|it|that|ahead))?|i (?:already )?know this)[.!]?$/i],
  ["repeat", /^(?:repeat(?: that| it)?|say (?:that|it) again|again|come again|what did you say)[.!?]?$/i],
  ["slower", /^(?:slower|slow down|(?:talk|speak|go) (?:more )?slow(?:er|ly)?)[.!]?$/i],
  ["faster", /^(?:faster|speed up|(?:talk|speak|go) faster)[.!]?$/i],
  ["pause", /^(?:pause|wait|hold on|stop talking)[.!]?$/i],
  ["resume", /^(?:resume|carry on|go on)[.!]?$/i],
  ["stop", /^(?:stop(?: the)? (?:session|lesson)|end(?: the)? (?:session|lesson)|i'?m done)[.!]?$/i],
];

/** Short navigation commands, recognised before a full tutor turn. */
export function classifyIntent(text: string): Intent | null {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length > 40) return null;
  for (const [intent, re] of INTENTS) if (re.test(t)) return intent;
  return null;
}

/** Panel label for a command line ("✎ Highlight · p.3"). */
export function commandLabel(c: BoardCommand): { icon: string; text: string } | null {
  const p = c.page ? ` · p.${c.page}` : c.phrase && c.element ? ` · ${c.phrase}` : "";
  switch (c.cmd) {
    case "highlight":
      return { icon: "✎", text: `Highlight${p}` };
    case "underline":
      return { icon: "✎", text: `Underline${p}` };
    case "circle":
      return { icon: "◯", text: `Circle${p}` };
    case "margin_note":
      return { icon: "✎", text: `Note${p}` };
    case "go_to_page":
      return { icon: "→", text: `Page ${c.page}` };
    case "write":
      return { icon: "✎", text: c.style === "title" ? "Title" : c.style === "heading" ? "Heading" : "Writing" };
    case "bullet_list":
      return { icon: "✎", text: "List" };
    case "insert_slide":
      return { icon: "🖼", text: `Slide${p}` };
    case "diagram":
      return { icon: "💡", text: "Figure" };
    case "equation":
      return { icon: "∑", text: "Equation" };
    case "arrow":
      return { icon: "→", text: "Arrow" };
    case "new_page":
      return { icon: "▭", text: "New board" };
    default:
      return null;
  }
}
