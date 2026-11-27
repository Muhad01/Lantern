import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { collections, type ActivityDoc, type CourseDoc, type MaterialDoc, type UserDoc } from "./db";
import { env } from "./env";
import { messageText } from "@/lib/shared/chat";
import { materialHref } from "@/lib/shared/study";
import type { HistoryFilter, HistoryKind, HistoryRow } from "@/lib/shared/memory";
import { lessonEnded } from "@/lib/shared/teach";
import { planOf } from "@/lib/teach/plan";
import { transcriptMarkdown } from "@/lib/teach/export";
import { exportMaterial } from "@/lib/study/export";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function sessionPreview(a: ActivityDoc): string {
  const pts = a.plan?.points ?? [];
  if (a.session && pts.length) {
    if (lessonEnded(a.session.status, planOf(a), a.session.keypoints)) return `Finished · ${pts.length} keypoints`;
    const done = pts.filter((p) => a.session!.keypoints[p.id] === "done").length;
    return `Stopped at keypoint ${Math.min(done + 1, pts.length)} of ${pts.length}`;
  }
  return a.plan?.description || "Not started yet";
}

function activityRow(a: ActivityDoc, fileNames: Map<string, string>): HistoryRow {
  const id = a._id.toHexString();
  const ended = a.type === "whiteboard" && a.session ? lessonEnded(a.session.status, planOf(a), a.session.keypoints) : false;
  const minutes =
    a.session?.startedAt && a.session.lastActiveAt
      ? Math.max(1, Math.round((a.session.lastActiveAt.getTime() - a.session.startedAt.getTime()) / 60_000))
      : null;
  return {
    id,
    kind: a.type,
    subkind: null,
    title: a.title,
    preview: a.type === "chat" ? (a.prompt ?? "").replace(/\s+/g, " ").slice(0, 160) : sessionPreview(a),
    files: (a.fileIds ?? []).map((f) => fileNames.get(f.toHexString())).filter((n): n is string => Boolean(n)),
    minutes: a.type === "chat" ? null : minutes ? Math.min(minutes, 600) : null,
    date: a.updatedAt.toISOString(),
    pinned: a.pinned,
    // Finished whiteboard lessons open in replay mode (spec 13 → 07/09).
    href: a.type === "chat" ? `/c/${id}` : a.type === "pdf" ? `/pdf-session/${id}` : ended ? `/whiteboard/${id}/replay` : `/whiteboard/${id}`,
    link: a.shareToken
      ? { kind: "share", url: `${env.appUrl}/share/${a.shareToken}` }
      : a.replayToken
        ? { kind: "replay", url: `${env.appUrl}/replay/${a.replayToken}` }
        : null,
  };
}

const courseRow = (c: CourseDoc): HistoryRow => ({
  id: c._id.toHexString(),
  kind: "course",
  subkind: c.status,
  title: c.title,
  preview: c.description.slice(0, 160),
  files: [],
  minutes: null,
  date: (c.lastOpenedAt ?? c.updatedAt).toISOString(),
  pinned: false,
  href: `/courses/${c._id.toHexString()}`,
  link: null,
});

const materialRow = (m: MaterialDoc, fileNames: Map<string, string>): HistoryRow => ({
  id: m._id.toHexString(),
  kind: "material",
  subkind: m.kind,
  title: m.title,
  preview: m.description.slice(0, 160),
  files: m.sourceFileIds.map((f) => fileNames.get(f.toHexString())).filter((n): n is string => Boolean(n)),
  minutes: null,
  date: m.updatedAt.toISOString(),
  pinned: false,
  href: materialHref(m.kind, m._id.toHexString()),
  link: null,
});

