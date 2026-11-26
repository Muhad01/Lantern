import "server-only";
import { ObjectId } from "mongodb";
import { collections, type MemoryDoc, type UserDoc } from "@/lib/server/db";
import { embedderFor } from "@/lib/ingest/embed";
import { generateJson } from "@/lib/study/common";
import { EMPTY_PERSONA, mergePersona, normalizePersona, type MemoryItem, type Persona, type PersonaDelta } from "@/lib/shared/memory";

export const MAX_MEMORIES = 300;

export function toMemoryItem(d: MemoryDoc & { text?: string }): MemoryItem {
  return {
    id: d._id.toHexString(),
    content: d.content ?? d.text ?? "",
    sourceConversationId: d.sourceConversationId?.toHexString() ?? null,
    createdAt: d.createdAt?.toISOString?.() ?? d._id.getTimestamp().toISOString(),
  };
}

// ---------- Persona ----------

export async function getPersona(user: UserDoc): Promise<{ persona: Persona; updatedAt: Date | null }> {
  const { learnerProfiles } = await collections();
  const doc = await learnerProfiles.findOne({ _id: user._id });
  return { persona: doc ? normalizePersona(doc.persona) : EMPTY_PERSONA, updatedAt: doc?.updatedAt ?? null };
}

export async function savePersona(user: UserDoc, persona: Persona) {
  const { learnerProfiles } = await collections();
  const clean = normalizePersona(persona);
  await learnerProfiles.updateOne({ _id: user._id }, { $set: { persona: clean, updatedAt: new Date() } }, { upsert: true });
  return clean;
}

/** Weak/strong topics straight from topic mastery (deterministic, no model call). */
async function masteryDelta(user: UserDoc): Promise<PersonaDelta> {
  const { topicMastery } = await collections();
  const rows = await topicMastery.find({ userId: user._id }).sort({ lastSeen: -1 }).limit(60).toArray();
  return {
    add_weak: rows.filter((r) => r.mastery < 0.6).map((r) => r.topic),
    add_strong: rows.filter((r) => r.mastery >= 0.85).map((r) => r.topic),
  };
}

/**
 * Spec 13: after a quiz or a session the fast model proposes a small delta (structured output)
 * that is merged into the persona; it never rewrites it. Never throws.
 */
export async function updatePersona(user: UserDoc, event: string) {
  if (user.memoryPaused) return;
  try {
    const { persona } = await getPersona(user);
    let delta: PersonaDelta = {};
    try {
      delta = (await generateJson({
        user,
        slot: "fast",
        task: "persona_update",
        instructions: [
          "You maintain a learner profile for a tutoring app. Given the current profile and what just happened, propose ONLY changes supported by the evidence.",
          'JSON: {"level_by_subject"?: {"Subject": "beginner|intermediate|advanced"}, "pace"?: "slow|normal|fast", "add_style"?: [], "add_goals"?: [], "remove_goals"?: [], "add_weak"?: [], "add_strong"?: [], "add_notes"?: []}',
          "Use short phrases. Leave a field out when there's nothing to change. An empty object {} is a fine answer.",
        ].join("\n"),
        prompt: `CURRENT PROFILE:\n${JSON.stringify(persona)}\n\nWHAT HAPPENED:\n${event.slice(0, 6000)}`,
        maxOutputTokens: 600,
      })) as PersonaDelta;
    } catch {
      // No model or unreadable output: still merge the mastery-based topics.
    }
    const fromMastery = await masteryDelta(user);
    const merged = mergePersona(mergePersona(persona, delta && typeof delta === "object" ? delta : {}), fromMastery);
    await savePersona(user, merged);
  } catch (err) {
    console.warn("[memory] persona update failed", err);
  }
}

/**
 * Quick-check results move topic mastery a little (Elo-style: towards 1 when right, 0 when wrong,
 * by K = 0.2), so lessons feed Weak spots and the persona like quizzes do.
 */
