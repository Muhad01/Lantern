import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";
import { planIcs, planMoves } from "../lib/study/plan";
import { addDays } from "../lib/shared/feed";
import type { MaterialDoc, PlanItemDoc } from "../lib/server/db";
import type { PlanSettings } from "../lib/shared/study";

// 2026-11-02 is a Monday.
const settings: PlanSettings = { exams: [], hoursPerDay: [2, 1, 1, 1, 1, 1, 2], restDays: [0], startDate: "2026-11-01" };
const item = (date: string, minutes: number, status: "todo" | "done" = "todo") => ({
  date,
  minutes,
  status,
  rescheduledFrom: null as string | null,
});

test("addDays crosses month and year ends", () => {
  assert.equal(addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("planMoves moves missed items to the first day with time left", () => {
  const items = [item("2026-10-30", 45), item("2026-10-31", 30, "done"), item("2026-11-02", 40), item("2026-11-01", 20)];
  const moves = planMoves(items, settings, "2026-11-02");
  // Nov 1 is a rest day (Sunday) but already past; Monday has 60 min with 40 used.
  assert.deepEqual(
    moves.map((m) => [m.item.date, m.date]),
    [
      ["2026-10-30", "2026-11-03"],
      ["2026-11-01", "2026-11-02"],
    ],
  );
  assert.equal(moves[0].from, "2026-10-30");
});

test("planMoves skips rest days and keeps the first original date", () => {
  const missed = { ...item("2026-10-31", 30), rescheduledFrom: "2026-10-25" };
  const [m] = planMoves([missed], settings, "2026-11-01");
  assert.equal(m.date, "2026-11-02");
  assert.equal(m.from, "2026-10-25");
});

test("planMoves stops before the last exam and overflows to the freest day", () => {
  const s = { ...settings, exams: [{ name: "Final", date: "2026-11-05" }] };
  const items = [item("2026-11-01", 200), item("2026-11-02", 60)];
  const moves = planMoves(items, s, "2026-11-02");
  assert.ok(moves.every((m) => m.date < "2026-11-05"));
  assert.equal(moves[0].date, "2026-11-03");
});

test("planIcs writes all-day events with escaped, folded lines", () => {
  const planId = new ObjectId();
  const plan = {
    _id: planId,
    title: "DSA; midterm, prep",
    content: { ...settings, exams: [{ name: "Midterm", date: "2026-11-20" }] },
  } as unknown as MaterialDoc;
  const items = [
    {
      _id: new ObjectId(),
      date: "2026-11-03",
      topic: "Graphs ".repeat(20).trim(),
      activity: "quiz",
      minutes: 30,
      details: "line1\nline2",
      status: "todo",
    },
  ] as unknown as PlanItemDoc[];
  const ics = planIcs(plan, items, "https://lantern.test");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.match(ics, /X-WR-CALNAME:DSA\\; midterm\\, prep/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261103\r\nDTEND;VALUE=DATE:20261104/);
  assert.match(ics, /DESCRIPTION:line1\\nline2\\nhttps:\/\/lantern.test\/planner\//);
  assert.match(ics, /SUMMARY:📝 Midterm/);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
});
