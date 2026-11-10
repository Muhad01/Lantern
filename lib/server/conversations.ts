import "server-only";
import { ObjectId } from "mongodb";
import { collections, type MessageDoc } from "./db";
import type { ChatEvent, ChatMessage, MessagePart, StepPart } from "@/lib/shared/chat";

export function toChatMessage(doc: MessageDoc): ChatMessage {
  return {
    id: doc._id.toHexString(),
    role: doc.role,
    parts: doc.parts,
    status: doc.status,
    model: doc.model,
    meta: doc.meta ?? null,
    feedback: doc.feedback ? { rating: doc.feedback.rating, reason: doc.feedback.reason } : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

// ---------- Live runs ----------

/**
 * A reply being generated. It lives in this server process, independent of the HTTP request:
 * closing the tab doesn't stop it, and a reload re-attaches (GET …/live). Parts are persisted as
 * they change, so a finished timeline always survives a reload (spec 05).
 */
export class LiveMessage {
  parts: MessagePart[] = [];
  status: ChatMessage["status"] = "streaming";
  model: ChatMessage["model"] = null;
  readonly controller = new AbortController();
  private listeners = new Set<(e: ChatEvent) => void>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private stepSeq = 0;

  constructor(
    readonly id: ObjectId,
    readonly activityId: ObjectId,
    readonly userId: ObjectId,
    readonly createdAt: Date,
  ) {}

  snapshot(): ChatMessage {
    return {
      id: this.id.toHexString(),
      role: "assistant",
      parts: structuredClone(this.parts),
      status: this.status,
      model: this.model,
      meta: null,
      feedback: null,
      createdAt: this.createdAt.toISOString(),
    };
  }

  subscribe(fn: (e: ChatEvent) => void) {
    this.listeners.add(fn);
    fn({ type: "message", message: this.snapshot() });
    return () => this.listeners.delete(fn);
  }

  emit(e: ChatEvent) {
    this.listeners.forEach((l) => l(e));
  }

  /** Coalesce rapid changes (token deltas) into ~25 snapshots a second and saves every ~0.7 s. */
  changed(urgent = false) {
    if (urgent) {
      this.flushEmit();
      void this.save();
      return;
    }
    this.emitTimer ??= setTimeout(() => this.flushEmit(), 40);
    this.saveTimer ??= setTimeout(() => void this.save(), 700);
  }

  private flushEmit() {
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = null;
    this.emit({ type: "message", message: this.snapshot() });
  }

  async save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const { messages } = await collections();
    await messages.updateOne(
      { _id: this.id },
      { $set: { parts: this.parts, status: this.status, model: this.model, updatedAt: new Date() } },
    );
  }

  // ---- part helpers ----

  addStep(kind: StepPart["kind"], label: string, extra: Partial<StepPart> = {}): StepPart {
    const step: StepPart = {
      type: "step",
      id: `s${++this.stepSeq}`,
      kind,
      label,
      status: "running",
      startedAt: new Date().toISOString(),
      ...extra,
    };
    this.parts.push(step);
    this.changed(true);
    return step;
  }

  finishStep(step: StepPart, patch: Partial<StepPart> = {}) {
    Object.assign(step, { status: "done", endedAt: new Date().toISOString(), subline: null }, patch);
    this.changed(true);
  }

  appendText(delta: string) {
    const last = this.parts[this.parts.length - 1];
    if (last?.type === "text") last.text += delta;
    else this.parts.push({ type: "text", text: delta });
    this.changed();
  }

  add(part: MessagePart) {
    this.parts.push(part);
    this.changed(true);
  }

  /** Marks any still-running steps (on stop, error or completion). */
  settleSteps(status: StepPart["status"]) {
    for (const p of this.parts) {
      if (p.type === "step" && p.status === "running") {
        p.status = status;
        p.endedAt = new Date().toISOString();
        p.subline = null;
      }
    }
  }

  async finish(status: ChatMessage["status"]) {
    this.status = status;
    this.settleSteps(status === "cancelled" ? "cancelled" : status === "error" ? "error" : "done");
    // Drop an empty trailing text part.
    this.parts = this.parts.filter((p) => p.type !== "text" || p.text.trim());
    this.flushEmit();
    await this.save();
    this.emit({ type: "done", messageId: this.id.toHexString() });
    this.listeners.clear();
  }
}

const g = globalThis as unknown as { _lanternRuns?: Map<string, LiveMessage> };
const runs = (g._lanternRuns ??= new Map<string, LiveMessage>());

export function getRun(activityId: ObjectId | string): LiveMessage | undefined {
  return runs.get(String(activityId));
}

export function registerRun(run: LiveMessage) {
  runs.set(run.activityId.toHexString(), run);
}

export function unregisterRun(run: LiveMessage) {
  if (runs.get(run.activityId.toHexString()) === run) runs.delete(run.activityId.toHexString());
}

/** A message stuck in "streaming" with no live run (server restarted mid-reply). */
export async function markInterrupted(doc: MessageDoc) {
  const { messages } = await collections();
  const parts: MessagePart[] = doc.parts.map((p) =>
    p.type === "step" && p.status === "running" ? { ...p, status: "cancelled" as const } : p,
  );
  parts.push({
    type: "error",
    kind: "interrupted",
    message: "This reply was interrupted. Regenerate to try again.",
  });
  await messages.updateOne({ _id: doc._id }, { $set: { parts, status: "error", updatedAt: new Date() } });
  return { ...doc, parts, status: "error" as const };
}

// ---------- SSE ----------

export function sseResponse(subscribe: (send: (e: ChatEvent) => void, close: () => void) => () => void) {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup?.();
        try {
          controller.close();
        } catch {}
      };
      const send = (e: ChatEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          close();
        }
        if (e.type === "done") close();
      };
      cleanup = subscribe(send, close);
    },
    cancel() {
      // The browser went away; the run itself keeps going.
      cleanup?.();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
