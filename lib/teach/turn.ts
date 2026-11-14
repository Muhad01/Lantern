import "server-only";
import { recordCheck } from "@/lib/memory";
import { ObjectId } from "mongodb";
import { streamText } from "ai";
import {
  collections,
  type ActivityDoc,
  type FileDoc,
  type SessionEventDoc,
  type SessionStateDoc,
  type UserDoc,
} from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { credentialsFor } from "@/lib/server/providers";
import { getModel } from "@/lib/ai/router";
import { recordUsage } from "@/lib/ai/usage";
import { toProviderError } from "@/lib/ai/generate";
import { gate } from "@/lib/ai/queue";
import { teachingStyleInstructions } from "@/lib/ai/prompts";
import { languageLabel } from "@/lib/ai/agent";
import {
  commandLabel,
  type BoardCommand,
  type Cursor,
  type LessonPlan,
  type Segment,
  type TurnAction,
  type TurnLine,
} from "@/lib/shared/teach";
import { ensurePlan, planOf } from "./plan";
import { JsonLines, parseSegment } from "./segments";
import { resolvePhrase, unionRect } from "./phrase";

const PAGE_TEXT_MAX = 4500;
const HISTORY_EVENTS = 48;

type Ctx = {
  user: UserDoc;
  activity: ActivityDoc;
  plan: LessonPlan;
  state: SessionStateDoc;
  file: FileDoc | null;
  turn: number;
  started: number;
};

/**
 * Runs one tutor turn (spec 07): applies the learner's action to the cursor, asks the main model
 * for a JSON-lines turn, validates and resolves every segment, persists it as a session event and
 * yields it to the browser. A newer turn (an interruption) stops this one at the next segment.
 */
