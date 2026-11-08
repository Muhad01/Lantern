import "server-only";
import { Readable } from "node:stream";
import { ObjectId } from "mongodb";
import { strToU8, zipSync, type Zippable } from "fflate";
import { collections, type UserDoc } from "./db";
import { toMe } from "./profile";
import { toDeadline } from "@/lib/feed/deadlines";
import { toMemoryItem } from "@/lib/memory";

const csv = (rows: (string | number | null)[][]) =>
  rows
    .map((r) =>
      r
        .map((c) =>
          c == null ? "" : /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c),
        )
        .join(","),
    )
    .join("\n");

/**
 * Builds "Export all data" (spec 03 Data): a ZIP with the profile, conversations as Markdown,
 * notifications, usage as CSV, and provider settings (never the keys). Stored in GridFS and
 * announced in the inbox. Files, materials and persona join as their specs land.
 */
export async function buildExport(user: UserDoc, exportId: ObjectId) {
  const { exports, exportFiles, activities, notifications, usage, apiKeys, materials, flashcards, deadlines, memories, learnerProfiles } =
    await collections();
  try {
    const [acts, notes, events, keys, mats, cards, dates, mems, profile] = await Promise.all([
      activities.find({ userId: user._id }).sort({ createdAt: 1 }).toArray(),
      notifications.find({ userId: user._id }).sort({ createdAt: 1 }).toArray(),
      usage.find({ userId: user._id }).sort({ createdAt: 1 }).toArray(),
      apiKeys.find({ userId: user._id }).toArray(),
      materials.find({ userId: user._id }).sort({ createdAt: 1 }).toArray(),
      flashcards.find({ userId: user._id }).sort({ deckId: 1, position: 1 }).toArray(),
      deadlines.find({ userId: user._id, rejectedAt: null }).sort({ dueAt: 1 }).toArray(),
      memories.find({ userId: user._id }).sort({ createdAt: 1 }).toArray(),
      learnerProfiles.findOne({ _id: user._id }),
    ]);
    const me = await toMe(user);
    const files: Zippable = {
      "README.txt": strToU8(
        `Lantern data export for ${user.email}\nCreated ${new Date().toISOString()}\n\n` +
          "profile.json        your account and settings\n" +
          "conversations/      one Markdown file per conversation or session\n" +
          "notifications.json  your inbox\n" +
          "usage.csv           every AI call in the usage meter\n" +
          "providers.json      connected providers (keys are never exported)\n" +
          "materials.json      cheatsheets, decks, quizzes, plans, notes and gap reports\n" +
          "flashcards.csv      every flashcard with its deck and next due date\n" +
          "deadlines.json      exam, assignment and reading dates (Learning Feed)\n" +
          "memory.json         your learner profile and remembered facts\n",
      ),
      "profile.json": strToU8(JSON.stringify(me, null, 2)),
      "deadlines.json": strToU8(JSON.stringify(dates.map((d) => toDeadline(d)), null, 2)),
      "memory.json": strToU8(
        JSON.stringify({ persona: profile?.persona ?? null, memories: mems.map((m) => toMemoryItem(m)) }, null, 2),
      ),
      "notifications.json": strToU8(
        JSON.stringify(
          notes.map(({ userId, ...n }) => (void userId, n)),
          null,
          2,
        ),
      ),
      "usage.csv": strToU8(
        csv([
          [
            "created_at",
            "provider",
            "model",
            "task",
            "input_tokens",
            "output_tokens",
            "audio_seconds",
            "est_cost_usd",
          ],
          ...events.map((e) => [
            e.createdAt.toISOString(),
            e.provider,
            e.model,
            e.task,
            e.inputTokens,
            e.outputTokens,
            e.audioSeconds,
            e.estCostUsd,
          ]),
        ]),
      ),
      "materials.json": strToU8(
        JSON.stringify(
          mats.map((m) => ({
            id: m._id.toHexString(),
            kind: m.kind,
            title: m.title,
            description: m.description,
            content: m.content,
            layout: m.layout,
            createdAt: m.createdAt.toISOString(),
            updatedAt: m.updatedAt.toISOString(),
          })),
          null,
          2,
        ),
      ),
      "flashcards.csv": strToU8(
        csv([
          ["deck", "front", "back", "tags", "due_at"],
          ...cards.map((k) => [
            mats.find((m) => m._id.equals(k.deckId))?.title ?? "",
            k.front,
            k.back,
            k.tags.join(" "),
            k.dueAt.toISOString(),
          ]),
        ]),
      ),
      "providers.json": strToU8(
        JSON.stringify(
          keys.map((k) => ({
            provider: k.provider,
            status: k.status,
            last4: k.last4,
            baseUrl: k.baseUrl,
            modelId: k.modelId ?? null,
            plan: k.plan ?? null,
          })),
          null,
          2,
        ),
      ),
      conversations: Object.fromEntries(
        acts.map((a, i) => {
          const name = `${String(i + 1).padStart(3, "0")}-${
            a.title
              .replace(/[^\w\- ]+/g, "")
              .trim()
              .slice(0, 50) || "untitled"
          }.md`;
          const md = `# ${a.title}\n\n_${a.type} · ${a.createdAt.toISOString()}_\n\n${a.prompt ? `**You:** ${a.prompt}\n` : ""}`;
          return [name, strToU8(md)];
        }),
      ),
    };
    const zip = Buffer.from(zipSync(files, { level: 6 }));

    const fileId = await new Promise<ObjectId>((resolve, reject) => {
      const up = exportFiles.openUploadStream(`lantern-export-${exportId.toHexString()}.zip`, {
        metadata: { userId: user._id, contentType: "application/zip" },
      });
      Readable.from(zip)
        .pipe(up)
        .on("error", reject)
        .on("finish", () => resolve(up.id));
    });
    await exports.updateOne(
      { _id: exportId },
      { $set: { status: "ready", fileId, sizeBytes: zip.length, finishedAt: new Date() } },
    );
    await notifications.insertOne({
      _id: new ObjectId(),
      userId: user._id,
      kind: "system",
      title: "Your data export is ready",
      body: "Download it from Settings › Data within 7 days.",
      href: "/settings/data",
      createdAt: new Date(),
      readAt: null,
    });
  } catch (err) {
    console.error("[export] failed", err);
    await exports.updateOne({ _id: exportId }, { $set: { status: "failed", finishedAt: new Date() } });
  }
}

