// Spec 12 priority score. Pure (no database), so it can be checked in isolation.
import config from "@/config/feed.json";
import type { TaskKind } from "@/lib/shared/feed";

export type Signals = {
  /** Days until the deadline (negative = overdue). */
  daysUntil?: number | null;
  /** Topic mastery 0–1 (lower = weaker). */
  mastery?: number | null;
  /** Days a plan item is overdue (it was moved from a missed day). */
  overdueDays?: number;
  /** Days since this subject was last studied. */
  idleDays?: number;
  pinned?: boolean;
};

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function urgency(daysUntil: number | null | undefined): number {
  if (daysUntil == null) return 0;
  if (daysUntil <= 0) return 1;
  return clamp(1 - (daysUntil - 1) / config.urgencyHorizonDays);
}

export function score(kind: TaskKind, s: Signals): number {
  const w = config.weights;
  const value =
    w.urgency * urgency(s.daysUntil) +
    w.weakness * (s.mastery == null ? 0 : clamp(1 - s.mastery)) +
    w.planAdherence * clamp((s.overdueDays ?? 0) / 3) +
    w.recencyDecay * clamp((s.idleDays ?? 0) / 7) +
    w.userPinned * (s.pinned ? 1 : 0) +
    (config.base[kind] ?? 0);
  return Math.round(value * 1000) / 1000;
}

/** Words of 4+ letters, lower-cased (to link deadlines with weak topics by name). */
const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
const STOP = new Set(["exam", "quiz", "test", "final", "midterm", "assignment", "week", "unit", "chapter", "part", "introduction"]);

/** Whether two labels share a meaningful word ("HCI midterm" ~ "HCI 101: gulfs"). */
export function related(a: string, b: string): boolean {
  const wb = words(b);
  for (const w of words(a)) if (!STOP.has(w) && wb.has(w)) return true;
  // Short course codes like "HCI" or "CS101". A bare "HCI" also matches "HCI 101".
  const codes = (s: string) => s.match(/\b[A-Z]{2,5}\s?\d{0,4}\b/g)?.map((c) => c.replace(/\s/g, "")) ?? [];
  const letters = (c: string) => c.replace(/\d+$/, "");
  const cb = codes(b);
  return codes(a).some((c) =>
    cb.some((d) => c === d || ((!/\d/.test(c) || !/\d/.test(d)) && letters(c) === letters(d))),
  );
}
