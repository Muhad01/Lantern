import "server-only";
import { ObjectId } from "mongodb";
import config from "@/config/feed.json";
import { collections, type ActivityDoc, type FeedTaskDoc, type UserDoc } from "@/lib/server/db";
import { spendSince } from "@/lib/ai/usage";
import { hybridSearch } from "@/lib/ingest/search";
import { citedText, generateJson } from "@/lib/study/common";
import { createQuiz } from "@/lib/study/create";
import { proactivePrefs } from "@/lib/shared/feed";
import { notify } from "./notify";

export const preparedHref = (t: Pick<FeedTaskDoc, "preparedKind" | "preparedRef">) =>
  !t.preparedRef ? null : t.preparedKind === "quiz" ? `/quiz/${t.preparedRef.toHexString()}` : `/whiteboard/${t.preparedRef.toHexString()}`;

/** Page text about the topics from the learner's files (best effort: no index, no grounding). */
async function grounding(user: UserDoc, topics: string[], fileIds: ObjectId[]) {
  try {
    const hits = (
      await Promise.all(topics.slice(0, 3).map((t) => hybridSearch(user, t, fileIds.length ? { fileIds } : {}, 3)))
    ).flat();
    return hits.length ? await citedText(user, hits.map((h) => ({ fileId: h.fileId, page: h.page })), 9000) : "";
  } catch {
    return "";
  }
}

/**
 * Generates what a task opens into: a 5-question quiz, or a whiteboard review session with its
 * lesson plan built (so it starts instantly). Saves the result on the task.
 */
export async function prepareTask(user: UserDoc, task: FeedTaskDoc): Promise<string> {
  const spec = task.prepare;
  if (!spec) throw new Error("Nothing to prepare for this task.");
  const c = await collections();
  let ref: ObjectId;
  if (spec.kind === "quiz") {
    const src = await grounding(user, spec.topics, spec.fileIds);
    const out = (await generateJson({
      user,
      task: "feed_prepare_quiz",
      instructions: [
        "Write a 5-question review quiz on the learner's weak topic. Aim at the usual misunderstandings.",
        'JSON: {"questions":[{"type":"mcq|multi|tf|short|numeric","prompt","options"?,"answer","explanation","topic","file_id"?,"page"?}]}',
        "mcq answer = option index; multi = array of indexes; tf = true/false; numeric = number; short = model answer. Mostly mcq. topic = the topic name given.",
        src ? "Base the questions on the source pages and give file_id/page for each one that uses them." : "",
      ]
        .filter(Boolean)
        .join("\n"),
      prompt: `TOPICS: ${spec.topics.join("; ")}${src ? `\n\nSOURCE PAGES:\n${src}` : ""}`,
      maxOutputTokens: 3000,
    })) as Record<string, unknown>;
    const r = await createQuiz(user, { ...out, title: spec.title, description: "Prepared for you in the Learning Feed" }, null);
    if ("error" in r) throw new Error(r.error);
    ref = new ObjectId(r.materialId);
  } else {
    const keypoints = [...spec.topics.slice(0, 5), "Worked example", "Recap and quick self-check"].slice(0, 7);
    const now = new Date();
    const doc: ActivityDoc = {
      _id: new ObjectId(),
      userId: user._id,
      type: "whiteboard",
      title: spec.title.slice(0, 120),
      titleSource: "agent",
      prompt: null,
      fileIds: spec.fileIds,
      tool: "whiteboard",
      explanationMode: user.explanationMode ?? "intuitive",
      plan: {
        title: spec.title,
        description: `A review session prepared by the Learning Feed: ${task.reason}. Focus on what's usually tested and misunderstood.`,
        tags: ["Prepared", `${task.minutes} min`],
        keypoints,
        fileId: null,
      },
      parentActivityId: null,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    await c.activities.insertOne(doc);
    const { ensurePlan } = await import("@/lib/teach/plan");
    await ensurePlan(user, doc).catch((err) => console.warn("[feed] plan build failed", err));
    ref = doc._id;
  }
  await c.feedTasks.updateOne({ _id: task._id }, { $set: { preparedRef: ref, preparedKind: spec.kind, updatedAt: new Date() } });
  return preparedHref({ preparedRef: ref, preparedKind: spec.kind })!;
}

/**
 * Spec 12 `prepare_materials`: pre-generates the top tasks of the day, within the daily spend cap
 * ("Prepare materials in advance"). Spend is measured per run, so the cap also counts lesson planning.
 */
export async function prepareTop(user: UserDoc, date: string) {
  const p = proactivePrefs(user.proactive);
  if (!p.enabled || !p.prepare) return 0;
  const c = await collections();
  const day = await c.feedDays.findOne({ userId: user._id, date });
  if (!day) return 0;
  let spent = day.prepareSpentUsd;
  const tasks = await c.feedTasks
    .find({ userId: user._id, date, status: "todo", prepare: { $ne: null }, preparedRef: null })
    .sort({ score: -1 })
    .limit(config.prepareTopTasks)
    .toArray();
  let made = 0;
  for (const t of tasks) {
    if (spent >= p.prepareCapUsd) break;
    const t0 = new Date();
    try {
      await prepareTask(user, t);
      made++;
      await notify(user, {
        type: "prepared",
        kind: "material",
        title: `Ready for you: ${t.prepare!.title}`,
        body: t.reason,
        href: "/feed",
      });
    } catch (err) {
      console.warn("[feed] prepare failed", err);
    }
    spent += await spendSince(user, t0);
    await c.feedDays.updateOne({ _id: day._id }, { $set: { prepareSpentUsd: spent } });
  }
  return made;
}