export async function* runTurn(
  user: UserDoc,
  activityId: ObjectId,
  input: TurnAction,
  signal: AbortSignal,
): AsyncGenerator<TurnLine> {
  const c = await collections();
  let activity = await c.activities.findOne({ _id: activityId, userId: user._id });
  if (!activity || (activity.type !== "pdf" && activity.type !== "whiteboard"))
    throw new HttpError(404, "This session doesn't exist or was deleted.");
  activity = await ensurePlan(user, activity);
  const plan = planOf(activity);
  if (!plan.keypoints.length) throw new HttpError(400, "This session has no lesson plan.");

  // Claim a new turn: the previous one (if still streaming) sees it's been superseded and stops.
  const now = new Date();
  const claimed = await c.activities.findOneAndUpdate(
    { _id: activityId, userId: user._id },
    {
      $inc: { "session.turn": 1 },
      $set: { "session.status": "active", "session.lastActiveAt": now, updatedAt: now },
    },
    { returnDocument: "after" },
  );
  if (!claimed?.session) throw new HttpError(404, "This session doesn't exist or was deleted.");
  if (!claimed.session.startedAt) {
    await c.activities.updateOne({ _id: activityId }, { $set: { "session.startedAt": now } });
    // A new tutor session counts toward this week's study days (spec 11).
    void import("@/lib/study/days").then((m) => m.recordStudy(user._id, { minutes: 10, sessions: 1 }));
  }
  const file = activity.plan?.fileId
    ? await c.files.findOne({ _id: activity.plan.fileId, userId: user._id })
    : null;
  const ctx: Ctx = {
    user,
    activity: claimed,
    plan,
    state: claimed.session,
    file,
    turn: claimed.session.turn,
    started: (claimed.session.startedAt ?? now).getTime(),
  };
  yield { kind: "turn", turn: ctx.turn };

  // ---------- Apply the action ----------
  let task: string;
  const resumed = input.action === "start" && ctx.state.seq > 0;
  switch (input.action) {
    case "start":
      task = resumed
        ? "The learner just came back to this session. Welcome them back in one sentence, recap in one sentence where you were, then continue teaching the current keypoint."
        : ctx.activity.type === "pdf"
          ? startPdfTask(ctx)
          : startWhiteboardTask();
      break;
    case "continue":
      task = "Continue teaching from exactly where you stopped. Don't repeat what was already said.";
      break;
    case "next":
    case "back":
    case "skip":
    case "goto":
    case "page": {
      const moved = await moveCursor(ctx, input);
      yield { kind: "cursor", cursor: ctx.state.cursor, keypoints: ctx.state.keypoints };
      task = moved;
      break;
    }
    case "user": {
      const text = input.text.trim().slice(0, 2000);
      if (input.interruptedSeq != null) await markSkipped(ctx, input.interruptedSeq);
      await addEvent(ctx, "user", { text });
      const attached = input.fileIds?.length ? await attachSources(ctx, input.fileIds) : [];
      const prefix = attached.length
        ? `The learner attached ${attached.map((n) => `"${n}"`).join(", ")} (now in SOURCES). `
        : "";
      const where = input.interruptedSeq != null ? await interruptedAt(ctx, input.interruptedSeq) : null;
      task =
        prefix +
        (where
          ? `The learner interrupted you while you were saying: "${where}". They said: "${text}". Answer them directly and briefly (use the board if it helps). Then say "Back to where we were…" and continue the interrupted explanation. End with "continue".`
          : `The learner said: "${text}". Respond to it directly and briefly (use the board if it helps), then carry on with the lesson.`);
      break;
    }
    case "answer": {
      const check = ctx.state.pendingCheck;
      const said = input.optionIndex != null && check ? check.options[input.optionIndex] : (input.text ?? "");
      await addEvent(ctx, "user", { text: said || "(no answer)" });
      if (!check) {
        task = `The learner said: "${said}". Respond briefly, then continue the lesson.`;
        break;
      }
      const idx = input.optionIndex ?? matchOption(said, check.options);
      const correct = idx == null ? null : idx === check.answerIndex;
      await c.activities.updateOne({ _id: activityId }, { $set: { "session.pendingCheck": null } });
      ctx.state.pendingCheck = null;
      yield { kind: "check", correct, answerIndex: correct === null ? null : check.answerIndex };
      // Spec 13: quick-check results move topic mastery for the current keypoint.
      const topic = ctx.plan.keypoints[ctx.state.cursor.keypoint]?.title;
      if (correct !== null && topic) void recordCheck(user, topic, correct);
      const right = check.options[check.answerIndex];
      task =
        correct === true
          ? `Quick check "${check.question}": the learner answered "${said}", which is correct. Affirm it in one sentence and explain briefly why it's right, then continue.`
          : correct === false
            ? `Quick check "${check.question}": the learner answered "${said}", which is wrong; the right answer is "${right}". Gently correct them: say why their choice is tempting, why "${right}" is right, then continue.`
            : `Quick check "${check.question}" (correct answer: "${right}"). The learner replied "${said}". Judge whether that means the right answer; react kindly (affirm or gently correct, with why), then continue.`;
      break;
    }
  }

  // ---------- Generate ----------
  const model = await getModel(user, "main");
  const creds = await credentialsFor(user, model.provider);
  if (creds) await gate(model.provider, creds.key, creds.plan);

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort);
  const timeout = setTimeout(() => controller.abort(), 90_000);

  const reader = new JsonLines();
  let ended = false;
  let checkOpen = false;
  let produced = 0;
  try {
    const result = streamText({
      model: model.model,
      instructions: instructionsFor(ctx),
      prompt: await contextFor(ctx, task),
      maxOutputTokens: 1800,
      maxRetries: 1,
      abortSignal: controller.signal,
    });
    for await (const part of result.stream) {
      if (part.type === "text-delta") {
        for (const raw of reader.push(part.text)) {
          for await (const line of handle(ctx, raw, checkOpen)) {
            if (line.kind === "seg") {
              produced++;
              if (line.seg.type === "quick_check") checkOpen = true;
              if (line.seg.type === "end_turn") ended = true;
            }
            yield line;
          }
          if (ended || (await superseded(ctx))) {
            controller.abort();
            break;
          }
        }
        if (ended || controller.signal.aborted) break;
      } else if (part.type === "finish") {
        const u = part.totalUsage;
        await recordUsage({
          user,
          provider: model.provider,
          model: model.modelId,
          task: "teaching",
          slot: model.slot,
          activityId,
          inputTokens: u.inputTokens,
          outputTokens: u.outputTokens,
          freeTier: creds?.plan === "free",
        });
      } else if (part.type === "error") {
        throw part.error;
      }
    }
    if (!ended && !controller.signal.aborted) {
      for (const raw of reader.flush())
        for await (const line of handle(ctx, raw, checkOpen)) {
          if (line.kind === "seg") {
            produced++;
            if (line.seg.type === "end_turn") ended = true;
          }
          yield line;
        }
    }
    if (!ended && !signal.aborted && !(await superseded(ctx))) {
      if (!produced) {
        yield { kind: "error", error: "The tutor's reply came out garbled. Try again or ask a question." };
      } else {
        const seg: Segment = { type: "end_turn", next: "await_user" };
        const seq = await addEvent(ctx, "end_turn", seg);
        yield { kind: "seg", seq, turn: ctx.turn, seg };
      }
    }
  } catch (err) {
    if (!signal.aborted && !controller.signal.aborted) {
      yield { kind: "error", error: toProviderError(model.provider, err).message };
    }
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", onAbort);
  }
  if (!signal.aborted) yield { kind: "done" };
}

