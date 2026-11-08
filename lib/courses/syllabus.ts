import { randomBytes } from "node:crypto";
import {
  LESSON_KINDS,
  type LessonKind,
  type LessonSource,
  type SyllabusLesson,
  type SyllabusUnit,
} from "@/lib/shared/courses";

type Raw = Record<string, unknown>;
export const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const sid = () => randomBytes(4).toString("hex");

/**
 * Validates a syllabus (model output, the preview editor, or a template JSON): units with
 * lessons, each lesson with a kind, objectives, minutes and sources. Existing ids are kept so
 * progress survives edits; `ownedFiles` limits file sources to files the learner owns.
 */
export function normalizeUnits(raw: unknown, opts: { ownedFiles?: Set<string>; idPrefix?: string } = {}): SyllabusUnit[] {
  const owned = opts.ownedFiles ?? new Set<string>();
  const used = new Set<string>();
  const id = (v: unknown, fallback: string) => {
    let s = str(v, 40).replace(/[^\w-]/g, "") || fallback;
    while (used.has(s)) s = `${s}-${sid()}`;
    used.add(s);
    return s;
  };
  return arr(raw)
    .slice(0, 20)
    .map((u, ui): SyllabusUnit | null => {
      const uo = (u ?? {}) as Raw;
      const lessons = arr(uo.lessons)
        .slice(0, 20)
        .map((l, li): SyllabusLesson | null => {
          const lo = (l ?? {}) as Raw;
          const title = str(lo.title, 160);
          if (!title) return null;
          const kind = (LESSON_KINDS.includes(lo.kind as LessonKind) ? lo.kind : "whiteboard") as LessonKind;
          const sources = arr(lo.sources)
            .slice(0, 4)
            .map((s): LessonSource | null => {
              const so = (s ?? {}) as Raw;
              const fileId = str(so.fileId ?? so.file_id, 24);
              if (fileId && owned.has(fileId))
                return {
                  fileId,
                  pages: arr(so.pages)
                    .map(Number)
                    .filter((p) => Number.isInteger(p) && p > 0)
                    .slice(0, 30),
                };
              const web = str(so.web ?? so.url ?? so.title, 300);
              return web ? { web } : null;
            })
            .filter((s): s is LessonSource => Boolean(s));
          return {
            id: id(lo.id, `${opts.idPrefix ?? ""}u${ui + 1}l${li + 1}`),
            title,
            // A PDF walkthrough needs one of the learner's files; otherwise teach it on the board.
            kind: kind === "pdf" && !sources.some((s) => s.fileId) ? "whiteboard" : kind,
            objectives: arr(lo.objectives)
              .map((o) => str(o, 200))
              .filter(Boolean)
              .slice(0, 6),
            minutes: Math.min(240, Math.max(5, Math.round(Number(lo.minutes) || 20))),
            sources,
          };
        })
        .filter((l): l is SyllabusLesson => Boolean(l));
      const title = str(uo.title, 160);
      if (!title || !lessons.length) return null;
      return { id: id(uo.id, `${opts.idPrefix ?? ""}u${ui + 1}`), title, summary: str(uo.summary, 400), lessons };
    })
    .filter((u): u is SyllabusUnit => Boolean(u));
}
