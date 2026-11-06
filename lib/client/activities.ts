"use client";

import type { ToolConfig } from "@/lib/shared/study";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { Activity } from "@/lib/shared/me";

/**
 * Recent Activities store (spec 02). Every mutation refreshes all subscribers in this tab and
 * tells other open tabs over a BroadcastChannel, so the sidebar updates in real time.
 */
type State = { items: Activity[] | null; error: boolean };
let state: State = { items: null, error: false };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const LIMIT = 8;

const channel: BroadcastChannel | null =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("lantern-activities")
    : null;
channel?.addEventListener("message", () => void refreshActivities(false));

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

export function refreshActivities(broadcast = true) {
  if (broadcast) channel?.postMessage("changed");
  inflight ??= api<{ activities: Activity[] }>(`/api/activities?limit=${LIMIT}`)
    .then((r) => set(r.ok ? { items: r.data.activities, error: false } : { items: state.items, error: true }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useRecentActivities(): State {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    if (state.items === null) void refreshActivities(false);
    const onFocus = () => void refreshActivities(false);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  return value;
}

export type NewActivity = {
  prompt: string;
  fileIds?: string[];
  tool?: string | null;
  mode?: "fast" | "normal" | "deep";
  explanationMode?: string;
  kbEnabled?: boolean;
  kbSubjectId?: string | null;
  toolConfig?: ToolConfig | null;
};

/** The composer's Send (spec 04). Accepts a plain prompt for one-click starts. */
export async function createActivity(input: NewActivity | string) {
  const body = typeof input === "string" ? { prompt: input } : input;
  const r = await api<{ activity: Activity }>("/api/activities", { body });
  if (r.ok) await refreshActivities();
  return r;
}

export async function updateActivity(id: string, patch: { title?: string; pinned?: boolean }) {
  // Optimistic: the sidebar reflects the change immediately.
  if (state.items) {
    set({ ...state, items: state.items.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }
  const r = await api<{ activity: Activity }>(`/api/activities/${id}`, { method: "PATCH", body: patch });
  await refreshActivities();
  return r;
}

export async function deleteActivity(id: string) {
  if (state.items) set({ ...state, items: state.items.filter((a) => a.id !== id) });
  const r = await api(`/api/activities/${id}`, { method: "DELETE" });
  await refreshActivities();
  return r;
}

export function activityHref(a: Pick<Activity, "id" | "type">) {
  return a.type === "pdf"
    ? `/pdf-session/${a.id}`
    : a.type === "whiteboard"
      ? `/whiteboard/${a.id}`
      : `/c/${a.id}`;
}
