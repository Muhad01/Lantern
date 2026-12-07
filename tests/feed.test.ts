import assert from "node:assert/strict";
import { test } from "node:test";
import { related, score, urgency } from "../lib/feed/score";
import { looksLikeSyllabus, normalizeExtracted } from "../lib/feed/deadlines";
import { templateBriefing } from "../lib/feed/build";
import { addDays, daysBetween, deadlineDate, inQuietHours, zonedParts, zonedTime } from "../lib/shared/feed";

test("urgency rises as a deadline gets closer", () => {
  assert.equal(urgency(null), 0);
  assert.equal(urgency(0), 1);
  assert.equal(urgency(-2), 1, "overdue counts as most urgent");
  assert.equal(urgency(1), 1);
  assert.ok(urgency(3) > urgency(10));
  assert.equal(urgency(100), 0);
});

test("score ranks an exam in 2 days on a weak topic above an idle nudge", () => {
  const exam = score("deadline", { daysUntil: 2, mastery: 0.3 });
  const idle = score("inactivity", { idleDays: 6 });
  assert.ok(exam > idle, `${exam} vs ${idle}`);
  assert.ok(score("manual", { pinned: true }) > score("manual", {}));
});

test("related links labels by shared words or course codes", () => {
  assert.ok(related("HCI midterm", "HCI 101: gulfs of execution"));
  assert.ok(related("Review Bayes theorem", "Bayes rule practice"));
  assert.ok(!related("Final exam", "Midterm exam"), "stop words alone don't count");
  assert.ok(related("CS101 assignment 3", "CS 101 recursion"));
  assert.ok(!related("CS101 quiz", "CS 102 notes"), "different numbered courses stay apart");
});

test("looksLikeSyllabus matches common file names", () => {
  for (const n of ["HCI_Syllabus_2026.pdf", "course-outline.docx", "Class schedule.pdf"]) assert.ok(looksLikeSyllabus(n), n);
  assert.ok(!looksLikeSyllabus("Lecture 4 slides.pdf"));
});

test("normalizeExtracted keeps valid future dates and flags guesses", () => {
  const { course, items } = normalizeExtracted(
    {
      course: " HCI 101 ",
      items: [
        { title: "Midterm", kind: "exam", date: "2026-12-12", time: "09:30", confidence: "high", page: 2 },
        { title: "Essay", kind: "essay?", date: "2026-12-20", confidence: "medium" },
        { title: "Old quiz", kind: "quiz", date: "2026-11-01", confidence: "high" },
        { title: "", kind: "exam", date: "2026-12-30" },
        { title: "Bad date", kind: "exam", date: "12/30/2026" },
        { title: "Guessed year", kind: "reading", date: "2027-01-05", confidence: "high", year_guessed: true },
      ],
    },
    { tz: "Asia/Karachi", today: "2026-12-07" },
  );
  assert.equal(course, "HCI 101");
  assert.deepEqual(items.map((i) => i.title), ["Midterm", "Essay", "Guessed year"]);
  const [mid, essay, guessed] = items;
  assert.equal(mid.allDay, false);
  assert.equal(mid.dueAt.toISOString(), "2026-12-12T04:30:00.000Z", "09:30 in Karachi is 04:30 UTC");
  assert.equal(mid.page, 2);
  assert.equal(mid.uncertain, false);
  assert.equal(essay.kind, "other");
  assert.equal(essay.allDay, true);
  assert.equal(essay.uncertain, true);
  assert.equal(guessed.uncertain, true);
});

test("templateBriefing mentions the exam and the time needed", () => {
  assert.match(templateBriefing([]), /Nothing urgent/);
  const text = templateBriefing([
    { title: "Review for HCI midterm", reason: "Exam in 3 days · HCI", minutes: 25, kind: "deadline" },
    { title: "Flashcards: Bayes", reason: "12 cards due", minutes: 10, kind: "flashcards" },
  ]);
  assert.match(text, /^Your HCI midterm is in 3 days\./);
  assert.match(text, /About 35 minutes/);
});

test("quiet hours work across midnight", () => {
  assert.ok(inQuietHours("22:00", "08:00", 23 * 60));
  assert.ok(inQuietHours("22:00", "08:00", 7 * 60));
  assert.ok(!inQuietHours("22:00", "08:00", 12 * 60));
  assert.ok(inQuietHours("13:00", "14:00", 13 * 60 + 30));
  assert.ok(!inQuietHours("09:00", "09:00", 9 * 60), "equal start and end = never quiet");
});

test("time zone helpers survive DST changes", () => {
  // New York springs forward on 2026-03-08.
  assert.equal(zonedTime("America/New_York", "2026-03-07", 5).toISOString(), "2026-03-07T10:00:00.000Z");
  assert.equal(zonedTime("America/New_York", "2026-03-09", 5).toISOString(), "2026-03-09T09:00:00.000Z");
  const p = zonedParts("Asia/Karachi", new Date("2026-12-07T20:30:00Z"));
  assert.equal(p.date, "2026-12-08");
  assert.equal(p.minutes, 90);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2026-12-07", "2026-12-12"), 5);
  assert.equal(deadlineDate({ dueAt: "2026-12-12T00:00:00.000Z", allDay: true }, "America/New_York"), "2026-12-12");
  assert.equal(deadlineDate({ dueAt: "2026-12-12T02:00:00.000Z", allDay: false }, "America/New_York"), "2026-12-11");
});
