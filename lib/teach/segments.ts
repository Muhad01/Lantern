import type { BoardCommand, CommandName, Segment } from "@/lib/shared/teach";
import { PDF_COMMANDS, WB_COMMANDS } from "@/lib/shared/teach";

const str = (v: unknown, max = 2000) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && /^\d+$/.test(v)
      ? Number(v)
      : undefined;
const phraseOf = (v: unknown) =>
  str(v, 300) ?? (v && typeof v === "object" ? str((v as { phrase?: unknown }).phrase, 300) : undefined);

const rect = (v: unknown) => {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const [x, y, w, h] = [num(r.x), num(r.y), num(r.w), num(r.h)];
  if ([x, y, w, h].some((n) => n === undefined)) return undefined;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return { x: clamp(x!), y: clamp(y!), w: clamp(w!), h: clamp(h!) };
};

export type RawCheck = { question: string; options: string[]; answerIndex: number };

/**
 * Normalises one line of tutor output into a segment (spec 07 turn format). Accepts the spec's
 * field names (`target.phrase`, `anchor.phrase`, `keypoint_id`, `file_id`, `from_el`…) and
 * drops anything malformed. Quick checks come back with their answer separately.
 */
export function parseSegment(
  raw: unknown,
  kind: "pdf" | "whiteboard",
): { seg: Segment; check?: RawCheck } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  switch (o.type) {
    case "say": {
      const text = str(o.text, 800);
      return text ? { seg: { type: "say", text: cleanSpoken(text) } } : null;
    }
    case "quick_check": {
      const question = str(o.question, 300);
      const options = Array.isArray(o.options)
        ? o.options
            .map((x) => str(x, 160))
            .filter((x): x is string => Boolean(x))
            .slice(0, 5)
        : [];
      const answerIndex = num(o.answer_index ?? o.answerIndex);
      if (
        !question ||
        options.length < 2 ||
        answerIndex === undefined ||
        !Number.isInteger(answerIndex) ||
        answerIndex < 0 ||
        answerIndex >= options.length
      )
        return null;
      return { seg: { type: "quick_check", question, options }, check: { question, options, answerIndex } };
    }
    case "end_turn": {
      const next = o.next === "continue" || o.next === "next_page" ? o.next : "await_user";
      return { seg: { type: "end_turn", next } };
    }
    case "cmd": {
      const cmd = parseCommand(o, kind);
      return cmd ? { seg: { type: "cmd", ...cmd } } : null;
    }
    default:
      return null;
  }
}

