import { connection } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, type DeadlineDoc } from "@/lib/server/db";
import { handler, HttpError, json, readJson, requireUser } from "@/lib/server/http";
import { toDeadline } from "@/lib/feed/deadlines";
import { fileNameMap } from "@/lib/feed/view";
import { DEADLINE_KIND_IDS } from "@/lib/shared/feed";

const DueAt = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.iso.datetime({ offset: true })]);

/** "YYYY-MM-DD" (all day, stored as UTC midnight) or an ISO instant. */
const parseDue = (v: string, allDay: boolean) => (allDay ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : new Date(v));

/** GET /api/deadlines?scope=review|upcoming: dates waiting for review, or confirmed upcoming ones. */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const review = req.nextUrl.searchParams.get("scope") !== "upcoming";
  const { deadlines } = await collections();
  const docs = await deadlines
    .find(
      review
        ? { userId: user._id, confirmed: false, rejectedAt: null }
        : { userId: user._id, confirmed: true, rejectedAt: null, dueAt: { $gte: new Date(Date.now() - 86_400_000) } },
    )
    .sort({ dueAt: 1 })
    .limit(200)
    .toArray();
  const names = await fileNameMap(docs.map((d) => d.fileId));
  return json({ deadlines: docs.map((d) => toDeadline(d, names)) });
});

const Fields = z.object({
  title: z.string().trim().min(1, "Every date needs a title.").max(160),
  kind: z.enum(DEADLINE_KIND_IDS),
  dueAt: DueAt,
  allDay: z.boolean(),
  course: z.string().trim().max(80).nullable(),
});

/** POST /api/deadlines: add a date by hand (confirmed straight away). */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const f = await readJson(req, Fields);
  const now = new Date();
  const doc: DeadlineDoc = {
    _id: new ObjectId(),
    userId: user._id,
    title: f.title,
    kind: f.kind,
    dueAt: parseDue(f.dueAt, f.allDay),
    allDay: f.allDay,
    courseLabel: f.course || null,
    source: "manual",
    confirmed: true,
    uncertain: false,
    rejectedAt: null,
    fileId: null,
    page: null,
    url: null,
    externalId: null,
    remindersSent: [],
    createdAt: now,
    updatedAt: now,
  };
  const { deadlines } = await collections();
  await deadlines.insertOne(doc);
  return json({ deadline: toDeadline(doc) }, 201);
});

const Patch = z.object({
  action: z.enum(["confirm", "reject", "save"]),
  items: z
    .array(Fields.partial().extend({ id: z.string().length(24) }))
    .min(1)
    .max(200),
});

/**
 * PATCH /api/deadlines: the review table's Confirm all / Confirm selected / Reject, saving any
 * edits made in the rows. Rejected dates are kept hidden so a Canvas sync doesn't bring them back.
 */
export const PATCH = handler(async (req) => {
  const user = await requireUser(req);
  const { action, items } = await readJson(req, Patch);
  const { deadlines } = await collections();
  const now = new Date();
  let changed = 0;
  for (const it of items) {
    if (!ObjectId.isValid(it.id)) continue;
    const set: Record<string, unknown> = { updatedAt: now };
    if (action === "reject") set.rejectedAt = now;
    else {
      if (action === "confirm") set.confirmed = true;
      if (it.title !== undefined) set.title = it.title;
      if (it.kind !== undefined) set.kind = it.kind;
      if (it.course !== undefined) set.courseLabel = it.course || null;
      if (it.dueAt !== undefined) {
        const allDay = it.allDay ?? it.dueAt.length === 10;
        const due = parseDue(it.dueAt, allDay);
        if (Number.isNaN(due.getTime())) throw new HttpError(400, `"${it.title ?? "A date"}" has an invalid date.`);
        set.dueAt = due;
        set.allDay = allDay;
        // An edited date is the learner's call: no longer uncertain, reminders start over.
        set.uncertain = false;
        set.remindersSent = [];
      }
    }
    const r = await deadlines.updateOne({ _id: new ObjectId(it.id), userId: user._id }, { $set: set });
    changed += r.modifiedCount;
  }
  return json({ changed });
});