/** Validates, resolves and persists one raw segment; yields what the browser should get. */
async function* handle(ctx: Ctx, raw: unknown, checkOpen: boolean): AsyncGenerator<TurnLine> {
  const kind = ctx.activity.type === "pdf" ? "pdf" : "whiteboard";
  const parsed = parseSegment(raw, kind);
  if (!parsed) return;
  let { seg } = parsed;
  // After a quick check the tutor waits for the answer, whatever else it planned.
  if (checkOpen && seg.type !== "end_turn") return;

  if (seg.type === "cmd") {
    const cmd = await resolveCommand(ctx, seg);
    if (!cmd) return;
    seg = { type: "cmd", ...cmd };
  }
  if (seg.type === "quick_check" && parsed.check) {
    const seq = await addEvent(ctx, "quick_check", { ...seg, answerIndex: parsed.check.answerIndex });
    const c = await collections();
    const pendingCheck = { seq, ...parsed.check };
    await c.activities.updateOne(
      { _id: ctx.activity._id },
      { $set: { "session.pendingCheck": pendingCheck } },
    );
    ctx.state.pendingCheck = pendingCheck;
    yield { kind: "seg", seq, turn: ctx.turn, seg };
    const end: Segment = { type: "end_turn", next: "await_user" };
    yield { kind: "seg", seq: await addEvent(ctx, "end_turn", end), turn: ctx.turn, seg: end };
    return;
  }
  if (seg.type === "end_turn" && seg.next === "next_page" && ctx.activity.type === "pdf") {
    const next = nextWalkPage(ctx);
    if (next) await setCursor(ctx, pageCursor(ctx, next));
    else seg = { type: "end_turn", next: "await_user" }; // end of the walk (or the scope)
  }
  if (seg.type === "end_turn" && seg.next === "next_page") {
    const seq = await addEvent(ctx, seg.type, seg);
    yield { kind: "cursor", cursor: ctx.state.cursor, keypoints: ctx.state.keypoints };
    yield { kind: "seg", seq, turn: ctx.turn, seg };
    return;
  }
  const seq = await addEvent(ctx, seg.type, seg);
  yield { kind: "seg", seq, turn: ctx.turn, seg };
  if (seg.type === "cmd" && (seg.cmd === "go_to_page" || seg.cmd === "mark_keypoint")) {
    yield { kind: "cursor", cursor: ctx.state.cursor, keypoints: ctx.state.keypoints };
  }
}

async function resolveCommand(ctx: Ctx, cmd: BoardCommand): Promise<BoardCommand | null> {
  const c = await collections();
  const log = (why: string) =>
    console.info(`[teach] skipped ${cmd.cmd} (${why}) in session ${ctx.activity._id.toHexString()}`);

  if (cmd.cmd === "mark_keypoint") {
    const idx = ctx.plan.keypoints.findIndex((k) => k.id === cmd.keypointId);
    if (idx < 0) return (log("unknown keypoint"), null);
    const keypoints = { ...ctx.state.keypoints, [cmd.keypointId!]: cmd.status ?? "done" };
    let cursor = ctx.state.cursor;
    if (cmd.status === "done" && idx === cursor.keypoint && idx + 1 < ctx.plan.keypoints.length) {
      const next = ctx.plan.keypoints[idx + 1];
      keypoints[next.id] = "active";
      cursor = { ...cursor, keypoint: idx + 1 };
    }
    ctx.state.keypoints = keypoints;
    await setCursor(ctx, cursor);
    return cmd;
  }

  if (ctx.activity.type === "pdf") {
    if (!ctx.file) return (log("no file"), null);
    if (cmd.cmd === "go_to_page") {
      const page = clampPage(ctx, cmd.page!);
      await setCursor(ctx, { ...ctx.state.cursor, page });
      return { ...cmd, page };
    }
    if (cmd.cmd === "zoom") return { ...cmd, page: cmd.page ?? ctx.state.cursor.page ?? 1 };
    if (cmd.cmd === "set_scope") {
      const from = clampPage(ctx, cmd.scopeFrom!);
      const to = Math.max(from, clampPage(ctx, cmd.scopeTo!));
      ctx.plan.scope = { from, to };
      await c.activities.updateOne({ _id: ctx.activity._id }, { $set: { "plan.scope": ctx.plan.scope } });
      const page = ctx.state.cursor.page ?? 1;
      if (page < from || page > to) await setCursor(ctx, pageCursor(ctx, from));
      return { ...cmd, scopeFrom: from, scopeTo: to };
    }
    const page = cmd.page ?? ctx.state.cursor.page ?? 1;
    if (!cmd.phrase) return (log("no phrase"), null);
    const doc = await c.pages.findOne({ fileId: ctx.file._id, page }, { projection: { words: 1 } });
    const rects = resolvePhrase(doc?.words, cmd.phrase);
    if (!rects?.length) return (log(`phrase not found on p.${page}: "${cmd.phrase}"`), null);
    if (cmd.cmd === "circle") return { ...cmd, page, rects: [unionRect(rects)] };
    return { ...cmd, page, rects };
  }

  // Whiteboard
  if (cmd.cmd === "insert_slide") {
    if (!ObjectId.isValid(cmd.fileId!)) return (log("bad file id"), null);
    const f = await c.files.findOne({ _id: new ObjectId(cmd.fileId!), userId: ctx.user._id });
    if (!f || f.status !== "ready" || !f.pageCount || cmd.page! > f.pageCount)
      return (log("slide not available"), null);
    return { ...cmd, caption: `Source: ${f.name} · page ${cmd.page}` };
  }
  if (["write", "bullet_list", "diagram", "equation"].includes(cmd.cmd)) {
    return { ...cmd, id: cmd.id ?? `e${ctx.state.seq + 1}` };
  }
  return cmd;
}