function parseCommand(o: Record<string, unknown>, kind: "pdf" | "whiteboard"): BoardCommand | null {
  const name = String(o.cmd ?? "") as CommandName;
  const allowed: readonly string[] = kind === "pdf" ? PDF_COMMANDS : WB_COMMANDS;
  if (name !== "mark_keypoint" && !allowed.includes(name)) return null;
  const c: BoardCommand = { cmd: name };
  const page = num(o.page);
  if (page && page > 0) c.page = page;
  const id = str(o.id, 40);
  if (id) c.id = id.replace(/[^\w-]/g, "").slice(0, 40) || undefined;

  switch (name) {
    case "highlight":
    case "underline":
      c.phrase = phraseOf(o.target) ?? phraseOf(o.phrase);
      // Whiteboard: marks go on a board item (`element`), optionally on just a phrase of it.
      if (kind === "whiteboard") {
        c.element = str(o.element ?? o.el ?? (o.target as { element?: unknown } | undefined)?.element, 40);
        if (!c.element) return null;
      } else if (!c.phrase) return null;
      if (name === "highlight") c.color = o.color === "green" || o.color === "blue" ? o.color : "yellow";
      return c;
    case "circle":
      c.phrase = phraseOf(o.target) ?? phraseOf(o.phrase);
      c.element = str(o.element ?? o.el ?? (o.target as { element?: unknown } | undefined)?.element, 40);
      return c.phrase || c.element ? c : null;
    case "margin_note":
      c.phrase = phraseOf(o.anchor) ?? phraseOf(o.phrase) ?? phraseOf(o.target);
      c.text = str(o.text, 400);
      return c.text ? c : null;
    case "go_to_page":
      return c.page ? c : null;
    case "set_scope": {
      const from = num(o.from ?? o.from_page);
      const to = num(o.to ?? o.to_page);
      if (!from || !to || to < from) return null;
      c.scopeFrom = from;
      c.scopeTo = to;
      return c;
    }
    case "zoom":
      c.region = o.region === "fit" || o.target === "fit" ? "fit" : (rect(o.region) ?? "fit");
      return c;
    case "write":
      c.text = str(o.text, 600);
      c.style = o.style === "title" || o.style === "heading" ? o.style : "body";
      return c.text ? c : null;
    case "bullet_list":
      c.items = Array.isArray(o.items)
        ? o.items
            .map((x) => str(x, 200))
            .filter((x): x is string => Boolean(x))
            .slice(0, 8)
        : [];
      return c.items.length ? c : null;
    case "insert_slide":
      c.fileId = str(o.file_id ?? o.fileId, 24);
      c.crop = rect(o.crop) ?? null;
      return c.fileId && c.page ? c : null;
    case "diagram": {
      const spec = o.spec;
      if (typeof spec === "string" && spec.trim()) c.spec = spec.trim().slice(0, 4000);
      else if (spec && typeof spec === "object" && Array.isArray((spec as { nodes?: unknown }).nodes)) {
        const s = spec as { nodes: unknown[]; edges?: unknown[] };
        c.spec = {
          nodes: s.nodes
            .map((n) => n as { id?: unknown; label?: unknown })
            .filter((n) => str(n.id, 40))
            .slice(0, 24)
            .map((n) => ({ id: String(n.id), label: str(n.label, 80) ?? String(n.id) })),
          edges: (s.edges ?? [])
            .map((e) => e as { from?: unknown; to?: unknown; label?: unknown })
            .filter((e) => str(e.from, 40) && str(e.to, 40))
            .slice(0, 40)
            .map((e) => ({ from: String(e.from), to: String(e.to), label: str(e.label, 60) })),
        };
      } else return null;
      c.label = str(o.title ?? o.label, 120);
      return c;
    }
    case "equation":
      c.latex = str(o.latex, 600);
      return c.latex ? c : null;
    case "arrow":
      c.from = str(o.from_el ?? o.from, 40);
      c.to = str(o.to_el ?? o.to, 40);
      c.label = str(o.label, 80);
      return c.from && c.to ? c : null;
    case "clear_region":
    case "new_page":
      return c;
    case "mark_keypoint":
      c.keypointId = str(o.keypoint_id ?? o.keypointId, 20);
      c.status = o.status === "active" || o.status === "pending" ? o.status : "done";
      return c.keypointId ? c : null;
    default:
      return null;
  }
}

/** Narration is spoken: strip Markdown/LaTeX that a TTS would read out literally. */
function cleanSpoken(s: string) {
  return s
    .replace(/\$+([^$]+)\$+/g, "$1")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Incremental JSON-lines reader for streamed model text. Tolerates code fences, a leading
 * "jsonl" tag, and several objects on one line.
 */
export class JsonLines {
  private buf = "";
  push(chunk: string): unknown[] {
    this.buf += chunk;
    const out: unknown[] = [];
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      out.push(...parseLine(line));
    }
    return out;
  }
  flush(): unknown[] {
    const rest = this.buf;
    this.buf = "";
    return parseLine(rest);
  }
}

function parseLine(line: string): unknown[] {
  const t = line.trim().replace(/,$/, "");
  if (!t || t.startsWith("```") || /^jsonl?$/i.test(t)) return [];
  try {
    return [JSON.parse(t)];
  } catch {
    // Several objects glued together: {...}{...}
    const parts = t.match(/\{(?:[^{}]|\{[^{}]*\})*\}/g);
    if (!parts) return [];
    const out: unknown[] = [];
    for (const p of parts) {
      try {
        out.push(JSON.parse(p));
      } catch {
        /* skip */
      }
    }
    return out;
  }
}