export async function recordCheck(user: UserDoc, topic: string, correct: boolean) {
  const t = topic.trim().slice(0, 80);
  if (!t) return;
  const { topicMastery } = await collections();
  const outcome = correct ? 1 : 0;
  await topicMastery
    .updateOne(
      { userId: user._id, topic: t },
      [
        {
          $set: {
            mastery: {
              $cond: [
                { $eq: [{ $type: "$mastery" }, "missing"] },
                correct ? 0.7 : 0.35,
                { $add: ["$mastery", { $multiply: [0.2, { $subtract: [outcome, "$mastery"] }] }] },
              ],
            },
            lastSeen: new Date(),
          },
        },
      ],
      { upsert: true },
    )
    .catch((err) => console.warn("[memory] mastery update failed", err));
}

// ---------- Memory facts ----------

async function embed(user: UserDoc, text: string): Promise<{ embedding: number[] | null; embedModel: string | null }> {
  try {
    const e = await embedderFor(user);
    return { embedding: await e.query(text), embedModel: e.key };
  } catch {
    return { embedding: null, embedModel: null };
  }
}

/** Saves a durable fact (deduplicated, case-insensitively). Returns null when memory is paused. */
export async function addMemory(user: UserDoc, content: string, source: ObjectId | null): Promise<MemoryItem | null> {
  if (user.memoryPaused) return null;
  const text = content.trim().replace(/\s+/g, " ").slice(0, 300);
  if (!text) return null;
  const { memories } = await collections();
  const existing = await memories.findOne({ userId: user._id, content: { $regex: `^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
  if (existing) return toMemoryItem(existing);
  const doc: MemoryDoc = { _id: new ObjectId(), userId: user._id, content: text, ...(await embed(user, text)), sourceConversationId: source, createdAt: new Date() };
  await memories.insertOne(doc);
  // Keep the newest MAX_MEMORIES.
  const old = await memories.find({ userId: user._id }, { projection: { _id: 1 } }).sort({ createdAt: -1 }).skip(MAX_MEMORIES).toArray();
  if (old.length) await memories.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  return toMemoryItem(doc);
}

export async function editMemory(user: UserDoc, id: ObjectId, content: string) {
  const text = content.trim().replace(/\s+/g, " ").slice(0, 300);
  const { memories } = await collections();
  const r = await memories.findOneAndUpdate(
    { _id: id, userId: user._id },
    { $set: { content: text, ...(await embed(user, text)) }, $unset: { text: "" } },
    { returnDocument: "after" },
  );
  return r ? toMemoryItem(r) : null;
}

const cosine = (a: number[], b: number[]) => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
};

/** Top-k memories for a topic: by embedding when the model matches, else by shared words (pure ranking). */
export function rankMemories(
  docs: { content: string; embedding: number[] | null; embedModel: string | null }[],
  query: { text: string; vector: number[] | null; model: string | null },
  k = 6,
) {
  const words = query.text.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  return docs
    .map((d) => {
      const vec = query.vector && d.embedding && d.embedModel === query.model && d.embedding.length === query.vector.length ? cosine(query.vector, d.embedding) : null;
      const kw = words.filter((w) => d.content.toLowerCase().includes(w)).length / (words.length || 1);
      // Small embedding models rate unrelated sentences ~0.3–0.45, so the bar is higher for vectors.
      return { d, score: vec ?? kw, ok: vec != null ? vec >= 0.55 : kw > 0 };
    })
    .filter((x) => x.ok)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.d);
}

export async function recallMemories(user: UserDoc, topic: string, k = 6): Promise<string[]> {
  const { memories } = await collections();
  const docs = (await memories.find({ userId: user._id }).sort({ createdAt: -1 }).limit(MAX_MEMORIES).toArray()) as (MemoryDoc & { text?: string })[];
  if (!docs.length) return [];
  const q = await embed(user, topic);
  const rows = docs.map((d) => ({ content: d.content ?? d.text ?? "", embedding: d.embedding ?? null, embedModel: d.embedModel ?? null }));
  return rankMemories(rows, { text: topic, vector: q.embedding, model: q.embedModel }, k).map((d) => d.content);
}