/** Files attached from the session's + button become sources of the current keypoint. */
async function attachSources(ctx: Ctx, ids: string[]): Promise<string[]> {
  const c = await collections();
  const files = await c.files
    .find({
      _id: { $in: ids.filter(ObjectId.isValid).map((i) => new ObjectId(i)) },
      userId: ctx.user._id,
      status: "ready",
    })
    .toArray();
  if (!files.length) return [];
  const k = ctx.state.cursor.keypoint;
  const added = files.map((f) => ({
    fileId: f._id.toHexString(),
    pages: [1, 2].filter((p) => p <= (f.pageCount ?? 1)),
  }));
  ctx.plan.keypoints[k] = {
    ...ctx.plan.keypoints[k],
    sources: [...added, ...ctx.plan.keypoints[k].sources].slice(0, 4),
  };
  await c.activities.updateOne(
    { _id: ctx.activity._id },
    { $set: { [`plan.points.${k}.sources`]: ctx.plan.keypoints[k].sources } },
  );
  return files.map((f) => f.name);
}

function clampPage(ctx: Ctx, page: number) {
  const max = ctx.file?.pageCount ?? 1;
  return Math.min(Math.max(1, Math.round(page)), max);
}

/** Marks keypoint `k` active (earlier ones done, later active ones back to pending). */
function activate(ctx: Ctx, k: number) {
  for (const [j, kp] of ctx.plan.keypoints.entries()) {
    if (j < k && ctx.state.keypoints[kp.id] !== "done") ctx.state.keypoints[kp.id] = "done";
    if (j === k) ctx.state.keypoints[kp.id] = "active";
    if (j > k && ctx.state.keypoints[kp.id] === "active") ctx.state.keypoints[kp.id] = "pending";
  }
}

/** The keypoint a PDF page belongs to: the one listing it, else the last one starting before it. */
function ownerOf(ctx: Ctx, page: number): number {
  const ks = ctx.plan.keypoints;
  const direct = ks.findIndex((k) => k.sources.some((s) => s.pages.includes(page)));
  if (direct >= 0) return direct;
  let owner = 0;
  ks.forEach((k, i) => {
    const first = k.sources[0]?.pages[0];
    if (first != null && first <= page) owner = i;
  });
  return owner;
}

/** Cursor for a PDF page, moving the keypoint along with it. */
function pageCursor(ctx: Ctx, page: number): Cursor {
  const p = clampPage(ctx, page);
  const k = ownerOf(ctx, p);
  if (k !== ctx.state.cursor.keypoint) activate(ctx, k);
  return { keypoint: k, page: p };
}

/** The next page of the walk: planned content pages, in order, inside the learner's scope. */
function nextWalkPage(ctx: Ctx): number | null {
  const cur = ctx.state.cursor.page ?? 0;
  const scope = ctx.plan.scope;
  const walk = [...new Set(ctx.plan.keypoints.flatMap((k) => k.sources.flatMap((s) => s.pages)))].sort(
    (a, b) => a - b,
  );
  return walk.find((p) => p > cur && (!scope || (p >= scope.from && p <= scope.to))) ?? null;
}

function startPdfTask(ctx: Ctx): string {
  const total = ctx.file?.pageCount ?? 0;
  const name = ctx.user.fullName?.split(" ")[0];
  const long = total > 40 && !ctx.plan.scope;
  return [
    `The walkthrough is starting. Greet the learner${name ? ` by name (${name})` : ""} in one sentence that uses what you know about them (e.g. a test coming up).`,
    "Then give a roadmap: the 3 main questions this lecture answers, in one or two sentences.",
    long
      ? `This deck is long (${total} pages). Ask which pages their exam or syllabus covers (e.g. "Does your test go up to slide 33?") and end with await_user. When they answer, use set_scope.`
      : `Then go to page ${ctx.state.cursor.page ?? 1} and start teaching it.`,
  ].join(" ");
}

