// Home & composer vocabulary (spec 04). Shared by the browser and the server.

/** Rotates per visit. */
export const GREETINGS = [
  "What are we learning today?",
  "Got a test coming up?",
  "Let's make something stick.",
  "Pick up where we left off?",
];

/** Rotates every 4 s while the composer is empty. */
export const PLACEHOLDERS = [
  "Turn my Week 5 slides into a 10-minute lesson",
  "Build a 5-day revision plan before my DSA midterm",
  "Quiz me on chapter 3 of my OS notes",
  "Explain recursion like I'm new to programming",
];

export const CRAFT_PLACEHOLDER = "Enter a topic, e.g. 'Linear algebra for machine learning'";

/** Composer Tools menu. Choosing one becomes a removable chip. */
export const TOOLS = [
  {
    id: "whiteboard",
    label: "Whiteboard session",
    icon: "whiteboard",
    hint: "Lumi teaches the topic out loud on a handwritten board, with quick checks.",
  },
  {
    id: "cheatsheet",
    label: "Cheatsheet",
    icon: "pdf",
    hint: "One page with the formulas and ideas that matter.",
  },
  {
    id: "planner",
    label: "Study Planner",
    icon: "history",
    hint: "A day-by-day plan built around your deadline.",
  },
  {
    id: "flashcards",
    label: "Flashcards",
    icon: "materials",
    hint: "Cards from your files, reviewed on a spaced schedule.",
  },
  { id: "quiz", label: "Quiz", icon: "check", hint: "Questions from your files with instant feedback." },
] as const;

/** Tools plus the blind-spot finder (started from its skill chip, spec 10 §8). */
export const TOOL_IDS = ["whiteboard", "cheatsheet", "planner", "flashcards", "quiz", "blindspots"] as const;
export type ToolId = (typeof TOOL_IDS)[number];
export const TOOL_LABEL: Record<ToolId, string> = {
  whiteboard: "Whiteboard session",
  cheatsheet: "Cheatsheet",
  planner: "Study Planner",
  flashcards: "Flashcards",
  quiz: "Quiz",
  blindspots: "Find my blind spots",
};

/** `{topic}` / `{concept}` placeholders get selected so typing replaces them. */
export const SKILL_CHIPS = [
  {
    id: "concept",
    label: "Concept Explanation",
    badge: "Upgraded",
    icon: "files",
    template: "Explain {topic} step by step at my level",
  },
  {
    id: "materials",
    label: "Personal Study Materials Generation",
    badge: null,
    icon: "courses",
    picker: ["cheatsheet", "flashcards", "quiz"] as ToolId[],
  },
  {
    id: "digest",
    label: "Long-files Digestion",
    badge: null,
    icon: "materials",
    template: "Summarize and index this file with page citations",
    pickFiles: true,
  },
  {
    id: "solve",
    label: "Problem Solving",
    badge: null,
    icon: "edit",
    template: "Help me solve this step by step without giving away the answer",
  },
  {
    id: "visualize",
    label: "Visualization",
    badge: "New",
    icon: "sparkle",
    template: "Visualize {concept} as a diagram/graph",
  },
  {
    id: "blindspots",
    label: "Find my blind spots",
    badge: "New",
    icon: "feed",
    template: "Find my blind spots: compare my notes with the slides and textbook",
    pickFiles: true,
    tool: "blindspots" as ToolId,
  },
] as const;

// ---------- Files ----------

export const FILE_KINDS = {
  pdf: { label: "PDF", tile: "pdf", exts: ["pdf"] },
  pptx: { label: "PPTX", tile: "ppt", exts: ["pptx"] },
  docx: { label: "DOCX", tile: "doc", exts: ["docx"] },
  text: { label: "TXT", tile: "doc", exts: ["txt", "md", "markdown"] },
  image: { label: "IMG", tile: "ppt", exts: ["png", "jpg", "jpeg"] },
  audio: { label: "AUDIO", tile: "pdf", exts: ["mp3", "m4a", "wav"] },
  video: { label: "VIDEO", tile: "ppt", exts: ["mp4", "mov", "webm"] },
} as const;
export type FileKind = keyof typeof FILE_KINDS;

export const ACCEPT_ATTR = Object.values(FILE_KINDS)
  .flatMap((k) => k.exts.map((e) => `.${e}`))
  .join(",");

export function kindForName(name: string): FileKind | null {
  // A name without a dot (e.g. "pdf") has no extension.
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  for (const [kind, info] of Object.entries(FILE_KINDS)) {
    if ((info.exts as readonly string[]).includes(ext)) return kind as FileKind;
  }
  return null;
}

/** Per-file upload limit in MB (spec 04: 100 MB, configurable). */
export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB) || 100;
/** Spec 06 limits. */
export const MAX_FILES_PER_MESSAGE = 10;

export function formatBytes(n: number) {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
