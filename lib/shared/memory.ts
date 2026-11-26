// Learner persona & memory vocabulary (spec 13), shared by the browser and the server.

export type Level = "beginner" | "intermediate" | "advanced";
export const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];

export interface Persona {
  level_by_subject: Record<string, Level>;
  preferences: { pace: "slow" | "normal" | "fast" | null; style: string[]; language: string | null };
  goals: string[];
  weak_topics: string[];
  strong_topics: string[];
  notes: string[];
}

export const EMPTY_PERSONA: Persona = {
  level_by_subject: {},
  preferences: { pace: null, style: [], language: null },
  goals: [],
  weak_topics: [],
  strong_topics: [],
  notes: [],
};

export interface MemoryItem {
  id: string;
  content: string;
  sourceConversationId: string | null;
  createdAt: string;
}

export interface MemoryView {
  persona: Persona;
  personaUpdatedAt: string | null;
  items: MemoryItem[];
  paused: boolean;
  count: number;
}

const LIMITS = { list: 20, text: 160, subjects: 20 };
const str = (v: unknown, max = LIMITS.text) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const list = (v: unknown, max = LIMITS.list) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const s = str(x);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out.slice(0, max);
};

/** Any stored or user-edited value → a valid persona (pure). */
export function normalizePersona(raw: unknown): Persona {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const levels: Record<string, Level> = {};
  const lv = (o.level_by_subject && typeof o.level_by_subject === "object" ? o.level_by_subject : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(lv).slice(0, LIMITS.subjects)) {
    const key = str(k, 60);
    if (key && LEVELS.includes(v as Level)) levels[key] = v as Level;
  }
  const p = (o.preferences && typeof o.preferences === "object" ? o.preferences : {}) as Record<string, unknown>;
  const pace = ["slow", "normal", "fast"].includes(p.pace as string) ? (p.pace as Persona["preferences"]["pace"]) : null;
  return {
    level_by_subject: levels,
    preferences: { pace, style: list(p.style, 8), language: str(p.language, 20) || null },
    goals: list(o.goals),
    weak_topics: list(o.weak_topics),
    strong_topics: list(o.strong_topics),
    notes: list(o.notes),
  };
}

/** A change the summarizer proposes: additions and removals, never a rewrite. */
export interface PersonaDelta {
  level_by_subject?: Record<string, Level>;
  pace?: "slow" | "normal" | "fast" | null;
  add_style?: string[];
  add_goals?: string[];
  remove_goals?: string[];
  add_weak?: string[];
  add_strong?: string[];
  add_notes?: string[];
}

const lower = (xs: string[]) => new Set(xs.map((x) => x.toLowerCase()));

/** Merges a delta into a persona (pure). A topic becoming strong leaves the weak list, and vice versa. */
export function mergePersona(base: Persona, d: PersonaDelta): Persona {
  // Dedupe in full, then keep the newest entries when over the cap.
  const add = (xs: string[], more: unknown) => list([...xs, ...(Array.isArray(more) ? more : [])], Infinity).slice(-LIMITS.list);
  const strongNew = lower(list(d.add_strong));
  const weakNew = lower(list(d.add_weak));
  const removeGoals = lower(list(d.remove_goals));
  const next: Persona = {
    level_by_subject: { ...base.level_by_subject },
    preferences: {
      pace: d.pace === undefined ? base.preferences.pace : d.pace,
      style: add(base.preferences.style, d.add_style).slice(-8),
      language: base.preferences.language,
    },
    goals: add(base.goals.filter((g) => !removeGoals.has(g.toLowerCase())), d.add_goals),
    weak_topics: add(base.weak_topics.filter((t) => !strongNew.has(t.toLowerCase())), d.add_weak),
    strong_topics: add(base.strong_topics.filter((t) => !weakNew.has(t.toLowerCase())), d.add_strong),
    notes: add(base.notes, d.add_notes),
  };
  for (const [k, v] of Object.entries(d.level_by_subject ?? {})) if (LEVELS.includes(v)) next.level_by_subject[str(k, 60)] = v;
  return normalizePersona(next);
}

// ---------- History (spec 13) ----------

export type HistoryKind = "chat" | "pdf" | "whiteboard" | "course" | "material";
export const HISTORY_FILTERS = [
  { id: "all", label: "All" },
  { id: "chat", label: "Chats" },
  { id: "pdf", label: "PDF sessions" },
  { id: "whiteboard", label: "Whiteboards" },
  { id: "course", label: "Courses" },
  { id: "material", label: "Materials" },
] as const;
export type HistoryFilter = (typeof HISTORY_FILTERS)[number]["id"];

export interface HistoryRow {
  id: string;
  kind: HistoryKind;
  /** Material kind (cheatsheet, quiz…) for material rows. */
  subkind: string | null;
  title: string;
  preview: string;
  files: string[];
  minutes: number | null;
  date: string;
  pinned: boolean;
  href: string;
  /** Public share (chat) or replay (whiteboard) link that can be revoked. */
  link: { kind: "share" | "replay"; url: string } | null;
}