async function setCursor(ctx: Ctx, cursor: Cursor) {
  ctx.state.cursor = cursor;
  const c = await collections();
  await c.activities.updateOne(
    { _id: ctx.activity._id },
    { $set: { "session.cursor": cursor, "session.keypoints": ctx.state.keypoints } },
  );
}

/** Deterministic navigation (next / back / skip / jump / manual page turn), before the tutor speaks. */
async function moveCursor(ctx: Ctx, input: TurnAction): Promise<string> {
  const { plan } = ctx;
  const cur = ctx.state.cursor;
  const isPdf = ctx.activity.type === "pdf";
  const thin = new Set(plan.thinPages ?? []);
  const toKeypoint = (i: number): Cursor => {
    const k = Math.min(Math.max(0, i), plan.keypoints.length - 1);
    activate(ctx, k);
    return { keypoint: k, page: isPdf ? (plan.keypoints[k]?.sources[0]?.pages[0] ?? cur.page) : null };
  };
  const pageNote = (p: number) =>
    thin.has(p) ? " It has very little on it: cover it in one sentence and offer to move on." : "";
  let next: Cursor;
  let note: string;
  switch (input.action) {
    case "next":
      if (isPdf) {
        next = pageCursor(ctx, (cur.page ?? 1) + 1);
        note = `The learner asked for the next page. You are now on page ${next.page}. Teach this page.${pageNote(next.page!)}`;
      } else {
        next = toKeypoint(cur.keypoint + 1);
        note = `The learner asked to move on. Start keypoint ${plan.keypoints[next.keypoint].id}.`;
      }
      break;
    case "back":
      if (isPdf) {
        next = pageCursor(ctx, (cur.page ?? 1) - 1);
        note = `The learner went back to page ${next.page}. Briefly go over this page again.`;
      } else {
        next = toKeypoint(cur.keypoint - 1);
        note = `The learner went back. Briefly revisit keypoint ${plan.keypoints[next.keypoint].id}.`;
      }
      break;
    case "page": {
      next = pageCursor(ctx, input.page);
      const p = next.page!;
      const from = cur.page ?? 1;
      note =
        p === from + 1
          ? `The learner turned to the next page (${p}) themselves. Teach this page.${pageNote(p)}`
          : p === from
            ? "The learner is looking at the current page again. Continue."
            : `The learner jumped from page ${from} to page ${p} themselves. Say you noticed (e.g. "I see you jumped to page ${p}") and ask in one sentence whether they want you to explain this one. Don't mark anything yet; end with await_user.`;
      break;
    }
    case "skip":
      next = toKeypoint(cur.keypoint + 1);
      note = `The learner skipped ahead (they already know the previous part). Start keypoint ${plan.keypoints[next.keypoint].id}${isPdf && next.page ? ` on page ${next.page}` : ""}.`;
      break;
    case "goto":
      next = toKeypoint(input.keypoint);
      note = `The learner jumped to keypoint ${plan.keypoints[next.keypoint].id} from the outline. Teach it${isPdf && next.page ? ` starting on page ${next.page}` : ""}.`;
      break;
    default:
      return "";
  }
  await addEvent(ctx, "system", { note: input.action === "page" ? `page ${input.page}` : input.action });
  await setCursor(ctx, next);
  return note;
}

async function nextSeq(ctx: Ctx): Promise<number> {
  const c = await collections();
  const r = await c.activities.findOneAndUpdate(
    { _id: ctx.activity._id },
    { $inc: { "session.seq": 1 } },
    { returnDocument: "after", projection: { "session.seq": 1 } },
  );
  const seq = r?.session?.seq ?? ctx.state.seq + 1;
  ctx.state.seq = seq;
  return seq;
}

async function addEvent(ctx: Ctx, type: SessionEventDoc["type"], payload: object): Promise<number> {
  const c = await collections();
  const seq = await nextSeq(ctx);
  await c.sessionEvents.insertOne({
    _id: new ObjectId(),
    activityId: ctx.activity._id,
    userId: ctx.user._id,
    seq,
    turn: ctx.turn,
    type,
    payload: payload as Record<string, unknown>,
    tMs: Date.now() - ctx.started,
    createdAt: new Date(),
  });
  return seq;
}

async function superseded(ctx: Ctx) {
  const c = await collections();
  const a = await c.activities.findOne({ _id: ctx.activity._id }, { projection: { "session.turn": 1 } });
  return (a?.session?.turn ?? ctx.turn) !== ctx.turn;
}