/** Removes everything belonging to a user (account deletion after the grace period). */
export async function purgeUser(userId: ObjectId) {
  const c = await collections();
  const avatarFiles = await c.avatars.find({ "metadata.userId": userId }).toArray();
  const exportFiles = await c.exportFiles.find({ "metadata.userId": userId }).toArray();
  // Uploaded files, converted PDFs and page thumbnails (specs 04/06).
  const dataFiles = await c.fileData.find({ "metadata.userId": userId }).toArray();
  const thumbFiles = await c.thumbs.find({ "metadata.userId": userId }).toArray();
  const videoFiles = await c.videoFiles.find({ "metadata.userId": userId }).toArray();
  await Promise.all([
    ...avatarFiles.map((f) => c.avatars.delete(f._id).catch(() => {})),
    ...exportFiles.map((f) => c.exportFiles.delete(f._id).catch(() => {})),
    ...dataFiles.map((f) => c.fileData.delete(f._id).catch(() => {})),
    ...thumbFiles.map((f) => c.thumbs.delete(f._id).catch(() => {})),
    ...videoFiles.map((f) => c.videoFiles.delete(f._id).catch(() => {})),
    c.files.deleteMany({ userId }),
    c.fileTexts.deleteMany({ userId }),
    c.pages.deleteMany({ userId }),
    c.chunks.deleteMany({ userId }),
    c.subjects.deleteMany({ userId }),
    c.integrations.deleteMany({ userId }),
    c.messages.deleteMany({ userId }),
    c.sessionEvents.deleteMany({ userId }),
    c.courseDrafts.deleteMany({ userId }),
    c.sessions.deleteMany({ userId }),
    c.tokens.deleteMany({ userId }),
    c.apiKeys.deleteMany({ userId }),
    c.activities.deleteMany({ userId }),
    c.notifications.deleteMany({ userId }),
    c.usage.deleteMany({ userId }),
    c.exports.deleteMany({ userId }),
    c.memories.deleteMany({ userId }),
    c.learnerProfiles.deleteOne({ _id: userId }),
    c.videos.deleteMany({ userId }),
    c.materials.deleteMany({ userId }),
    c.flashcards.deleteMany({ userId }),
    c.quizAttempts.deleteMany({ userId }),
    c.planItems.deleteMany({ userId }),
    c.weakSpots.deleteMany({ userId }),
    c.courses.deleteMany({ userId }),
    c.courseLessons.deleteMany({ userId }),
    c.courseRatings.deleteMany({ userId }),
    c.studyDays.deleteMany({ userId }),
    c.deadlines.deleteMany({ userId }),
    c.feedTasks.deleteMany({ userId }),
    c.feedDays.deleteMany({ userId }),
    c.pushSubscriptions.deleteMany({ userId }),
    c.topicMastery.deleteMany({ userId }),
  ]);
  await c.users.deleteOne({ _id: userId });
}
