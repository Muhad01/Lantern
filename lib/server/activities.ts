import "server-only";
import { ObjectId } from "mongodb";
import type { ActivityDoc, FileDoc, NotificationDoc } from "./db";
import { toFileSummary } from "./files";
import { HttpError } from "./http";
import type { Activity, InboxItem } from "@/lib/shared/me";

/** `files` are the attached uploads, when the caller loaded them (single-activity views). */
export function toActivity(doc: ActivityDoc, files: FileDoc[] = []): Activity {
  return {
    id: doc._id.toHexString(),
    type: doc.type,
    title: doc.title,
    prompt: doc.prompt,
    tool: doc.tool ?? null,
    mode: doc.mode ?? null,
    explanationMode: doc.explanationMode ?? null,
    kbEnabled: doc.kbEnabled ?? false,
    files: files.map(toFileSummary),
    plan: doc.plan
      ? {
          title: doc.plan.title,
          description: doc.plan.description,
          tags: doc.plan.tags,
          keypoints: doc.plan.keypoints,
        }
      : null,
    pinned: doc.pinned,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toInboxItem(doc: NotificationDoc): InboxItem {
  return {
    id: doc._id.toHexString(),
    kind: doc.kind,
    title: doc.title,
    body: doc.body,
    href: doc.href,
    createdAt: doc.createdAt.toISOString(),
    read: Boolean(doc.readAt),
  };
}

export function parseId(id: string): ObjectId {
  if (!ObjectId.isValid(id) || id.length !== 24) throw new HttpError(404, "Not found.");
  return new ObjectId(id);
}

/**
 * Placeholder title until the agent writes one (spec 05 auto-titles conversations):
 * the first line of the prompt, trimmed to a sidebar-friendly length.
 */
export function titleFromPrompt(prompt: string): string {
  const line = prompt.replace(/\s+/g, " ").trim();
  if (line.length <= 60) return line || "New conversation";
  const cut = line.slice(0, 60);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).trim()}…`;
}