/** Spec 13 history: conversations, sessions, courses and materials in one list, newest first. */
export async function historyRows(
  user: UserDoc,
  opts: { q?: string; type?: HistoryFilter; from?: Date | null; to?: Date | null; limit?: number },
): Promise<HistoryRow[]> {
  const c = await collections();
  const type = opts.type ?? "all";
  const limit = opts.limit ?? 300;
  const re = opts.q ? { $regex: esc(opts.q.slice(0, 100)), $options: "i" } : null;
  const range = (field: string) =>
    opts.from || opts.to ? { [field]: { ...(opts.from ? { $gte: opts.from } : {}), ...(opts.to ? { $lte: opts.to } : {}) } } : {};
  const want = (k: HistoryKind) => type === "all" || type === k;

  const actTypes = (["chat", "pdf", "whiteboard"] as const).filter(want);
  const [acts, courses, mats] = await Promise.all([
    actTypes.length
      ? c.activities
          .find({
            userId: user._id,
            type: { $in: [...actTypes] },
            ...range("updatedAt"),
            ...(re ? { $or: [{ title: re }, { prompt: re }, { "plan.description": re }] } : {}),
          } as Filter<ActivityDoc>)
          .sort({ updatedAt: -1 })
          .limit(limit)
          .toArray()
      : [],
    want("course")
      ? c.courses
          .find({ userId: user._id, ...range("updatedAt"), ...(re ? { $or: [{ title: re }, { description: re }] } : {}) } as Filter<CourseDoc>)
          .sort({ updatedAt: -1 })
          .limit(limit)
          .toArray()
      : [],
    want("material")
      ? c.materials
          .find({ userId: user._id, ...range("updatedAt"), ...(re ? { $or: [{ title: re }, { description: re }] } : {}) } as Filter<MaterialDoc>)
          .sort({ updatedAt: -1 })
          .limit(limit)
          .toArray()
      : [],
  ]);
  const ids = [...new Set([...acts.flatMap((a) => a.fileIds ?? []), ...mats.flatMap((m) => m.sourceFileIds)].map(String))];
  const files = ids.length
    ? await c.files.find({ _id: { $in: ids.map((i) => new ObjectId(i)) }, userId: user._id }, { projection: { name: 1 } }).toArray()
    : [];
  const names = new Map(files.map((f) => [f._id.toHexString(), f.name]));
  return [...acts.map((a) => activityRow(a, names)), ...courses.map(courseRow), ...mats.map((m) => materialRow(m, names))]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

const safeName = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "untitled";

/** One History item as a downloadable file: Markdown for conversations/sessions, the material's own format, JSON for courses. */
export async function exportItem(user: UserDoc, kind: HistoryKind, id: ObjectId): Promise<{ name: string; body: string | Uint8Array } | null> {
  const c = await collections();
  if (kind === "course") {
    const course = await c.courses.findOne({ _id: id, userId: user._id });
    if (!course) return null;
    const { _id, userId, fileIds, ...rest } = course;
    void userId;
    void fileIds;
    return { name: `${safeName(course.title)}.json`, body: JSON.stringify({ id: _id.toHexString(), ...rest }, null, 2) };
  }
  if (kind === "material") {
    const m = await c.materials.findOne({ _id: id, userId: user._id });
    if (!m) return null;
    const out = await exportMaterial(user, m, m.kind === "flashcards" ? "csv" : m.kind === "plan" ? "ics" : "md");
    return { name: `${safeName(m.title)}.${out.ext}`, body: out.body };
  }
  const a = await c.activities.findOne({ _id: id, userId: user._id });
  if (!a) return null;
  if (a.type !== "chat") {
    const file = a.plan?.fileId ? await c.files.findOne({ _id: a.plan.fileId, userId: user._id }) : null;
    return { name: `${safeName(a.title)}.md`, body: await transcriptMarkdown(a, file) };
  }
  const msgs = await c.messages.find({ activityId: a._id, userId: user._id }).sort({ createdAt: 1 }).toArray();
  const body = [
    `# ${a.title}`,
    `_Conversation · ${a.createdAt.toISOString()}_`,
    ...msgs.map((m) => `**${m.role === "user" ? "You" : "Lumi"}:** ${messageText(m) || "_(no text)_"}`),
  ].join("\n\n");
  return { name: `${safeName(a.title)}.md`, body: `${body}\n` };
}