/** Events generated after the point the learner interrupted were never heard. */
async function markSkipped(ctx: Ctx, lastHeard: number) {
  const c = await collections();
  await c.sessionEvents.updateMany(
    { activityId: ctx.activity._id, seq: { $gt: lastHeard }, turn: { $lt: ctx.turn }, type: { $ne: "user" } },
    { $set: { skipped: true } },
  );
}

async function interruptedAt(ctx: Ctx, seq: number): Promise<string | null> {
  const c = await collections();
  const e = await c.sessionEvents.findOne(
    { activityId: ctx.activity._id, seq: { $lte: seq }, type: "say" },
    { sort: { seq: -1 } },
  );
  return e ? String((e.payload as { text?: string }).text ?? "") : null;
}

function matchOption(said: string, options: string[]): number | null {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const s = n(said);
  if (!s) return null;
  const letter = /^(?:option |answer )?([abcde])$/.exec(s);
  if (letter) return letter[1].charCodeAt(0) - 97 < options.length ? letter[1].charCodeAt(0) - 97 : null;
  const ordinal = ["first", "second", "third", "fourth", "fifth"].findIndex(
    (o) => s.includes(`the ${o}`) || s === o,
  );
  if (ordinal >= 0 && ordinal < options.length) return ordinal;
  const exact = options.findIndex((o) => n(o) === s);
  if (exact >= 0) return exact;
  const contains = options
    .map((o, i) => ({ i, hit: n(o).length > 3 && (s.includes(n(o)) || n(o).includes(s)) }))
    .filter((x) => x.hit);
  return contains.length === 1 ? contains[0].i : null;
}

// ---------- Prompting ----------

/** Spec 08 page-by-page behaviour, shaped by the session settings. */
function pdfRules(ctx: Ctx): string[] {
  const s = ctx.state.settings;
  const checks =
    s.checkFrequency === "off"
      ? "- Don't ask quick checks; ask open questions out loud only if it really helps."
      : s.checkFrequency === "every"
        ? "- On every content page: after circling the crucial line, ask a quick check about it."
        : "- About every second content page: after circling the crucial line, ask a quick check about it.";
  return [
    "- For each content page: explain it in your own words; highlight the key definition in green, important clauses in yellow and key terms in blue; write ONE margin note summarising the page (anchored to its main phrase); circle the most crucial line.",
    checks,
    "- Use a concrete real-world example for abstract ideas. If the learner has a test coming, add a short exam tip ('In your exam, if they ask for…').",
    "- Pages marked THIN (title, blank, references): cover them in one sentence, no marks.",
    s.autoAdvance
      ? '- When a page is done, end with "next_page" and continue on the next page yourself.'
      : '- When a page is done, ask briefly if they are ready for the next page and end with await_user. Before moving on, if a key idea on this page was missed in a quick check, hold them back with one quick point ("Before we move on, one quick thing on this page…").',
  ];
}

/** Spec 09 whiteboard lesson flow, one keypoint at a time. */
function whiteboardRules(ctx: Ctx): string[] {
  const f = ctx.state.settings?.checkFrequency ?? "sometimes";
  const checks =
    f === "off"
      ? "- Don't ask quick checks unless the learner asks to be tested."
      : f === "every"
        ? "- 5. End every keypoint with a quick check about the idea just taught, with plausible wrong options."
        : "- 5. About every second keypoint, end with a quick check about the idea just taught, with plausible wrong options.";
  return [
    "- Teach each keypoint in this order, spread over a few turns:",
    "- 1. new_page if the board already holds an earlier keypoint, then write the keypoint as a heading.",
    "- 2. Explain it out loud while writing 2–4 concise handwritten lines (write / bullet_list); highlight or underline the words that matter.",
    "- 3. If SOURCES has material for it, show the evidence with insert_slide and refer to it (\"on page 4 of your slides…\").",
    "- 4. Draw a diagram when a relationship or process helps (e.g. User ⇄ System); arrows and circles can tie board items together.",
    checks,
    "- 6. React to the answer, summarise the keypoint in one sentence, mark_keypoint done, and continue to the next one.",
    "- Keep board text short (a few words per line), like a teacher writing on a whiteboard, never full paragraphs.",
  ];
}

function startWhiteboardTask(): string {
  return [
    "The session is starting.",
    "Greet the learner in one short sentence and restate their situation from LEARNER (e.g. first time seeing the material, a test date) if known.",
    `Write "Today's lesson" as the title and the lesson title under it as a heading, then list the 2–3 questions this lesson will answer as a bullet_list (and say them).`,
    "Then start teaching the first keypoint.",
  ].join(" ");
}

