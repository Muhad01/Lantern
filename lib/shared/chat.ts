// Conversation message model (spec 05), shared by the server, the stream and the UI.
import type { MaterialKind, ToolConfig } from "./study";

export type StepKind =
  | "memory"
  | "skills"
  | "read"
  | "search_files"
  | "web"
  | "thinking"
  | "session"
  | "tool";

export interface StepPart {
  type: "step";
  id: string;
  kind: StepKind;
  label: string;
  status: "running" | "done" | "error" | "cancelled";
  /** Expandable detail: retrieved memory, skill names, file names, a short reasoning summary… */
  detail?: string | null;
  pills?: string[];
  /** Shown under the label while running (e.g. the session-building notice). */
  subline?: string | null;
  startedAt: string;
  endedAt?: string | null;
}

export interface TextPart {
  type: "text";
  text: string;
}

export interface FilesPart {
  type: "files";
  files: { id: string; name: string; kind: string; sizeBytes: number }[];
}

export interface AskUserPart {
  type: "ask_user";
  id: string;
  question: string;
  options: string[];
  multi: boolean;
  skill: string | null;
  /** Filled once the user submits (or skips). */
  answer?: { choices: string[]; other: string | null; skipped: boolean } | null;
}

export interface SessionCardPart {
  type: "session_card";
  activityId: string;
  kind: "whiteboard" | "pdf";
  title: string;
  description: string;
  tags: string[];
  keypoints: string[];
}

/** Spec 10: a study material the agent made (cheatsheet, deck, quiz, plan, gap report). */
export interface MaterialCardPart {
  type: "material_card";
  materialId: string;
  kind: MaterialKind;
  title: string;
  description: string;
  count: number;
}

/** Spec 14: an explainer video being made (the card polls /api/videos/:id for progress). */
export interface VideoCardPart {
  type: "video_card";
  videoId: string;
  title: string;
}

export interface Source {
  n: number;
  title: string;
  url: string;
  site: string;
  snippet: string;
}
export interface SourcesPart {
  type: "sources";
  sources: Source[];
}

export interface ErrorPart {
  type: "error";
  kind: "auth" | "rate" | "unavailable" | "other" | "missing" | "interrupted";
  message: string;
}

export type MessagePart =
  | StepPart
  | TextPart
  | FilesPart
  | AskUserPart
  | SessionCardPart
  | MaterialCardPart
  | VideoCardPart
  | SourcesPart
  | ErrorPart;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  /** streaming → done; waiting = paused on a clarifying question */
  status: "streaming" | "done" | "waiting" | "error" | "cancelled";
  model: { provider: string; model: string } | null;
  /** Context sent with a user message (tool chip, mode, teaching style). */
  meta?: {
    tool?: string | null;
    mode?: string | null;
    explanationMode?: string | null;
    kbEnabled?: boolean;
    kbSubjectId?: string | null;
    toolConfig?: ToolConfig | null;
  } | null;
  feedback: { rating: 1 | -1; reason: string | null } | null;
  createdAt: string;
}

/** The plain text of a message (for copy, listen, titles and history). */
export function messageText(m: Pick<ChatMessage, "parts">): string {
  return m.parts
    .filter((p): p is TextPart => p.type === "text")
    .map((p) => p.text)
    .join("\n\n")
    .trim();
}

/** Server → browser stream events (SSE). */
export type ChatEvent =
  | { type: "message"; message: ChatMessage }
  | { type: "title"; title: string }
  | { type: "done"; messageId: string };
