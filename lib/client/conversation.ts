"use client";

import type { ToolConfig } from "@/lib/shared/study";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { refreshActivities } from "./activities";
import type { Activity } from "@/lib/shared/me";
import type { ChatEvent, ChatMessage } from "@/lib/shared/chat";

export type ConversationActivity = Activity & {
  replyLanguage: string | null;
  shared: boolean;
  shareToken: string | null;
  parentId: string | null;
};

export type SendPayload = {
  text?: string;
  fileIds?: string[];
  tool?: string | null;
  mode?: "fast" | "normal" | "deep";
  explanationMode?: string;
  kbEnabled?: boolean;
  kbSubjectId?: string | null;
  toolConfig?: ToolConfig | null;
};

export type AnswerPayload = {
  messageId: string;
  askId: string;
  choices: string[];
  other: string | null;
  skipped: boolean;
};

/** Reads a server-sent-event stream of ChatEvents. */
async function readEvents(res: Response, onEvent: (e: ChatEvent) => void) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data: "))
        .map((l) => l.slice(6))
        .join("\n");
      if (data) onEvent(JSON.parse(data) as ChatEvent);
    }
  }
}

/** State and actions for one conversation (spec 05). */
export function useConversation(id: string) {
  const [activity, setActivity] = useState<ConversationActivity | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const apply = useCallback((e: ChatEvent) => {
    if (e.type === "message") {
      setMessages((list) => {
        const i = list.findIndex((m) => m.id === e.message.id);
        if (i === -1) return [...list, e.message];
        const next = list.slice();
        next[i] = e.message;
        return next;
      });
    } else if (e.type === "title") {
      setActivity((a) => (a ? { ...a, title: e.title } : a));
      void refreshActivities();
    }
  }, []);

  const reload = useCallback(async () => {
    const r = await api<{ activity: ConversationActivity; messages: ChatMessage[]; streaming: boolean }>(
      `/api/conversations/${id}`,
    );
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    setActivity(r.data.activity);
    setMessages(r.data.messages);
    return r.data;
  }, [id]);

  /** POSTs and consumes the reply stream. */
  const stream = useCallback(
    async (path: string, body: unknown) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body ?? {}),
        });
        if (!res.ok || !res.headers.get("content-type")?.includes("text/event-stream")) {
          const data = await res.json().catch(() => null);
          setError(data?.error ?? "Something went wrong. Please try again.");
          return false;
        }
        // The server echoes nothing for the user message, so refresh to pick it up, then stream.
        void reload();
        await readEvents(res, apply);
        await reload();
        return true;
      } catch {
        setError("Lost the connection while Lumi was answering. The reply keeps going; reload to see it.");
        return false;
      } finally {
        setBusy(false);
        void refreshActivities();
        window.dispatchEvent(new Event("lantern:usage"));
      }
    },
    [apply, reload],
  );

  // Load, re-attach to a live reply, or start the first turn of a conversation created on Home.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const data = await reload();
      if (!data) return;
      if (data.streaming) {
        setBusy(true);
        const res = await fetch(`/api/conversations/${id}/live`);
        if (res.status === 200) await readEvents(res, apply);
        await reload();
        setBusy(false);
      } else if (!data.messages.length && (data.activity.prompt || data.activity.files.length)) {
        await stream(`/api/conversations/${id}/messages`, { initial: true });
      }
    })();
  }, [id, reload, apply, stream]);

  return {
    activity,
    setActivity,
    messages,
    error,
    setError,
    busy,
    send: (p: SendPayload) => stream(`/api/conversations/${id}/messages`, p),
    answer: (a: AnswerPayload) => stream(`/api/conversations/${id}/messages`, { answer: a }),
    regenerate: () => stream(`/api/conversations/${id}/regenerate`, {}),
    stop: async () => {
      await api(`/api/conversations/${id}/stop`, { body: {} });
    },
    reload,
  };
}