function instructionsFor(ctx: Ctx): string {
  const pdf = ctx.activity.type === "pdf";
  return [
    `You are Lumi, a warm, patient tutor running a live spoken ${pdf ? "slide-by-slide walkthrough of the learner's PDF" : "whiteboard lesson"}. Everything you say is read aloud and drives the ${pdf ? "PDF viewer" : "whiteboard"} in sync.`,
    "Output ONLY JSON Lines: one JSON object per line. No prose outside JSON, no code fences, no comments.",
    "Segments:",
    '{"type":"say","text":"..."}  1–2 short spoken sentences. Plain spoken words only: no Markdown, no LaTeX, no lists, no URLs, no emoji. Say maths in words.',
    '{"type":"cmd","cmd":"...", ...}  a board action. It fires when the say BEFORE it starts playing, so put each command right after the say that talks about it.',
    '{"type":"quick_check","question":"...","options":["...","...","..."],"answer_index":0}  a multiple-choice check (3 options, one correct). At most one per turn; nothing after it except end_turn.',
    '{"type":"end_turn","next":"continue" | "next_page" | "await_user"}  always the last line.',
    pdf
      ? [
          "Commands (PDF):",
          '{"type":"cmd","cmd":"highlight","page":3,"target":{"phrase":"exact words from the page"},"color":"yellow|green|blue"}',
          '{"type":"cmd","cmd":"underline","page":3,"target":{"phrase":"..."}}',
          '{"type":"cmd","cmd":"circle","page":3,"target":{"phrase":"..."}}',
          '{"type":"cmd","cmd":"margin_note","page":3,"anchor":{"phrase":"..."},"text":"short handwritten note, up to 3 lines separated by \\n"}',
          '{"type":"cmd","cmd":"go_to_page","page":4}',
          '{"type":"cmd","cmd":"zoom","page":3,"region":"fit"}',
          '{"type":"cmd","cmd":"set_scope","from":1,"to":33}  limit the walkthrough to the pages the learner said matter',
          "Phrases must be copied EXACTLY from the page text below: 2–12 consecutive words, on one page. Never invent text that isn't on the page. Go to a page before marking it. Use 1–4 marks per page; don't mark everything.",
        ].join("\n")
      : [
          "Commands (whiteboard). The board lays items out top to bottom automatically. Give items a short id so you can point at them later.",
          '{"type":"cmd","cmd":"write","id":"t1","text":"...","style":"title|heading|body"}',
          '{"type":"cmd","cmd":"bullet_list","id":"b1","items":["...","..."]}',
          '{"type":"cmd","cmd":"equation","id":"q1","latex":"E = mc^2"}',
          '{"type":"cmd","cmd":"diagram","id":"d1","title":"...","spec":"flowchart LR\\n  A[Goal] --> B[Action]"}  (Mermaid flowchart/sequence/mindmap source; keep it under 15 nodes)',
          '{"type":"cmd","cmd":"insert_slide","file_id":"<id from SOURCES>","page":4}  show a page of the learner\'s file',
          '{"type":"cmd","cmd":"arrow","from_el":"t1","to_el":"d1","label":"..."}',
          '{"type":"cmd","cmd":"circle","element":"q1"}',
          '{"type":"cmd","cmd":"highlight","element":"b1","phrase":"exact words of that item","color":"yellow|green|blue"}  highlighter over board text (omit phrase to mark the whole item)',
          '{"type":"cmd","cmd":"underline","element":"t2","phrase":"..."}',
          '{"type":"cmd","cmd":"new_page"}  start a clean board for a new keypoint',
        ].join("\n"),
    '{"type":"cmd","cmd":"mark_keypoint","keypoint_id":"k2","status":"done"}  once a keypoint has been taught (and checked).',
    "How to teach:",
    "- A turn is 3–8 segments, about 20–40 seconds of speech, one idea at a time. Show, don't just tell: use the board in most turns.",
    '- end_turn "continue" when you have more to explain and the learner doesn\'t need to act; "next_page" when this page is done and the next page continues the same keypoint; "await_user" after a quick check, after asking the learner something, or when the lesson is complete.',
    ...(pdf
      ? pdfRules(ctx)
      : whiteboardRules(ctx)),
    pdf
      ? "- When all keypoints are done, summarise the lesson in 2–3 sentences, mark the last keypoint done and end with await_user."
      : "- When all keypoints are done: recap the board in 2–3 sentences (point at the key items with circle/highlight), mark the last keypoint done, then offer to make flashcards from this lesson, take a 5-question quiz, or export the notes, and end with await_user.",
    `- Speak in ${languageLabel(ctx.user, ctx.activity)}. Keep sentences short; they are captioned word by word.`,
    teachingStyleInstructions(ctx.activity.explanationMode ?? ctx.user.explanationMode),
  ].join("\n");
}

