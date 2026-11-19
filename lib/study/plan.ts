import "server-only";
import { collections, type MaterialDoc, type PlanItemDoc } from "@/lib/server/db";
import { PLAN_ACTIVITY_LABEL, type PlanItem, type PlanSettings } from "@/lib/shared/study";

const DAY = 86_400_000;
const parse = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fmt = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fmt(parse(d) + n * DAY);
const weekday = (d: string) => new Date(parse(d)).getUTCDay();

export const planSettings = (m: MaterialDoc) => m.content as unknown as PlanSettings;

export function toPlanItem(d: PlanItemDoc): PlanItem {
  return {
    id: d._id.toHexString(),
    date: d.date,
    topic: d.topic,
    activity: d.activity,
    minutes: d.minutes,
    details: d.details,
    status: d.status,
    rescheduledFrom: d.rescheduledFrom,
    linkedSessionId: d.linkedSessionId?.toHexString() ?? null,
  };
}

/**
 * Spec 10: missed items (still to do, dated before `today`) move to the earliest later days that
 * have study time left, respecting hours per weekday, rest days and the last exam date.
 * Returns how many items moved.
 */
export async function rescheduleMissed(plan: MaterialDoc, today: string): Promise<number> {
  const c = await collections();
  const items = await c.planItems.find({ planId: plan._id }).sort({ date: 1, position: 1 }).toArray();
  const moves = planMoves(items, planSettings(plan), today);
  for (const m of moves)
    await c.planItems.updateOne({ _id: m.item._id }, { $set: { date: m.date, rescheduledFrom: m.from } });
  return moves.length;
}

type Movable = Pick<PlanItemDoc, "date" | "minutes" | "status" | "rescheduledFrom">;

/** Where each missed item goes (pure, so it can be tested without a database). */
export function planMoves<T extends Movable>(
  items: T[],
  s: PlanSettings,
  today: string,
): { item: T; date: string; from: string }[] {
  const missed = items.filter((i) => i.status === "todo" && i.date < today);
  if (!missed.length) return [];

  const lastExam = s.exams.map((e) => e.date).sort().at(-1);
  // Study up to the day before the last exam; without exams, give it four weeks.
  const end = lastExam && lastExam > today ? addDays(lastExam, -1) : addDays(today, 28);
  const used = new Map<string, number>();
  for (const i of items) if (i.date >= today && !missed.includes(i)) used.set(i.date, (used.get(i.date) ?? 0) + i.minutes);
  const capacity = (d: string) => (s.restDays.includes(weekday(d)) ? 0 : (s.hoursPerDay[weekday(d)] ?? 2) * 60);

  const days: string[] = [];
  for (let d = today; d <= end && days.length < 120; d = addDays(d, 1)) days.push(d);
  const studyDays = days.filter((d) => capacity(d) > 0);
  if (!studyDays.length) studyDays.push(today);

  const moves: { item: T; date: string; from: string }[] = [];
  for (const item of missed) {
    const fits = studyDays.find((d) => capacity(d) - (used.get(d) ?? 0) >= item.minutes);
    // Nothing fits: the study day with the most time left.
    const target =
      fits ??
      studyDays.reduce((best, d) =>
        capacity(d) - (used.get(d) ?? 0) > capacity(best) - (used.get(best) ?? 0) ? d : best,
      );
    used.set(target, (used.get(target) ?? 0) + item.minutes);
    moves.push({ item, date: target, from: item.rescheduledFrom ?? item.date });
  }
  return moves;
}

// ---------- iCalendar (RFC 5545) ----------

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds a content line at 75 octets, as RFC 5545 requires. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  let first = true;
  while (start < bytes.length) {
    let end = Math.min(bytes.length, start + (first ? 75 : 74));
    // Don't split a UTF-8 character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push((first ? "" : " ") + bytes.subarray(start, end).toString("utf8"));
    start = end;
    first = false;
  }
  return parts.join("\r\n");
}

export function planIcs(plan: MaterialDoc, items: PlanItemDoc[], appUrl: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const d = (s: string) => s.replace(/-/g, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lantern//Study planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(plan.title)}`,
  ];
  for (const i of items) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${i._id.toHexString()}@lantern`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(i.date)}`,
      `DTEND;VALUE=DATE:${d(addDays(i.date, 1))}`,
      `SUMMARY:${esc(`${i.topic} · ${PLAN_ACTIVITY_LABEL[i.activity]} (${i.minutes} min)`)}`,
      `DESCRIPTION:${esc([i.details, `${appUrl}/planner/${plan._id.toHexString()}`].filter(Boolean).join("\n"))}`,
      `STATUS:${i.status === "done" ? "CONFIRMED" : "TENTATIVE"}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  for (const [n, e] of planSettings(plan).exams.entries()) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:exam-${n}-${plan._id.toHexString()}@lantern`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(e.date)}`,
      `DTEND;VALUE=DATE:${d(addDays(e.date, 1))}`,
      `SUMMARY:${esc(`📝 ${e.name}`)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
