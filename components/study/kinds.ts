import type { IconName } from "@/components/icons";
import type { MaterialKind } from "@/lib/shared/study";

/** Icon per material kind (library cards, chat cards). */
export const KIND_ICON: Record<MaterialKind, IconName> = {
  cheatsheet: "pdf",
  flashcards: "materials",
  quiz: "check",
  plan: "history",
  summary: "docs",
  notes: "edit",
  practice_questions: "sparkle",
  gap_report: "feed",
};

/** What the count of a material means. */
export function countLabel(kind: MaterialKind, n: number | null): string | null {
  if (n == null) return null;
  const unit: Partial<Record<MaterialKind, [string, string]>> = {
    cheatsheet: ["section", "sections"],
    flashcards: ["card", "cards"],
    quiz: ["question", "questions"],
    plan: ["task", "tasks"],
    gap_report: ["finding", "findings"],
  };
  const u = unit[kind];
  return u ? `${n} ${n === 1 ? u[0] : u[1]}` : null;
}

export const OPEN_LABEL: Record<MaterialKind, string> = {
  cheatsheet: "Open cheatsheet",
  flashcards: "Study now",
  quiz: "Start quiz",
  plan: "Open plan",
  summary: "Open",
  notes: "Open",
  practice_questions: "Open",
  gap_report: "Review gaps",
};