async function contextFor(ctx: Ctx, task: string): Promise<string> {
  const c = await collections();
  const { plan, state } = ctx;
  const cur = plan.keypoints[state.cursor.keypoint];
  const lines: string[] = [];
  lines.push(`LESSON: ${plan.title}`);
  if (plan.description) lines.push(plan.description);
  if (plan.learnerContext) lines.push(`LEARNER: ${plan.learnerContext}`);
  lines.push("", "KEYPOINTS:");
  for (const k of plan.keypoints) {
    const pages = k.sources.flatMap((s) => s.pages);
    lines.push(
      `- ${k.id} [${state.keypoints[k.id] ?? "pending"}] ${k.title}${k.goal ? ` — goal: ${k.goal}` : ""}${pages.length ? ` (pages ${pages.join(", ")})` : ""}`,
    );
  }
  lines.push("", `CURRENT KEYPOINT: ${cur.id} ${cur.title}`);

  if (ctx.activity.type === "pdf" && ctx.file) {
    const page = state.cursor.page ?? 1;
    lines.push(
      `FILE: ${ctx.file.name} (${ctx.file.pageCount ?? "?"} pages)`,
      `CURRENT PAGE: ${page}${(plan.thinPages ?? []).includes(page) ? " (THIN)" : ""}`,
    );
    if (plan.thinPages?.length) lines.push(`THIN PAGES: ${plan.thinPages.slice(0, 40).join(", ")}`);
    if (plan.scope) lines.push(`SCOPE: the learner wants pages ${plan.scope.from}–${plan.scope.to}`);
    const docs = await c.pages
      .find({ fileId: ctx.file._id, page: { $in: [page, page + 1] } }, { projection: { page: 1, text: 1 } })
      .toArray();
    const here = docs.find((d) => d.page === page);
    const after = docs.find((d) => d.page === page + 1);
    lines.push("", `PAGE ${page} TEXT:`, (here?.text ?? "(no text on this page)").slice(0, PAGE_TEXT_MAX));
    if (after) lines.push("", `PAGE ${page + 1} (next, first lines):`, after.text.slice(0, 600));
  } else {
    // Whiteboard: what's on the board now, and source material for this keypoint.
    const board = await c.sessionEvents
      .find({ activityId: ctx.activity._id, type: "cmd", skipped: { $ne: true } })
      .sort({ seq: -1 })
      .limit(40)
      .toArray();
    const items: string[] = [];
    for (const e of board) {
      const p = e.payload as unknown as BoardCommand;
      if (p.cmd === "new_page") break;
      if (p.id)
        items.unshift(
          `[${p.id}] ${p.cmd}: ${(p.text ?? p.items?.join("; ") ?? p.latex ?? p.label ?? "").slice(0, 80)}`,
        );
    }
    lines.push("", "BOARD NOW:", items.length ? items.join("\n") : "(empty)");
    const sources = cur.sources.slice(0, 2);
    if (sources.length) {
      lines.push("", "SOURCES for this keypoint (cite pages; insert_slide can show them):");
      for (const s of sources) {
        if (!ObjectId.isValid(s.fileId)) continue;
        const fid = new ObjectId(s.fileId);
        const f = await c.files.findOne({ _id: fid, userId: ctx.user._id }, { projection: { name: 1 } });
        const pages = await c.pages
          .find({ fileId: fid, page: { $in: s.pages.slice(0, 2) } }, { projection: { page: 1, text: 1 } })
          .toArray();
        for (const p of pages)
          lines.push(`file_id ${s.fileId} "${f?.name ?? "file"}" page ${p.page}:`, p.text.slice(0, 1500));
      }
    }
  }

  const history = await c.sessionEvents
    .find({ activityId: ctx.activity._id, skipped: { $ne: true } })
    .sort({ seq: -1 })
    .limit(HISTORY_EVENTS)
    .toArray();
  if (history.length) {
    lines.push("", "RECENT CONVERSATION (oldest first):");
    for (const e of history.reverse()) {
      const p = e.payload as Record<string, unknown>;
      if (e.type === "say") lines.push(`Tutor: ${p.text}`);
      else if (e.type === "user") lines.push(`Learner: ${p.text}`);
      else if (e.type === "quick_check") lines.push(`Tutor asked (quick check): ${p.question}`);
      else if (e.type === "cmd") {
        const l = commandLabel(p as unknown as BoardCommand);
        if (l)
          lines.push(
            `[${l.text}${(p as { phrase?: string }).phrase ? `: "${(p as { phrase?: string }).phrase}"` : ""}]`,
          );
      }
    }
  }
  lines.push("", `NOW: ${task}`);
  return lines.join("\n");
}
